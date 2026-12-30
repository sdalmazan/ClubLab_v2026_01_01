import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { statsAdmin } from "@/lib/supabase/stats-admin";
import { buildTeamNameResolver } from "@/lib/federation/teamAliases";

export async function GET(request: Request) {
  try {
    const supabase = await createClient();

    // Check session
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const season = searchParams.get("season") || "2025/2026";
    const competition = searchParams.get("competition") || "Tercera Federación - Grupo 8";

    // Fetch matches from Statistics_DB
    const { data: matches, error } = await statsAdmin
      .from("stat_matches")
      .select("*")
      .eq("season", season)
      .eq("competition", competition)
      .order("matchday", { ascending: true })
      .order("match_date", { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const rawMatches: any[] = matches || [];
    const allRawNames: string[] = [];
    const playedRawNames: string[] = [];
    for (const m of rawMatches) {
      const isPlayed =
        m.home_score !== null &&
        m.away_score !== null &&
        Number(m.home_score) >= 0 &&
        Number(m.away_score) >= 0;
      if (m.home_team) {
        allRawNames.push(m.home_team);
        if (isPlayed) playedRawNames.push(m.home_team);
      }
      if (m.away_team) {
        allRawNames.push(m.away_team);
        if (isPlayed) playedRawNames.push(m.away_team);
      }
    }
    const resolveTeam = buildTeamNameResolver(allRawNames, playedRawNames);
    const normalized = rawMatches.map((m) => ({
      ...m,
      home_team: m.home_team ? resolveTeam(m.home_team) : m.home_team,
      away_team: m.away_team ? resolveTeam(m.away_team) : m.away_team,
    }));

    return NextResponse.json(normalized, {
      headers: {
        "Cache-Control": "private, max-age=300, stale-while-revalidate=3600",
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
