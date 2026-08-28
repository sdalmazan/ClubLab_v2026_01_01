import { getTeamGPSCoverage } from "@/services/gps/gpsCanonicalService";
import { getTeamTopPerformers, getTeamDistributions } from "@/services/gps/benchmarkService";
import { TeamTopPerformers } from "@/components/performance/gps/TeamTopPerformers";
import { TeamDistributionChart } from "@/components/performance/gps/TeamDistributionChart";
import { PlayerGPSCoverageBadge } from "@/components/performance/gps/PlayerGPSCoverageBadge";

// Simplified layout for Team page. Requires actual team ID logic.
export default async function TeamMonitoringPage() {
  const orgId = "default-org-id"; // Placeholder, normally from auth context
  const teamId = "default-team-id"; // Placeholder

  const coverage = await getTeamGPSCoverage(teamId, orgId);
  
  const topDist = await getTeamTopPerformers(orgId, 'distance_m', 'MATCH', 5);
  const topHsd = await getTeamTopPerformers(orgId, 'hsd_m', 'MATCH', 5);
  const topSprint = await getTeamTopPerformers(orgId, 'sprint_m', 'MATCH', 5);
  const topSpeed = await getTeamTopPerformers(orgId, 'max_speed_kmh', 'MATCH', 5);

  const distDistro = await getTeamDistributions(orgId, 'MATCH');

  return (
    <div className="max-w-7xl mx-auto p-6 space-y-8">
      <header className="border-b border-slate-100 pb-6">
        <h1 className="text-2xl font-bold text-slate-900">Team GPS Overview</h1>
        <p className="text-slate-500">Current Week & Last Match</p>
      </header>

      {/* Top Performers */}
      <section>
        <h2 className="text-lg font-semibold text-slate-800 mb-4">Top Performers (Match)</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <TeamTopPerformers title="Total Distance (m)" metric="distance_m" performers={topDist} />
          <TeamTopPerformers title="High Speed Distance (m)" metric="hsd_m" performers={topHsd} />
          <TeamTopPerformers title="Sprint Distance (m)" metric="sprint_m" performers={topSprint} />
          <TeamTopPerformers title="Max Speed (km/h)" metric="max_speed_kmh" performers={topSpeed} />
        </div>
      </section>

      {/* Distributions */}
      <section>
        <h2 className="text-lg font-semibold text-slate-800 mb-4">Team Distributions (Match)</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <TeamDistributionChart title="Total Distance (m)" data={distDistro} />
          {/* Add more charts as needed */}
        </div>
      </section>

      {/* Coverage Grid */}
      <section>
        <h2 className="text-lg font-semibold text-slate-800 mb-4">Squad Data Coverage</h2>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {coverage.map(c => (
              <div key={c.player_id} className="flex flex-col items-center p-3 border border-slate-100 rounded-lg hover:bg-slate-50">
                <span className="text-sm font-medium text-slate-700 truncate w-full text-center mb-2">
                  Player {c.player_id.substring(0, 4)}...
                </span>
                <PlayerGPSCoverageBadge status={c.coverage_status} percent={c.coverage_percent} />
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
