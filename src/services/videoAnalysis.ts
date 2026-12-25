import { createClient } from "@/lib/supabase/server";
import { cookies } from "next/headers";
import type { SessionVideoData } from "@/lib/clublab/types";

/**
 * Retrieves the stored video analysis session data for a given match ID.
 * Strictly isolated by the authenticated user's organization (no global cross-tenant memory cache).
 */
export async function getVideoAnalysis(matchId: string): Promise<SessionVideoData> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (user) {
      const cookieStore = await cookies();
      const activeOrgId = cookieStore.get("cl_active_org_id")?.value;

      const { data: userRole } = await supabase
        .from("user_organization_roles")
        .select("organization_id")
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle();

      // Never trust an arbitrary org cookie — scope to caller's membership
      const orgId = activeOrgId && activeOrgId === userRole?.organization_id
        ? activeOrgId
        : userRole?.organization_id;

      if (orgId) {
        const { data: org, error: orgErr } = await supabase
          .from("organizations")
          .select("settings")
          .eq("id", orgId)
          .single();

        if (!orgErr && org?.settings?.video_analysis?.[matchId]) {
          return org.settings.video_analysis[matchId];
        }
      }
    }
  } catch (err) {
    console.warn("[videoAnalysis] Could not fetch video analysis from Supabase organizations:", err);
  }

  return { general_notes: "", videos: [], montages: [], cut_bank: [] };
}

/**
 * Saves video analysis session data (half timestamps, clips, montages, annotations) for a match ID.
 * Persists directly into Supabase Database under the authenticated user's organization settings JSONB.
 */
export async function saveVideoAnalysis(matchId: string, videoData: SessionVideoData): Promise<void> {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authErr } = await supabase.auth.getUser();

    if (!authErr && user) {
      const cookieStore = await cookies();
      const activeOrgId = cookieStore.get("cl_active_org_id")?.value;

      const { data: userRole } = await supabase
        .from("user_organization_roles")
        .select("organization_id")
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle();

      const orgId = activeOrgId && activeOrgId === userRole?.organization_id
        ? activeOrgId
        : userRole?.organization_id;

      if (orgId) {
        const { data: org } = await supabase
          .from("organizations")
          .select("settings")
          .eq("id", orgId)
          .single();

        const currentSettings = org?.settings || {};
        const updatedSettings = {
          ...currentSettings,
          video_analysis: {
            ...(currentSettings.video_analysis || {}),
            [matchId]: videoData
          }
        };

        const { error: updateErr } = await supabase
          .from("organizations")
          .update({ settings: updatedSettings })
          .eq("id", orgId);

        if (updateErr) {
          console.error("[videoAnalysis] Error updating Supabase settings:", updateErr);
        }
      }
    }
  } catch (err) {
    console.error("[videoAnalysis] Exception saving to Supabase:", err);
  }
}
