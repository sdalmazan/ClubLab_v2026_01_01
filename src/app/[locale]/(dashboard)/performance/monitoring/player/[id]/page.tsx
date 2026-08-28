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
    <div className="max-w-6xl mx-auto p-6 space-y-8">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-slate-100 pb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{player.first_name} {player.last_name}</h1>
          <p className="text-slate-500">{player.membership?.teams?.name || 'No Team'}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-slate-500 bg-slate-100 px-3 py-1 rounded-full font-medium">
            {player.availability_status}
          </span>
          <PlayerGPSCoverageBadge 
            status={coverage?.coverage_status || 'UNKNOWN'} 
            percent={coverage?.coverage_percent} 
          />
        </div>
      </header>

      {/* Latest Session */}
      <section>
        <h2 className="text-lg font-semibold text-slate-800 mb-4">Latest GPS Session</h2>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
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
      <section>
        <h2 className="text-lg font-semibold text-slate-800 mb-4">Team Comparison (Match)</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <PlayerBenchmarkChart title="Distance (m)" benchmark={benchDist} />
          <PlayerBenchmarkChart title="HSD (m)" benchmark={benchHsd} />
          <PlayerBenchmarkChart title="Max Speed (km/h)" benchmark={benchMaxSpd} />
          <PlayerBenchmarkChart title="HMLD" benchmark={benchHmld} />
        </div>
      </section>

      {/* History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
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
