import { getTeamGPSCoverage } from "@/services/gps/gpsCanonicalService";
import { getTeamTopPerformers, getTeamDistributions } from "@/services/gps/benchmarkService";
import { TeamTopPerformers } from "@/components/performance/gps/TeamTopPerformers";
import { TeamDistributionChart } from "@/components/performance/gps/TeamDistributionChart";
import { PlayerGPSCoverageBadge } from "@/components/performance/gps/PlayerGPSCoverageBadge";
import { requireStaffRole } from "@/lib/permissions/serverRole";
import { createClient } from "@/lib/supabase/server";

export default async function TeamMonitoringPage() {
  const ctx = await requireStaffRole();
  const orgId = ctx.organizationId || "";
  let teamId = ctx.teamId || "";

  if (!teamId && orgId) {
    const supabase = await createClient();
    const { data: firstTeam } = await supabase
      .from("teams")
      .select("id")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    teamId = firstTeam?.id || "";
  }

  if (!orgId || !teamId) {
    return (
      <div className="max-w-5xl mx-auto p-6">
        <div className="rounded-xl border border-white/10 bg-slate-900 p-10 text-center text-xs font-mono text-slate-400">
          No hay un equipo activo configurado para mostrar métricas GPS de plantilla.
        </div>
      </div>
    );
  }

  const [coverage, topDist, topHsd, topSprint, topSpeed, distDistro] = await Promise.all([
    getTeamGPSCoverage(teamId, orgId),
    getTeamTopPerformers(orgId, "distance_m", "MATCH", 5),
    getTeamTopPerformers(orgId, "hsd_m", "MATCH", 5),
    getTeamTopPerformers(orgId, "sprint_m", "MATCH", 5),
    getTeamTopPerformers(orgId, "max_speed_kmh", "MATCH", 5),
    getTeamDistributions(orgId, "MATCH"),
  ]);

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12 text-slate-100">
      <header className="border-b border-white/10 pb-4">
        <h1 className="text-xl font-bold text-white tracking-tight">Resumen GPS del Equipo</h1>
        <p className="text-xs text-slate-400 mt-0.5">Semana actual y último partido registrado</p>
      </header>

      {/* Top Performers */}
      <section className="space-y-3">
        <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-300">
          Líderes físicos (Partido)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <TeamTopPerformers title="Distancia Total (m)" metric="distance_m" performers={topDist} />
          <TeamTopPerformers title="Alta Velocidad HSR (m)" metric="hsd_m" performers={topHsd} />
          <TeamTopPerformers title="Distancia Sprint (m)" metric="sprint_m" performers={topSprint} />
          <TeamTopPerformers title="Velocidad Máx. (km/h)" metric="max_speed_kmh" performers={topSpeed} />
        </div>
      </section>

      {/* Distributions */}
      <section className="space-y-3">
        <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-300">
          Distribuciones del Equipo (Partido)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <TeamDistributionChart title="Distancia Total (m)" data={distDistro} />
        </div>
      </section>

      {/* Coverage Grid */}
      <section className="space-y-3">
        <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-300">
          Cobertura de Datos GPS
        </h2>
        <div className="bg-slate-900 rounded-xl border border-white/10 p-4">
          {coverage.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-6">
              Sin sesiones GPS registradas todavía para esta plantilla.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {coverage.map((c) => (
                <div
                  key={c.player_id}
                  className="flex flex-col items-center p-3 border border-white/10 bg-slate-950 rounded-lg"
                >
                  <span className="text-xs font-mono text-slate-300 truncate w-full text-center mb-2">
                    Jugador {c.player_id.substring(0, 4)}
                  </span>
                  <PlayerGPSCoverageBadge status={c.coverage_status} percent={c.coverage_percent} />
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
