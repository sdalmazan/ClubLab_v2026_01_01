// ============================================================
// scrape-all-2026-2027.ts — Scraper unificado de todas las ligas 2026/2027
// Uso:
//   npx tsx scripts/scrape-all-2026-2027.ts [--scope=all|rfcylf|rfef] [--delay=2000]
// ============================================================

import { config } from "dotenv";
import path from "path";
import { chromium } from "playwright";
config({ path: path.resolve(process.cwd(), ".env.local") });

function getArgValue(name: string): string | null {
  const arg = process.argv.find((a) => a.startsWith(`--${name}=`));
  return arg ? arg.split("=")[1] : null;
}

const RFCYLF_COMPETITIONS = [
  "Tercera Federación - Grupo 8",
  "1ª División Regional Aficionados - Grupo A",
  "1ª División Regional Aficionados - Grupo B",
  "Liga Nacional Juvenil",
  "Juvenil Regional - Grupo A",
  "Juvenil Regional - Grupo B",
];

const RFEF_COMPETITIONS = [
  "Primera Federación - Grupo 1",
  "Primera Federación - Grupo 2",
  "Segunda Federación - Grupo 1",
  "Segunda Federación - Grupo 2",
  "Segunda Federación - Grupo 3",
  "Segunda Federación - Grupo 4",
  "Segunda Federación - Grupo 5",
  "División de Honor - Grupo 1",
  "División de Honor - Grupo 2",
  "División de Honor - Grupo 3",
  "División de Honor - Grupo 4",
  "División de Honor - Grupo 5",
];

async function runDomainBatch(
  domain: string,
  competitions: string[],
  season: string,
  delayMatch: number,
  getSeasonConfig: any,
  runFederationScraperCore: any,
  statsAdmin: any
) {
  if (competitions.length === 0) return;

  console.log(`\n════════════════════════════════════════════════════════`);
  console.log(`  Dominio: ${domain} | ${competitions.length} competición(es) | Temporada ${season}`);
  console.log(`════════════════════════════════════════════════════════`);

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    locale: "es-ES",
    extraHTTPHeaders: {
      "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
  });

  await context.addCookies([
    {
      name: "cookie_aceptada",
      value: "1",
      domain,
      path: "/",
      secure: true,
      httpOnly: false,
      sameSite: "Lax",
    },
  ]);

  const page = await context.newPage();
  page.setDefaultNavigationTimeout(45000);
  page.setDefaultTimeout(30000);

  await page.goto(`https://${domain}/`, { waitUntil: "domcontentloaded" }).catch(() => null);
  await new Promise((r) => setTimeout(r, 2000));

  const session = { context, page };

  try {
    for (let i = 0; i < competitions.length; i++) {
      const compName = competitions[i];
      const compConfig = getSeasonConfig(season, compName);
      if (!compConfig) {
        console.warn(`  [SKIP] Sin configuración para ${compName} (${season})`);
        continue;
      }

      const maxMatchday = compName.startsWith("Primera Federación")
        ? 38
        : compName.startsWith("Segunda Federación") || compName.startsWith("Tercera Federación")
          ? 34
          : 30;

      console.log(`\n[${i + 1}/${competitions.length}] ${compName} (${season}) — max J${maxMatchday}`);
      try {
        const summary = await runFederationScraperCore(
          compConfig,
          {
            delayMatch,
            delayMatchday: 2500,
            maxMatchday,
            emptyLimit: 3,
          },
          { mode: "all" },
          statsAdmin,
          session
        );
        console.log(
          `  ✓ ${compName}: encontrados=${summary.matchesFound}, insertados=${summary.matchesInserted}, ` +
            `existentes=${summary.matchesExisting}, fallidos=${summary.matchesFailed}, motivo=${summary.stoppedBecause}`
        );

        if (summary.stoppedBecause === "blocked") {
          console.error(`  ✗ Bloqueo detectado en ${domain}. Deteniendo lote de este dominio.`);
          break;
        }
      } catch (err: any) {
        console.error(`  ✗ Error en ${compName}:`, err?.message || err);
      }

      if (i < competitions.length - 1) {
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
  } finally {
    await browser.close();
  }
}

async function main() {
  const scope = (getArgValue("scope") || "all").toLowerCase();
  const delayVal = getArgValue("delay");
  const delayMatch = delayVal ? parseInt(delayVal, 10) : 2000;
  const season = getArgValue("season") || "2026/2027";
  const filterVal = (getArgValue("filter") || "").toLowerCase().trim();
  const skipTercera = process.argv.includes("--skip-tercera");

  const { statsAdmin } = await import("../src/lib/supabase/stats-admin");
  const { runFederationScraperCore } = await import("../src/lib/federation/scraper");
  const { getSeasonConfig } = await import("../src/lib/federation/config");

  const matchesFilter = (name: string) =>
    !filterVal || name.toLowerCase().includes(filterVal);

  const rfcylfList =
    scope === "all" || scope === "rfcylf"
      ? RFCYLF_COMPETITIONS.filter(
          (c) => !(skipTercera && c === "Tercera Federación - Grupo 8") && matchesFilter(c)
        )
      : [];
  const rfefList =
    scope === "all" || scope === "rfef" ? RFEF_COMPETITIONS.filter(matchesFilter) : [];

  await runDomainBatch("www.rfcylf.es", rfcylfList, season, delayMatch, getSeasonConfig, runFederationScraperCore, statsAdmin);
  await runDomainBatch("marcadores.rfef.es", rfefList, season, delayMatch, getSeasonConfig, runFederationScraperCore, statsAdmin);

  console.log("\n════════════════════════════════════════════════════════");
  console.log("  SYNC MULTI-LIGA 2026/2027 FINALIZADO");
  console.log("════════════════════════════════════════════════════════\n");
  process.exit(0);
}

main().catch((err) => {
  console.error("Error fatal:", err);
  process.exit(1);
});
