import { NextResponse } from "next/server";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedPlayerContext } from "@/lib/auth/playerContext";

export async function GET() {
  try {
    const supabase = await createServerClient();
    const supabaseAdmin = createAdminClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ success: false, error: "No autenticado" }, { status: 401 });
    }

    const ctx = await getAuthenticatedPlayerContext(supabase, user);
    if (!ctx.player || !ctx.organizationId) {
      return NextResponse.json({
        success: false,
        error: "Perfil de jugador no encontrado.",
      }, { status: 404 });
    }

    const orgId = ctx.organizationId;
    const playerId = ctx.player.id;
    const playerPos = ctx.player.positions?.[0] || "all";

    // 2. Fetch all player metrics in wimu_player_session_metrics
    const { data: myMetrics } = await supabaseAdmin
      .from("wimu_player_session_metrics")
      .select("*, wimu_sessions(session_date, session_type, detection_mode)")
      .eq("player_id", playerId)
      .order("created_at", { ascending: false });

    // 3. Fetch squad metrics — RESTRICTED to same organization via session ownership
    let allSquadMetrics: any[] = [];
    const { data: orgSessions } = await supabaseAdmin
      .from("wimu_sessions")
      .select("id")
      .eq("organization_id", orgId);

    const orgSessionIds = (orgSessions || []).map((s: any) => s.id);

    if (orgSessionIds.length > 0) {
      const pageSize = 1000;
      for (let from = 0; ; from += pageSize) {
        const { data: squadPage, error: sqErr } = await supabaseAdmin
          .from("wimu_player_session_metrics")
          .select("player_id, distance_km, hsr_m, sprints_count, max_speed_kmh, player_load_min, players(id, player_team_memberships(positions, status))")
          .in("session_id", orgSessionIds)
          .range(from, from + pageSize - 1);
        if (sqErr || !squadPage || squadPage.length === 0) break;
        allSquadMetrics.push(...squadPage);
        if (squadPage.length < pageSize) break;
      }
    }

    // Compute player personal averages & records
    const sessionCount = myMetrics?.length || 0;
    let avgDist = 0, avgHsr = 0, avgSprints = 0, maxSpeed = 0, avgPlMin = 0;
    let latestHeatmap: any[] = [];

    if (myMetrics && myMetrics.length > 0) {
      const totalDist = myMetrics.reduce((acc, m) => acc + Number(m.distance_km || 0), 0);
      const totalHsr = myMetrics.reduce((acc, m) => acc + Number(m.hsr_m || 0), 0);
      const totalSprints = myMetrics.reduce((acc, m) => acc + Number(m.sprints_count || 0), 0);
      const totalPlMin = myMetrics.reduce((acc, m) => acc + Number(m.player_load_min || 0), 0);

      avgDist = Number((totalDist / sessionCount).toFixed(2));
      avgHsr = Number((totalHsr / sessionCount).toFixed(1));
      avgSprints = Number((totalSprints / sessionCount).toFixed(1));
      avgPlMin = Number((totalPlMin / sessionCount).toFixed(2));
      maxSpeed = Math.max(...myMetrics.map(m => Number(m.max_speed_kmh || 0)));

      latestHeatmap = myMetrics[0]?.heatmap_data || [];
    }

    // Compute dynamic percentiles
    // Group averages per player across the squad
    const playerAverages: Record<string, {
      dist: number;
      hsr: number;
      sprints: number;
      maxSpeed: number;
      plMin: number;
      position: string;
    }> = {};

    if (allSquadMetrics && Array.isArray(allSquadMetrics)) {
      const tempAcc: Record<string, { count: number; dist: number; hsr: number; sprints: number; maxSpeed: number; plMin: number; pos: string }> = {};

      allSquadMetrics.forEach(m => {
        const pid = m.player_id;
        if (!pid) return;
        const playerObj: any = Array.isArray(m.players) ? m.players[0] : m.players;
        const memberships: any[] = Array.isArray(playerObj?.player_team_memberships)
          ? playerObj.player_team_memberships
          : playerObj?.player_team_memberships
            ? [playerObj.player_team_memberships]
            : [];
        const activeMem = memberships.find((mm: any) => mm.status === "active") || memberships[0];
        const pos = activeMem?.positions?.[0] || "all";
        if (!tempAcc[pid]) {
          tempAcc[pid] = { count: 0, dist: 0, hsr: 0, sprints: 0, maxSpeed: 0, plMin: 0, pos };
        }
        tempAcc[pid].count += 1;
        tempAcc[pid].dist += Number(m.distance_km || 0);
        tempAcc[pid].hsr += Number(m.hsr_m || 0);
        tempAcc[pid].sprints += Number(m.sprints_count || 0);
        tempAcc[pid].maxSpeed = Math.max(tempAcc[pid].maxSpeed, Number(m.max_speed_kmh || 0));
        tempAcc[pid].plMin += Number(m.player_load_min || 0);
      });

      Object.entries(tempAcc).forEach(([pid, stat]) => {
        const c = stat.count || 1;
        playerAverages[pid] = {
          dist: stat.dist / c,
          hsr: stat.hsr / c,
          sprints: stat.sprints / c,
          maxSpeed: stat.maxSpeed,
          plMin: stat.plMin / c,
          position: stat.pos,
        };
      });
    }

    // Helper to calculate percentile: (% of players with score <= player's score)
    const calcPercentile = (values: number[], targetVal: number): number => {
      if (values.length === 0) return 50;
      const countBelow = values.filter(v => v <= targetVal).length;
      return Math.min(99, Math.max(1, Math.round((countBelow / values.length) * 100)));
    };

    const allPlayersList = Object.values(playerAverages);
    const samePosPlayersList = allPlayersList.filter(p => p.position === playerPos);

    // General Squad Percentiles
    const generalPercentiles = {
      distance: calcPercentile(allPlayersList.map(p => p.dist), avgDist),
      hsr: calcPercentile(allPlayersList.map(p => p.hsr), avgHsr),
      sprints: calcPercentile(allPlayersList.map(p => p.sprints), avgSprints),
      maxSpeed: calcPercentile(allPlayersList.map(p => p.maxSpeed), maxSpeed),
      playerLoadMin: calcPercentile(allPlayersList.map(p => p.plMin), avgPlMin),
    };

    // Position Percentiles
    const positionPercentiles = {
      distance: calcPercentile(samePosPlayersList.map(p => p.dist), avgDist),
      hsr: calcPercentile(samePosPlayersList.map(p => p.hsr), avgHsr),
      sprints: calcPercentile(samePosPlayersList.map(p => p.sprints), avgSprints),
      maxSpeed: calcPercentile(samePosPlayersList.map(p => p.maxSpeed), maxSpeed),
      playerLoadMin: calcPercentile(samePosPlayersList.map(p => p.plMin), avgPlMin),
    };

    // Real multi-team global benchmark is not available yet — return null instead of fabricated numbers
    const globalPercentiles = null;

    // Compute extended summary metrics from latest session
    const latestSession = myMetrics && myMetrics.length > 0 ? myMetrics[0] : null;

    return NextResponse.json({
      success: true,
      player: {
        id: playerId,
        name: ctx.player.sporting_name || `${ctx.player.first_name || ""} ${ctx.player.last_name || ""}`.trim(),
        position: playerPos,
      },
      summary: {
        sessionCount,
        avgDist,
        avgHsr,
        avgSprints,
        maxSpeed,
        avgPlMin,
        // Latest session extended metrics
        latestHmldM:           latestSession?.hmld_m ?? null,
        latestMetabolicPower:  latestSession?.metabolic_power_wkg ?? null,
        latestPlayerLoad:      latestSession?.player_load ?? null,
        latestExplosiveDist:   latestSession?.explosive_distance_m ?? null,
        latestAccwrRatio:      latestSession?.acwr_ratio ?? null,
        latestWcs:             latestSession?.worst_case_scenarios ?? null,
      },
      latestHeatmap,
      latestSprintVectors:    latestSession?.sprint_vectors ?? [],
      myMetrics: myMetrics || [],
      percentiles: {
        general: generalPercentiles,
        byPosition: positionPercentiles,
        global: globalPercentiles,
      },
    });
  } catch (err: any) {
    console.error("Error fetching player GPS stats:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Error al obtener estadísticas GPS del jugador." },
      { status: 500 }
    );
  }
}
