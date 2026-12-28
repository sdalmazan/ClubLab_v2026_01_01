#!/usr/bin/env tsx
/**
 * Unified parameterized federation ingestion CLI runner.
 *
 * Examples:
 *   npx tsx scripts/ingest-federation.ts --season 2026/2027 --competition "Tercera Federación - Grupo 8" --check-only --jornada 1
 *   npx tsx scripts/ingest-federation.ts --season 2026/2027 --competition "Tercera Federación - Grupo 8" --from 1 --to 15 --delay 2500
 *   npx tsx scripts/ingest-federation.ts --season 2025/2026 --competition "División de Honor - Grupo 1" --domain marcadores.rfef.es --comp-code ... --group-code ... --season-code ... --all
 */

import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

import { createClient } from "@supabase/supabase-js";
import { runFederationScraper } from "../src/lib/federation/scraper";
import { getSeasonConfig } from "../src/lib/federation/config";
import { getJornadaUrl } from "../src/lib/federation/scrapeMatchday";
import type { CompetitionConfig, ScraperOptions } from "../src/lib/federation/types";

function parseArgs(argv: string[]): Record<string, string | boolean> {
  const args: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith("--")) {
      args[key] = next;
      i++;
    } else {
      args[key] = true;
    }
  }
  return args;
}

function requireArg(args: Record<string, string | boolean>, name: string): string {
  const value = args[name];
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Missing required flag: --${name}`);
  }
  return value.trim();
}

async function runCheckOnly(config: CompetitionConfig, matchday: number) {
  const url = getJornadaUrl(config, matchday);
  console.log(`[check-only] Probando conectividad RFCYLF/RFEF: ${url}`);
  const res = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Accept-Language": "es-ES,es;q=0.9",
      Cookie: "cookie_aceptada=1",
    },
  });
  const html = await res.text();
  const actas = Array.from(new Set(Array.from(html.matchAll(/CodActa=(\d+)/gi)).map((m) => m[1])));
  const hasMatches = html.includes("NFG_CmpPartido") || actas.length > 0;
  console.log(
    JSON.stringify(
      {
        status: res.status,
        ok: res.ok,
        bytes: html.length,
        hasMatches,
        actaCount: actas.length,
        sampleActas: actas.slice(0, 5),
        blockedHint:
          html.length < 3000 || /acceso denegado|captcha|cloudflare|turnstile/i.test(html),
      },
      null,
      2
    )
  );
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.help) {
    console.log(`
ClubLab Federation Ingestion CLI

Required flags:
  --season <YYYY/YYYY>         Season label (e.g. 2026/2027)
  --competition <name>         Competition display name (codes auto-loaded from SEASON_CONFIGS if present)

Optional code overrides (required only if not present in SEASON_CONFIGS):
  --comp-code <code>           Federation competition code (CodCompeticion)
  --group-code <code>          Federation group code (CodGrupo)
  --season-code <code>         Federation season code (CodTemporada)
  --domain <host>              Federation host (default: www.rfcylf.es)
  --region <name>              Region label (default: Castilla y León)
  --agrupacion <code>          Optional cod_agrupacion parameter

Modes:
  --check-only                 Read-only connectivity test against federation HTML (no DB writes)
  --jornada <n>                Scrape a single matchday
  --from <n> --to <n>          Scrape an inclusive range of matchdays
  --all                        Auto-detect and scrape all available matchdays

Throttling:
  --delay <ms>                 Delay between match PDF downloads (default: 2500)
  --delay-matchday <ms>        Delay between matchdays (default: 5000)
  --max-matchday <n>           Upper safety bound for progressive mode (default: 45)
  --empty-limit <n>            Consecutive empty matchdays before stopping (default: 3)
`);
    process.exit(0);
  }

  const season = requireArg(args, "season");
  const competition = requireArg(args, "competition");
  const preset = getSeasonConfig(season, competition);

  const config: CompetitionConfig = {
    season,
    competitionName: competition,
    region:
      typeof args.region === "string"
        ? args.region
        : preset?.region || "Castilla y León",
    competicion:
      typeof args["comp-code"] === "string"
        ? args["comp-code"]
        : preset?.competicion || requireArg(args, "comp-code"),
    grupo:
      typeof args["group-code"] === "string"
        ? args["group-code"]
        : preset?.grupo || requireArg(args, "group-code"),
    temporada:
      typeof args["season-code"] === "string"
        ? args["season-code"]
        : preset?.temporada || requireArg(args, "season-code"),
    domain:
      typeof args.domain === "string"
        ? args.domain
        : preset?.domain || "www.rfcylf.es",
    codAgrupacion:
      typeof args.agrupacion === "string"
        ? args.agrupacion
        : preset?.codAgrupacion,
  };

  if (args["check-only"]) {
    const j = typeof args.jornada === "string" ? Number(args.jornada) : 1;
    await runCheckOnly(config, Number.isFinite(j) ? j : 1);
    return;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_FEDERATION_SUPABASE_URL;
  const serviceKey = process.env.FEDERATION_SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_FEDERATION_SUPABASE_URL or FEDERATION_SUPABASE_SERVICE_ROLE_KEY in .env.local"
    );
  }

  const delayMatch = typeof args.delay === "string" ? Number(args.delay) : 2500;
  const delayMatchday =
    typeof args["delay-matchday"] === "string" ? Number(args["delay-matchday"]) : 5000;
  const maxMatchday =
    typeof args["max-matchday"] === "string" ? Number(args["max-matchday"]) : 45;
  const emptyLimit =
    typeof args["empty-limit"] === "string" ? Number(args["empty-limit"]) : 3;

  const options: ScraperOptions = {
    delayMatch: Number.isFinite(delayMatch) ? delayMatch : 2500,
    delayMatchday: Number.isFinite(delayMatchday) ? delayMatchday : 5000,
    maxMatchday: Number.isFinite(maxMatchday) ? maxMatchday : 45,
    emptyLimit: Number.isFinite(emptyLimit) ? emptyLimit : 3,
  };

  let modeConfig: {
    mode: "single" | "range" | "all";
    jornada?: number;
    desde?: number;
    hasta?: number;
  };

  if (typeof args.jornada === "string") {
    modeConfig = { mode: "single", jornada: Number(args.jornada) };
  } else if (typeof args.from === "string" && typeof args.to === "string") {
    modeConfig = { mode: "range", desde: Number(args.from), hasta: Number(args.to) };
  } else {
    modeConfig = { mode: "all" };
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const summary = await runFederationScraper(config, options, modeConfig, supabase);
  console.log("\n===== RESUMEN DE INGESTA =====");
  console.log(JSON.stringify(summary, null, 2));

  if (!summary.success) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Error fatal en ingest-federation:", err?.message || err);
  process.exit(1);
});
