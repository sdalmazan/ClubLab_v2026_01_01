import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedPlayerContext, getLocalDateString } from "@/lib/auth/playerContext";

function toMadridDate(isoString: string | null | undefined): string | null {
  if (!isoString) return null;
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(d);
}

function addDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().split("T")[0];
}

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    const ctx = await getAuthenticatedPlayerContext(supabase, user);
    if (!ctx.organizationId) {
      return NextResponse.json({
        authenticated: true,
        hasOrg: false,
        role: ctx.role,
        isStaff: ctx.isStaff,
        player: null,
      });
    }

    const adminSb = createAdminClient();
    const todayDate = getLocalDateString();

    const orgRes = await adminSb
      .from("organizations")
      .select("name, logo_url, settings")
      .eq("id", ctx.organizationId)
      .maybeSingle();

    const orgData = orgRes.data as any;
    const club = {
      name: orgData?.settings?.club_name || orgData?.name || "ClubLab",
      logoUrl: orgData?.logo_url || orgData?.settings?.club_logo_url || null,
    };

    if (!ctx.player) {
      return NextResponse.json({
        authenticated: true,
        hasOrg: true,
        role: ctx.role,
        isStaff: ctx.isStaff,
        club,
        player: null,
        todayDate,
        todaySession: null,
        todayCheckin: null,
        todayCheckout: null,
        wellnessHistory: [],
        rpeHistory: [],
        injuries: [],
        loads: {
          latestAcwr: null,
          weeklyLoadAu: null,
          weeklyLoadChangePercent: null,
          monthlySessionHours: 0,
          monthlySessionCount: 0,
        },
        latestTest: null,
        recommendations: [],
        tasks: [],
        gpsSummary: null,
      });
    }

    const playerId = ctx.player.id;
    const teamId = ctx.player.team_id;
    const monthAgoStr = addDays(todayDate, -30);

    let todaySessionQuery = adminSb
      .from("training_sessions")
      .select("*")
      .eq("organization_id", ctx.organizationId)
      .eq("date", todayDate)
      .neq("session_type", "rest")
      .order("start_time", { ascending: true })
      .limit(1);

    if (teamId) {
      todaySessionQuery = todaySessionQuery.eq("team_id", teamId);
    }

    let todayMatchQuery = adminSb
      .from("matches")
      .select("*")
      .eq("organization_id", ctx.organizationId)
      .eq("date", todayDate)
      .limit(1);

    if (teamId) {
      todayMatchQuery = todayMatchQuery.eq("team_id", teamId);
    }

    const [
      todaySessRes,
      todayMatchRes,
      wellnessRes,
      rpeRes,
      injuriesRes,
      loadsRes,
      testsRes,
      recsRes,
      tasksRes,
      gpsRes,
    ] = await Promise.all([
      todaySessionQuery.maybeSingle(),
      todayMatchQuery.maybeSingle(),
      adminSb
        .from("player_wellness_checkins")
        .select("*")
        .eq("player_id", playerId)
        .order("date", { ascending: false })
        .limit(14),
      adminSb
        .from("rpe_entries")
        .select("*, training_sessions(date, title, duration_min)")
        .eq("player_id", playerId)
        .order("created_at", { ascending: false })
        .limit(30),
      adminSb
        .from("injuries")
        .select("id, injury_type, body_part, occurred_date, expected_return_date, status, severity, is_confidential, notes, validation_status")
        .eq("player_id", playerId)
        .order("occurred_date", { ascending: false })
        .limit(20),
      adminSb
        .from("player_loads")
        .select("date, session_load, acute_load, chronic_load, acwr, monotony, strain")
        .eq("player_id", playerId)
        .order("date", { ascending: false })
        .limit(14),
      adminSb
        .from("physical_test_results")
        .select("id, date, value, percentile, notes, physical_tests(name, unit, category)")
        .eq("player_id", playerId)
        .order("date", { ascending: false })
        .limit(5),
      adminSb
        .from("player_recommendations")
        .select("*")
        .eq("player_id", playerId)
        .order("created_at", { ascending: false })
        .limit(20),
      adminSb
        .from("player_tasks")
        .select("id, status, staff_comment, created_at, exercise:exercises(id, title, description, category, difficulty)")
        .eq("player_id", playerId)
        .order("created_at", { ascending: false })
        .limit(20),
      adminSb
        .from("gps_canonical_sessions")
        .select("id, session_date, session_type, duration_s, distance_m, hsd_m, sprint_m, max_speed_kmh, distance_per_min_m")
        .eq("player_id", playerId)
        .eq("organization_id", ctx.organizationId)
        .order("session_date", { ascending: false })
        .limit(10),
    ]);

    let todaySession: any = todaySessRes.data || null;
    if (!todaySession && todayMatchRes.data) {
      const m = todayMatchRes.data as any;
      todaySession = {
        id: m.session_id || m.id,
        date: m.date,
        title: `Partido vs ${m.opponent || "Rival"}`,
        start_time: "18:00",
        duration_min: 120,
        session_type: "match",
        is_match: true,
        match_id: m.id,
      };
    }

    const wellnessHistory = wellnessRes.data || [];
    const rpeHistory = rpeRes.data || [];
    const injuries = injuriesRes.data || [];
    const loadRows = loadsRes.data || [];
    const testRows = testsRes.data || [];
    const recommendations = recsRes.data || [];
    const tasks = tasksRes.data || [];
    const gpsSessions = gpsRes.data || [];

    const todayCheckin = wellnessHistory.find((w: any) => w.date === todayDate) || null;
    const todayCheckout = rpeHistory.find((r: any) => toMadridDate(r.created_at) === todayDate) || null;

    // Load metrics (strictly from real player_loads & rpe_entries)
    const weekStartStr = addDays(todayDate, -6);
    const prevWeekStartStr = addDays(todayDate, -13);
    const prevWeekEndStr = addDays(todayDate, -7);

    let thisWeekLoad = 0;
    let prevWeekLoad = 0;
    let hasLoadData = false;

    for (const row of loadRows as any[]) {
      if (row.session_load == null) continue;
      hasLoadData = true;
      if (row.date >= weekStartStr && row.date <= todayDate) {
        thisWeekLoad += Number(row.session_load) || 0;
      } else if (row.date >= prevWeekStartStr && row.date <= prevWeekEndStr) {
        prevWeekLoad += Number(row.session_load) || 0;
      }
    }

    const weeklyLoadChangePercent =
      prevWeekLoad > 0 ? Math.round(((thisWeekLoad - prevWeekLoad) / prevWeekLoad) * 100) : null;

    const latestAcwr = loadRows.find((r: any) => r.acwr != null)?.acwr ?? null;

    // Monthly session hours from real RPE entries
    const monthlyRpe = rpeHistory.filter((r: any) => {
      const d = toMadridDate(r.created_at) || (r.training_sessions as any)?.date;
      return d && d >= monthAgoStr && d <= todayDate;
    });
    const monthlyMinutes = monthlyRpe.reduce(
      (acc: number, r: any) => acc + Number((r.training_sessions as any)?.duration_min || 90),
      0
    );

    const latestTest = testRows[0] || null;

    // GPS canonical summary
    let gpsSummary: {
      sessionCount: number;
      avgDistanceKm: number;
      avgHsdM: number;
      maxSpeedKmh: number;
      latestSessionDate: string | null;
    } | null = null;

    if (gpsSessions.length > 0) {
      const totalDistM = gpsSessions.reduce((acc: number, s: any) => acc + Number(s.distance_m || 0), 0);
      const totalHsdM = gpsSessions.reduce((acc: number, s: any) => acc + Number(s.hsd_m || 0), 0);
      const maxSpd = Math.max(...gpsSessions.map((s: any) => Number(s.max_speed_kmh || 0)));
      gpsSummary = {
        sessionCount: gpsSessions.length,
        avgDistanceKm: Number((totalDistM / gpsSessions.length / 1000).toFixed(2)),
        avgHsdM: Math.round(totalHsdM / gpsSessions.length),
        maxSpeedKmh: Number(maxSpd.toFixed(1)),
        latestSessionDate: gpsSessions[0].session_date ?? null,
      };
    }

    return NextResponse.json({
      authenticated: true,
      hasOrg: true,
      role: ctx.role,
      isStaff: ctx.isStaff,
      club,
      player: ctx.player,
      todayDate,
      todaySession,
      todayCheckin,
      todayCheckout,
      wellnessHistory,
      rpeHistory,
      injuries,
      loads: {
        latestAcwr: latestAcwr != null ? Number(latestAcwr) : null,
        weeklyLoadAu: hasLoadData ? Math.round(thisWeekLoad) : null,
        weeklyLoadChangePercent,
        monthlySessionHours: Number((monthlyMinutes / 60).toFixed(1)),
        monthlySessionCount: monthlyRpe.length,
        rows: loadRows,
      },
      latestTest,
      recommendations,
      tasks,
      gpsSummary,
    });
  } catch (err: any) {
    console.error("[GET /api/player/me] Error:", err);
    return NextResponse.json(
      { error: err.message || "Error al cargar los datos del jugador." },
      { status: 500 }
    );
  }
}
