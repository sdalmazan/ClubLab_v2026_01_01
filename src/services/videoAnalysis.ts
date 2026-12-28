import { createClient } from "@/lib/supabase/server";
import { cookies } from "next/headers";
import type { SessionVideoData } from "@/lib/clublab/types";

const EMPTY_VIDEO_DATA: SessionVideoData = {
  general_notes: "",
  videos: [],
  montages: [],
  cut_bank: [],
};

async function resolveActiveOrgContext() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authErr,
  } = await supabase.auth.getUser();

  if (authErr || !user) {
    return { supabase, user: null, orgId: null as string | null };
  }

  const cookieStore = await cookies();
  const activeOrgId = cookieStore.get("cl_active_org_id")?.value;

  const { data: userRole } = await supabase
    .from("user_organization_roles")
    .select("organization_id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  // Never trust an arbitrary org cookie — scope to caller's membership
  const orgId =
    activeOrgId && activeOrgId === userRole?.organization_id
      ? activeOrgId
      : userRole?.organization_id ?? null;

  return { supabase, user, orgId };
}

/**
 * Retrieves the stored video analysis session data for a given match ID
 * from public.org_match_video_analyses (strictly RLS-scoped to the caller's org).
 */
export async function getVideoAnalysis(matchId: string): Promise<SessionVideoData> {
  try {
    const { supabase, orgId } = await resolveActiveOrgContext();
    if (!orgId) return EMPTY_VIDEO_DATA;

    const { data, error } = await supabase
      .from("org_match_video_analyses")
      .select("data")
      .eq("organization_id", orgId)
      .eq("match_id", matchId)
      .maybeSingle();

    if (!error && data?.data) {
      return data.data as SessionVideoData;
    }
  } catch (err) {
    console.warn("[videoAnalysis] Could not fetch video analysis:", err);
  }

  return EMPTY_VIDEO_DATA;
}

/**
 * Saves video analysis session data (half timestamps, clips, montages, annotations)
 * directly into public.org_match_video_analyses via atomic upsert.
 */
export async function saveVideoAnalysis(
  matchId: string,
  videoData: SessionVideoData
): Promise<void> {
  const { supabase, orgId } = await resolveActiveOrgContext();
  if (!orgId) {
    throw new Error("No active organization found for saving video analysis");
  }

  const { error } = await supabase
    .from("org_match_video_analyses")
    .upsert(
      {
        organization_id: orgId,
        match_id: matchId,
        data: videoData,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "organization_id,match_id" }
    );

  if (error) {
    console.error("[videoAnalysis] Error upserting org_match_video_analyses:", error);
    throw error;
  }
}

/**
 * Retrieves all video analysis entries for the caller's active organization in a single query.
 */
export async function getAllOrgVideoAnalyses(): Promise<
  Array<{ match_id: string; data: SessionVideoData; updated_at: string }>
> {
  try {
    const { supabase, orgId } = await resolveActiveOrgContext();
    if (!orgId) return [];

    const { data, error } = await supabase
      .from("org_match_video_analyses")
      .select("match_id, data, updated_at")
      .eq("organization_id", orgId)
      .order("updated_at", { ascending: false });

    if (error) {
      console.error("[videoAnalysis] Error fetching all org video analyses:", error);
      return [];
    }

    return (data || []) as Array<{
      match_id: string;
      data: SessionVideoData;
      updated_at: string;
    }>;
  } catch (err) {
    console.error("[videoAnalysis] Exception loading all org video analyses:", err);
    return [];
  }
}
