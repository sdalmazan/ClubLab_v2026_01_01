#!/usr/bin/env tsx
/**
 * Unified parameterized federation ingestion CLI runner.
 *
 * Examples:
 *   npx tsx scripts/ingest-federation.ts --season 2026/2027 --competition "Tercera Federación - Grupo 8" --comp-code 19518393 --group-code 19518394 --season-code 22 --jornada 1
 *   npx tsx scripts/ingest-federation.ts --season 2025/2026 --competition "Tercera Federación - Grupo 8" --comp-code 19518393 --group-code 19518394 --season-code 21 --from 1 --to 34 --delay 2500
 *   npx tsx scripts/ingest-federation.ts --season 2025/2026 --competition "División de Honor Juvenil" --domain www.rfef.es --comp-code ... --group-code ... --season-code ... --all
 */

import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

import { createClient } from "@supabase/supabase-js";
import { runFederationScraper } from "../src/lib/federation/scraper";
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

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.help) {
    console.log(`
ClubLab Federation Ingestion CLI

Required flags:
  --season <YYYY/YYYY>         Season label (e.g. 2026/2027)
  --competition <name>         Competition display name stored in stat_matches
  --comp-code <code>           Federation competition code (CodCompeticion)
  --group-code <code>          Federation group code (CodGrupo)
  --season-code <code>         Federation season code (CodTemporada)

Optional flags:
  --domain <host>              Federation host (default: www.rfcylf.es)
  --region <name>              Region label (default: Castilla y León)
  --agrupacion <code>          Optional cod_agrupacion parameter
  --jornada <n>                Scrape a single matchday
  --from <n> --to <n>          Scrape an inclusive range of matchdays
  --all                        Auto-detect and scrape all available matchdays
  --delay <ms>                 Delay between match PDF downloads (default: 2500)
  --delay-matchday <ms>        Delay between matchdays (default: 5000)
  --max-matchday <n>           Upper safety bound for progressive mode (default: 45)
  --empty-limit <n>            Consecutive empty matchdays before stopping (default: 3)
`);
    process.exit(0);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_FEDERATION_SUPABASE_URL;
  const serviceKey = process.env.FEDERATION_SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_FEDERATION_SUPABASE_URL or FEDERATION_SUPABASE_SERVICE_ROLE_KEY in .env.local"
    );
  }

  const config: CompetitionConfig = {
    season: requireArg(args, "season"),
    competitionName: requireArg(args, "competition"),
    region: typeof args.region === "string" ? args.region : "Castilla y León",
    competicion: requireArg(args, "comp-code"),
    grupo: requireArg(args, "group-code"),
    temporada: requireArg(args, "season-code"),
    domain: typeof args.domain === "string" ? args.domain : "www.rfcylf.es",
    codAgrupacion: typeof args.agrupacion === "string" ? args.agrupacion : undefined,
  };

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
