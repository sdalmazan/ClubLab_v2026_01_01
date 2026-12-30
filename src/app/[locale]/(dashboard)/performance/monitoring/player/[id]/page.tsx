import { getPlayerById } from "@/services/players";
import { getPlayerLastGPSSession, getPlayerMatchHistory, getPlayerTrainingHistory, getPlayerGPSCoverage } from "@/services/gps/gpsCanonicalService";
import { getPlayerTeamBenchmark } from "@/services/gps/benchmarkService";
import { PlayerGPSCard } from "@/components/performance/gps/PlayerGPSCard";
import { PlayerGPSCoverageBadge } from "@/components/performance/gps/PlayerGPSCoverageBadge";
import { GPSDataQualityPanel } from "@/components/performance/gps/GPSDataQualityPanel";
import { PlayerBenchmarkChart } from "@/components/performance/gps/PlayerBenchmarkChart";
import { PlayerMatchHistory } from "@/components/performance/gps/PlayerMatchHistory";
import { PlayerTrainingHistory } from "@/components/performance/gps/PlayerTrainingHistory";
import { notFound } from "next/navigation";

export default async function PlayerMonitoringPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  const playerId = resolvedParams.id;
  
  const player = await getPlayerById(playerId);
  if (!player) notFound();

  const [lastSession, coverage, matchHistory, trainingHistory] = await Promise.all([
    getPlayerLastGPSSession(playerId),
    getPlayerGPSCoverage(playerId),
    getPlayerMatchHistory(playerId, 10),
    getPlayerTrainingHistory(playerId, 7),
  ]);

  const orgId = player.organization_id;

  const [benchDist, benchHsd, benchMaxSpd, benchHmld] = await Promise.all([
    getPlayerTeamBenchmark(playerId, orgId, 'distance_m', 'MATCH'),
    getPlayerTeamBenchmark(playerId, orgId, 'hsd_m', 'MATCH'),
    getPlayerTeamBenchmark(playerId, orgId, 'max_speed_kmh', 'MATCH'),
    getPlayerTeamBenchmark(playerId, orgId, 'hmld_m', 'MATCH'),
  ]);

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12 text-slate-100">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">
            {player.first_name} {player.last_name}
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            {player.membership?.teams?.name || "Sin equipo"}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="text-[11px] font-mono uppercase text-slate-300 bg-slate-900 border border-white/10 px-2.5 py-1 rounded-md">
            {player.availability_status || "Disponible"}
          </span>
          <PlayerGPSCoverageBadge
            status={coverage?.coverage_status || "UNKNOWN"}
            percent={coverage?.coverage_percent}
          />
        </div>
      </header>

      {/* Latest Session */}
      <section className="space-y-3">
        <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-300">
          Última Sesión GPS
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2">
            <PlayerGPSCard session={lastSession} />
          </div>
          <div>
            <GPSDataQualityPanel
              flags={lastSession?.data_quality_flags || []}
              sampleCount={lastSession?.sample_count ?? null}
              gapCount={lastSession?.gap_count ?? null}
              coveragePercent={lastSession?.coverage_percent ?? null}
              sourceEngine={lastSession?.source_engine_version ?? null}
              contractVersion={lastSession?.contract_version ?? null}
            />
          </div>
        </div>
      </section>

      {/* Benchmarks */}
      <section className="space-y-3">
        <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-300">
          Comparativa vs Equipo (Partido)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <PlayerBenchmarkChart title="Distancia (m)" benchmark={benchDist} />
          <PlayerBenchmarkChart title="HSR (m)" benchmark={benchHsd} />
          <PlayerBenchmarkChart title="Velocidad Máx. (km/h)" benchmark={benchMaxSpd} />
          <PlayerBenchmarkChart title="HMLD (m)" benchmark={benchHmld} />
        </div>
      </section>

      {/* History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section>
          <PlayerMatchHistory sessions={matchHistory} totalMatches={10} />
        </section>
        <section>
          <PlayerTrainingHistory sessions={trainingHistory} />
        </section>
      </div>
    </div>
  );
}
