import { NextRequest, NextResponse } from "next/server";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSuperAdminUser } from "@/lib/permissions/roleOverride";
import { STAFF_ROLES } from "@/lib/auth/playerContext";
import {
  anonymizeUserId,
  isValidUuid,
  normalizeTrackedPath,
} from "@/lib/analytics/telemetryUtils";
import { checkRateLimit, RATE_LIMIT_TELEMETRY } from "@/lib/security/rateLimit";

const MAX_DWELL_MS = 30 * 60 * 1000;

export async function POST(req: NextRequest) {
  try {
    const supabase = await createServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ success: true, bypassed: "unauthenticated" });
    }

    const rl = checkRateLimit(`track:${user.id}`, RATE_LIMIT_TELEMETRY);
    if (!rl.allowed) {
      return NextResponse.json({ success: true, throttled: true });
    }

    const body = await req.json();
    const { path, feature, type, sessionId, viewId, durationMs } = body || {};

    const userId = user.id;
    const userEmail = (user.email || "").toLowerCase().trim();

    // Exclude configured superadmin/test emails immediately
    const excludedEmails = (process.env.ADMIN_EXCLUDED_EMAILS || "")
      .split(",")
      .map((e) => e.toLowerCase().trim())
      .filter(Boolean);
    if (userEmail && excludedEmails.includes(userEmail)) {
      return NextResponse.json({ success: true, bypassed: "excluded" });
    }

    const supabaseAdmin = createAdminClient();
    const { data: orgRole } = await supabase
      .from("user_organization_roles")
      .select("organization_id, role")
      .eq("user_id", userId)
      .limit(1)
      .maybeSingle();

    const organizationId = orgRole?.organization_id || null;
    const role = String(orgRole?.role || "");

    if (isSuperAdminUser(role as any, userEmail)) {
      return NextResponse.json({ success: true, bypassed: "super_admin" });
    }

    const roleGroup = STAFF_ROLES.has(role)
      ? "staff"
      : role === "player"
      ? "player"
      : "other";

    if (type === "page_view" && typeof path === "string" && path.length > 0) {
      // Filter out system assets or API tracking
      if (
        path.startsWith("/api") ||
        path.includes("/_next") ||
        path.includes("favicon") ||
        path.includes("uploads")
      ) {
        return NextResponse.json({ success: true });
      }

      const normalizedPath = normalizeTrackedPath(path);
      const anonUserId = anonymizeUserId(userId);
      const cleanSessionId =
        typeof sessionId === "string" && sessionId.trim().length > 0
          ? sessionId.trim().slice(0, 64)
          : null;

      // Do NOT store raw user_email in telemetry for privacy minimization
      const { data: inserted } = await supabaseAdmin
        .from("platform_page_views")
        .insert({
          path: normalizedPath,
          user_id: userId,
          user_email: null,
          organization_id: organizationId,
          session_id: cleanSessionId,
          anon_user_id: anonUserId,
          role_group: roleGroup,
          duration_ms: 0,
        })
        .select("id")
        .maybeSingle();

      return NextResponse.json({
        success: true,
        id: inserted?.id || null,
      });
    }

    if (type === "page_duration" && isValidUuid(viewId)) {
      const numericDuration = Number(durationMs);
      if (!Number.isFinite(numericDuration) || numericDuration < 0) {
        return NextResponse.json({ success: true, skipped: "invalid_duration" });
      }
      const clampedDuration = Math.min(MAX_DWELL_MS, Math.round(numericDuration));

      // Scope strictly to the caller's own page view row
      await supabaseAdmin
        .from("platform_page_views")
        .update({ duration_ms: clampedDuration })
        .eq("id", viewId.trim())
        .eq("user_id", userId);

      return NextResponse.json({ success: true });
    }

    if (type === "feature_usage" && typeof feature === "string" && feature.trim().length > 0) {
      await supabaseAdmin.from("platform_feature_usage").insert({
        feature_name: feature.trim().slice(0, 100),
        user_id: userId,
        organization_id: organizationId,
      });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Telemetry track error:", error);
    return NextResponse.json({ success: true, warning: "Telemetry bypassed" });
  }
}
