import type { SupabaseClient } from "@supabase/supabase-js";
import { parseMatchPdf } from "../parser/parseMatchPdf";
import {
  createRfcylfSession,
  closeRfcylfSession,
  type RfcylfSession,
} from "./rfcylf-browser";
import type {
  CompetitionConfig,
  ScraperOptions,
  ScraperSummary,
  MatchdayPageResult,
} from "./types";
import { detectAvailableMatchdays } from "./detectMatchdays";
import { downloadJornadaHtml, downloadPdfToMemory, getJornadaUrl } from "./scrapeMatchday";
import { saveMatchTransactional } from "./saveMatch";

// ============================================================
// Orquestador principal del scraper RFCYLF con Playwright
// ============================================================

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Pausa con jitter aleatorio (±40%) para evitar patrones de tráfico
 * periódico que los firewalls detectan como bot.
 */
function sleepJitter(ms: number): Promise<void> {
  const jitter = ms * 0.4;
  const actual = ms - jitter + Math.random() * jitter * 2;
  return sleep(Math.round(actual));
}

function classifyMatchdayResult(html: string, matchday: number): MatchdayPageResult {
  if (!html || html.length < 1000) {
    return { status: "blocked", matchday, reason: "El contenido HTML está vacío o es demasiado corto" };
  }
  if (
    html.includes("NLogin") ||
    html.includes("NSess=1") ||
    (!html.includes("cookie_aceptada") && html.includes("Inicie sesión")) ||
    html.includes("Acceso denegado") ||
    html.includes("Mantenimiento")
  ) {
    return { status: "blocked", matchday, reason: "Redirección a login o sesión bloqueada" };
  }

  const actaMatches = Array.from(html.matchAll(/CodActa=(\d+)/gi));
  const uniqueActas = Array.from(new Set(actaMatches.map((m) => m[1])));

  if (uniqueActas.length > 0) {
    return { status: "valid", matchday, html, actaIds: uniqueActas };
  }

  const isNormalPage =
    html.includes("Real Federación de Castilla y León") ||
    html.includes("NPcd/NFG_CmpJornada") ||
    (html.includes("Jornada") && html.includes("Competición"));

  if (isNormalPage) {
    return { status: "not_found", matchday, reason: "Jornada vacía o sin partidos oficiales en la federación" };
  }

  return { status: "error", matchday, reason: "Estructura de la página no reconocida o incompleta" };
}

/**
 * Núcleo del scraper. Acepta una sesión de Playwright ya abierta para
 * permitir reutilizarla entre múltiples temporadas sin reabrir el navegador.
 *
 * @see runFederationScraper — versión con gestión automática de sesión (una temporada)
 */
export async function runFederationScraperCore(
  config: CompetitionConfig,
  options: ScraperOptions,
  modeConfig: {
    mode: "single" | "range" | "all";
    jornada?: number;
    desde?: number;
    hasta?: number;
  },
  supabase: SupabaseClient,
  session: RfcylfSession
): Promise<ScraperSummary> {
  const summary: ScraperSummary = {
    success: true,
    season: config.season,
    competitionName: config.competitionName,
    competitionCode: config.competicion,
    groupCode: config.grupo,
    seasonCode: config.temporada,
    detectionMethod: "manual",
    detectedMatchdays: [],
    processedMatchdays: [],
    validMatchdays: [],
    emptyMatchdays: [],
    matchesFound: 0,
    matchesExisting: 0,
    matchesInserted: 0,
    matchesFailed: 0,
    stoppedBecause: "completed",
    errors: [],
  };

  console.log(`Iniciando scraper para la temporada ${config.season}...`);

  // 1. Partidos ya importados con resultado oficial (los fixtures -1/-1 del calendario NO se omiten)
  const { data: existingMatches, error: existingMatchesError } = await supabase
    .from("stat_matches")
    .select("federation_id, home_score, away_score")
    .eq("season", config.season)
    .eq("competition", config.competitionName);

  if (existingMatchesError) {
    throw new Error(`No se pudieron consultar los partidos existentes: ${existingMatchesError.message}`);
  }

  const scrapedIds = new Set(
    (existingMatches ?? [])
      .filter(
        (m: any) =>
          m.home_score !== null &&
          m.away_score !== null &&
          Number(m.home_score) >= 0 &&
          Number(m.away_score) >= 0
      )
      .map((m: any) => String(m.federation_id))
  );
  summary.matchesExisting = scrapedIds.size;
  console.log(`Detectados ${scrapedIds.size} partidos ya disputados e importados en la base de datos.`);

  let targetMatchdays: number[] = [];

  if (modeConfig.mode === "single") {
    const j = modeConfig.jornada!;
    targetMatchdays = [j];
    summary.detectionMethod = "manual";
    console.log(`Modo jornada única: Jornada ${j}`);
  } else if (modeConfig.mode === "range") {
    const from = modeConfig.desde!;
    const to = modeConfig.hasta!;
    targetMatchdays = Array.from({ length: to - from + 1 }, (_, i) => from + i);
    summary.detectionMethod = "manual";
    console.log(`Modo rango manual: Jornadas ${from} a ${to}`);
  } else if (modeConfig.mode === "all") {
    console.log("Detectando jornadas disponibles desde el selector del DOM...");
    const detected = await detectAvailableMatchdays(session, config);

    if (detected.length > 0) {
      targetMatchdays = detected;
      summary.detectionMethod = "dom";
      summary.detectedMatchdays = detected;
      console.log(`Modo barrido completo: Detectadas ${detected.length} jornadas por DOM: [${detected.join(", ")}]`);
    } else {
      summary.detectionMethod = "progressive";
      console.log("No se pudieron detectar jornadas en el DOM. Activando barrido progresivo...");
    }
  }

  const isProgressive = modeConfig.mode === "all" && summary.detectionMethod === "progressive";
  let currentIdx = 0;
  let consecutiveEmptyCount = 0;
  let hasFoundValidMatchday = false;
  const blockRecoveryAttempts = new Map<number, number>();

  while (true) {
    let j: number;

    if (isProgressive) {
      j = currentIdx + 1;
      if (j > options.maxMatchday) {
        summary.stoppedBecause = "completed";
        break;
      }
    } else {
      if (currentIdx >= targetMatchdays.length) {
        summary.stoppedBecause = "completed";
        break;
      }
      j = targetMatchdays[currentIdx];
    }

    console.log(`\n========================================`);
    console.log(`Procesando JORNADA ${j}...`);
    console.log(`========================================`);

    let html = "";
    try {
      html = await downloadJornadaHtml(session, config, j);
    } catch (err: any) {
      summary.success = false;
      summary.stoppedBecause = "fatal_error";
      summary.errors.push({ matchday: j, message: `Fallo crítico de descarga: ${err.message}` });
      console.error(`Error de red al descargar jornada ${j}. Abortando barrido.`);
      break;
    }

    let classification = classifyMatchdayResult(html, j);

    if (classification.status === "blocked") {
      // Reintentar automáticamente esperando un tiempo largo antes de rendirse
      const MAX_BLOCK_RETRIES = 2;
      const BLOCK_WAIT_MS = 3 * 60 * 1000; // 3 minutos
      const priorAttempts = blockRecoveryAttempts.get(j) ?? 0;

      if (priorAttempts >= MAX_BLOCK_RETRIES) {
        summary.success = false;
        summary.stoppedBecause = "blocked";
        summary.errors.push({ matchday: j, message: `Límite de reintentos por bloqueo alcanzado: ${classification.reason}` });
        console.error(`✗ Límite de reintentos alcanzado en jornada ${j}. Abortando temporada ${config.season}.`);
        break;
      }

      let recovered = false;

      for (let attempt = priorAttempts + 1; attempt <= MAX_BLOCK_RETRIES; attempt++) {
        blockRecoveryAttempts.set(j, attempt);
        const waitMin = Math.round((BLOCK_WAIT_MS * attempt) / 60_000);
        console.warn(`⚠ Bloqueo detectado en jornada ${j} (intento ${attempt}/${MAX_BLOCK_RETRIES}).`);
        console.warn(`  Esperando ${waitMin} min antes de reintentar...`);
        await sleep(BLOCK_WAIT_MS * attempt);

        // Volver a cargar la página para renovar la sesión
        const retryUrl = getJornadaUrl(config, j);
        await session.page
          .goto(retryUrl, { waitUntil: "domcontentloaded", timeout: 60_000 })
          .catch(() => null);
        await session.page.waitForTimeout(3_000);

        const retryHtml = await session.page.content().catch(() => "");
        const retryClass = classifyMatchdayResult(retryHtml, j);
        if (retryClass.status !== "blocked") {
          console.log(`  ✓ Recuperado después de espera. Continuando.`);
          html = retryHtml;
          classification = retryClass;
          recovered = true;
          break;
        }
      }

      if (!recovered) {
        summary.success = false;
        summary.stoppedBecause = "blocked";
        summary.errors.push({ matchday: j, message: `Bloqueo persistente tras reintentos: ${classification.reason}` });
        console.error(`✗ Bloqueo de IP confirmado. Abortando temporada ${config.season}.`);
        break;
      }
    }

    if (classification.status === "error") {
      summary.success = false;
      summary.stoppedBecause = "fatal_error";
      summary.errors.push({ matchday: j, message: `Error de estructura: ${classification.reason}` });
      console.error(`Sincronización abortada por error en la estructura de la jornada ${j}.`);
      break;
    }

    summary.processedMatchdays.push(j);

    if (classification.status === "not_found") {
      summary.emptyMatchdays.push(j);
      console.log(`Jornada ${j} clasificada como inexistente (not_found).`);

      if (hasFoundValidMatchday) {
        consecutiveEmptyCount++;
        console.log(`Jornadas inexistentes consecutivas: ${consecutiveEmptyCount}/${options.emptyLimit}`);
        if (consecutiveEmptyCount >= options.emptyLimit) {
          summary.stoppedBecause = "consecutive_empty";
          console.log(`Deteniendo barrido: alcanzado el límite de ${options.emptyLimit} jornadas consecutivas inexistentes.`);
          break;
        }
      }

      currentIdx++;
      continue;
    }

    // El estado es 'valid'
    hasFoundValidMatchday = true;
    consecutiveEmptyCount = 0;
    summary.validMatchdays.push(j);

    const uniqueActas = classification.actaIds;
    console.log(`Jornada ${j}: Encontrados ${uniqueActas.length} partidos.`);

    const pageUrl = getJornadaUrl(config, j);

    for (const codActa of uniqueActas) {
      summary.matchesFound++;

      if (scrapedIds.has(codActa)) {
        console.log(`Partido ${codActa} ya guardado. Se omite.`);
        continue;
      }

      try {
        const pdfBuffer = await downloadPdfToMemory(session, codActa, pageUrl, config);
        const parsedMatch = await parseMatchPdf(pdfBuffer);

        if (!parsedMatch.local_team || !parsedMatch.visitor_team) {
          throw new Error(`Nombres de equipos no encontrados en el acta ${codActa}`);
        }

        console.log(`Insertando partido: ${parsedMatch.local_team} vs ${parsedMatch.visitor_team}`);
        await saveMatchTransactional(
          codActa,
          j,
          parsedMatch,
          supabase,
          config.season,
          config.competitionName,
          config.competicion,
          config.grupo,
          pageUrl
        );

        scrapedIds.add(codActa);
        summary.matchesInserted++;
        console.log(`Acta ${codActa} procesada correctamente.`);
      } catch (error: any) {
        summary.matchesFailed++;
        summary.errors.push({
          matchday: j,
          federationId: codActa,
          message: error.message || "Error desconocido durante la sincronización del acta",
        });
        console.error(`Error procesando acta ${codActa}:`, error.message || error);
      }

      // Delay entre partidos (con jitter)
      await sleepJitter(options.delayMatch);
    }

    currentIdx++;

    // Delay entre jornadas
    const moreToProcess = isProgressive ? j < options.maxMatchday : currentIdx < targetMatchdays.length;
    if (moreToProcess) {
      await sleepJitter(options.delayMatchday);
    }
  }

  console.log("Scraping finalizado.");

  // Post-Proceso: Rellenar entrenadores ausentes ("No presenta") directamente en Statistics_DB (stat_matches)
  try {
    console.log("Iniciando Post-Proceso de recuperación de entrenadores ausentes en stat_matches...");

    const { data: allMatches, error: allMatchesErr } = await supabase
      .from("stat_matches")
      .select("id, home_team, away_team, matchday, local_staff, visitor_staff")
      .eq("season", config.season)
      .eq("competition", config.competitionName)
      .order("matchday", { ascending: true });

    if (!allMatchesErr && allMatches && allMatches.length > 0) {
      const matchMap = new Map<string, any>();
      const matchesByTeam = new Map<string, any[]>();
      const dirtyUpdates = new Map<string, { local_staff?: any; visitor_staff?: any }>();

      for (const m of allMatches) {
        matchMap.set(m.id, { ...m });
        if (!matchesByTeam.has(m.home_team)) matchesByTeam.set(m.home_team, []);
        if (!matchesByTeam.has(m.away_team)) matchesByTeam.set(m.away_team, []);
        matchesByTeam.get(m.home_team)!.push(m);
        matchesByTeam.get(m.away_team)!.push(m);
      }

      const isValidCoach = (staff: any) => {
        const coach = staff?.coach;
        return Boolean(
          coach &&
            typeof coach === "string" &&
            coach.trim() !== "" &&
            coach !== "N/A" &&
            !coach.toLowerCase().includes("no presenta")
        );
      };

      for (const [team, teamMatches] of matchesByTeam.entries()) {
        for (let i = 0; i < teamMatches.length; i++) {
          const match = matchMap.get(teamMatches[i].id);
          const isHome = match.home_team === team;
          const currentStaff = isHome ? match.local_staff : match.visitor_staff;
          if (isValidCoach(currentStaff)) continue;

          let foundStaff: any = null;
          for (let j = i - 1; j >= 0; j--) {
            const prev = matchMap.get(teamMatches[j].id);
            const prevStaff = prev.home_team === team ? prev.local_staff : prev.visitor_staff;
            if (isValidCoach(prevStaff)) {
              foundStaff = prevStaff;
              break;
            }
          }
          if (!foundStaff) {
            for (let j = i + 1; j < teamMatches.length; j++) {
              const next = matchMap.get(teamMatches[j].id);
              const nextStaff = next.home_team === team ? next.local_staff : next.visitor_staff;
              if (isValidCoach(nextStaff)) {
                foundStaff = nextStaff;
                break;
              }
            }
          }

          if (foundStaff) {
            const cleanStaff = {
              coach: foundStaff.coach,
              assistant: foundStaff.assistant || null,
              physio: foundStaff.physio || null,
              fitness_coach: foundStaff.fitness_coach || null,
            };
            const patch = dirtyUpdates.get(match.id) || {};
            if (isHome) {
              match.local_staff = cleanStaff;
              patch.local_staff = cleanStaff;
            } else {
              match.visitor_staff = cleanStaff;
              patch.visitor_staff = cleanStaff;
            }
            dirtyUpdates.set(match.id, patch);
          }
        }
      }

      let updatedCount = 0;
      for (const [matchId, patch] of dirtyUpdates.entries()) {
        const { error: updErr } = await supabase
          .from("stat_matches")
          .update(patch)
          .eq("id", matchId);
        if (!updErr) updatedCount++;
      }

      console.log(`  - [Post-Process] Completado en stat_matches: ${updatedCount} partidos actualizados.`);
    }
  } catch (postErr: any) {
    console.error("  - [Post-Process] Error en recuperación de entrenadores:", postErr.message || postErr);
  }

  // Sincronización automática hacia el calendario de los equipos activos en Main DB
  if (summary.matchesInserted > 0) {
    try {
      const { syncAllActiveTeamsCalendar } = await import("../scouting/calendarSync");
      const syncRes = await syncAllActiveTeamsCalendar(config.season);
      console.log(`  - [Calendar Sync] Sincronizados ${syncRes.teamsSynced} equipos (${syncRes.created} creados, ${syncRes.updated} actualizados).`);
    } catch (syncErr: any) {
      console.warn("  - [Calendar Sync] Omitido o falló:", syncErr?.message || syncErr);
    }
  }

  return summary;
}

/**
 * Versión completa del scraper: crea su propia sesión de Playwright, ejecuta
 * el núcleo y la cierra al terminar. Úsala para importar una sola temporada.
 *
 * Para importar varias temporadas de un tirón sin reabrir el navegador,
 * usa `scripts/ingest-federation.ts` o `scrape-all-seasons.ts`.
 */
export async function runFederationScraper(
  config: CompetitionConfig,
  options: ScraperOptions,
  modeConfig: {
    mode: "single" | "range" | "all";
    jornada?: number;
    desde?: number;
    hasta?: number;
  },
  supabase: SupabaseClient
): Promise<ScraperSummary> {
  const jornadaBaseUrl = getJornadaUrl(config, 1);

  const session = await createRfcylfSession(jornadaBaseUrl);

  try {
    return await runFederationScraperCore(config, options, modeConfig, supabase, session);
  } finally {
    await closeRfcylfSession(session);
  }
}
