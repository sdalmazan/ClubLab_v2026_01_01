import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { statsAdmin } from "@/lib/supabase/stats-admin";
import { getAllOrgVideoAnalyses } from "@/services/videoAnalysis";
import type { VideoItem } from "@/lib/clublab/types";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const { data: orgRole } = await supabase
      .from("user_organization_roles")
      .select("organization_id")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

    if (!orgRole?.organization_id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const seasonFilter = searchParams.get("season")?.trim() || "";

    // Single query for all org video analyses
    const analyses = await getAllOrgVideoAnalyses();

    const rowsWithClips = analyses.filter((entry) => {
      const videos = entry.data?.videos;
      if (!Array.isArray(videos)) return false;
      return videos.some((v) => Array.isArray(v?.clips) && v.clips.length > 0);
    });

    if (rowsWithClips.length === 0) {
      return NextResponse.json({ clips: [] });
    }

    const matchIds = Array.from(new Set(rowsWithClips.map((r) => r.match_id)));

    // Single batched query to Statistics_DB for match metadata
    const matchesMap = new Map<string, any>();
    const chunkSize = 100;
    for (let i = 0; i < matchIds.length; i += chunkSize) {
      const chunk = matchIds.slice(i, i + chunkSize);
      const { data: matches, error: matchesErr } = await statsAdmin
        .from("stat_matches")
        .select(
          "id, season, competition, matchday, match_date, home_team, away_team, home_score, away_score"
        )
        .in("id", chunk);

      if (matchesErr) {
        return NextResponse.json({ error: matchesErr.message }, { status: 500 });
      }

      for (const m of matches || []) {
        matchesMap.set(String(m.id), m);
      }
    }

    const clips: any[] = [];
    for (const entry of rowsWithClips) {
      const matchMeta = matchesMap.get(String(entry.match_id));
      if (seasonFilter && matchMeta?.season && matchMeta.season !== seasonFilter) {
        continue;
      }

      const videos = (entry.data?.videos || []) as VideoItem[];
      for (const vid of videos) {
        if (!Array.isArray(vid?.clips) || vid.clips.length === 0) continue;

        for (const clip of vid.clips) {
          clips.push({
            ...clip,
            matchId: entry.match_id,
            matchTitle: matchMeta
              ? `${matchMeta.home_team || "Local"} vs ${matchMeta.away_team || "Visitante"}`
              : "Partido sin metadatos",
            matchDate: matchMeta?.match_date || null,
            matchday: matchMeta?.matchday ?? null,
            season: matchMeta?.season || null,
            home_team: matchMeta?.home_team || null,
            away_team: matchMeta?.away_team || null,
            videoType: vid.type,
            video_url: vid.url || "",
            video_source: vid.type,
            videoItem: {
              id: vid.id,
              type: vid.type,
              url: vid.url,
              title: vid.title,
              halves: vid.halves,
              isFinalized: vid.isFinalized,
              clips: [],
            },
          });
        }
      }
    }

    return NextResponse.json({ clips });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to load clips" },
      { status: 500 }
    );
  }
}
