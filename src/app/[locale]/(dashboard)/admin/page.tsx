import React from "react";
import { notFound, redirect } from "next/navigation";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { listAllAuthUsers } from "@/lib/supabase/authLookup";
import { AdminPortalClient } from "@/components/layout/AdminPortalClient";
import { STAFF_ROLES } from "@/lib/auth/playerContext";
import {
  anonymizeUserId,
  getFriendlyRouteLabel,
  normalizeTrackedPath,
} from "@/lib/analytics/telemetryUtils";

export const dynamic = "force-dynamic";

interface RawViewRow {
  viewed_at: string;
  path: string;
  user_id: string | null;
  duration_ms: number | null;
  session_id: string | null;
  anon_user_id: string | null;
  role_group: string | null;
}

interface RawFeatureRow {
  used_at: string;
  feature_name: string;
  user_id: string | null;
}

function getMadridDateKey(iso: string): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date(iso));
}

function getMadridHour(iso: string): number {
  const formatted = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid",
    hour: "2-digit",
    hour12: false,
  }).format(new Date(iso));
  const h = Number(formatted);
  return Number.isFinite(h) ? h % 24 : 0;
}

function buildWindowAnalytics(
  views: RawViewRow[],
  features: RawFeatureRow[],
  windowDays: number,
  roleGroupByUserId: Map<string, "staff" | "player" | "other">,
  dau: number,
  wau: number,
  mau: number
) {
  const now = Date.now();
  const cutoffMs = now - windowDays * 24 * 60 * 60 * 1000;

  const wViews = views.filter((v) => new Date(v.viewed_at).getTime() >= cutoffMs);
  const wFeatures = features.filter((f) => new Date(f.used_at).getTime() >= cutoffMs);

  const uniqueAnonUsers = new Set<string>();
  const pageStats = new Map<
    string,
    { path: string; label: string; views: number; users: Set<string>; dwellSum: number; dwellCount: number }
  >();
  const dailyStatsMap = new Map<
    string,
    { date: string; views: number; users: Set<string>; dwellSum: number; dwellCount: number }
  >();
  const hourlyCounts = Array.from({ length: 24 }, (_, hour) => ({ hour, views: 0 }));
  const sessionMap = new Map<
    string,
    { views: number; dwellSum: number; firstTs: number; lastTs: number; anonId: string }
  >();
  const userStatsMap = new Map<
    string,
    {
      anonId: string;
      roleGroup: "staff" | "player" | "other";
      sessions: Set<string>;
      views: number;
      dwellSum: number;
      dwellCount: number;
      pageCounts: Map<string, number>;
      lastSeenIso: string;
    }
  >();
  const roleStats = {
    staff: { users: new Set<string>(), views: 0, dwellSum: 0, dwellCount: 0 },
    player: { users: new Set<string>(), views: 0, dwellSum: 0, dwellCount: 0 },
    other: { users: new Set<string>(), views: 0, dwellSum: 0, dwellCount: 0 },
  };

  let totalDwellSum = 0;
  let totalDwellCount = 0;

  for (const v of wViews) {
    const anonId = v.anon_user_id || (v.user_id ? anonymizeUserId(v.user_id) : "USR-ANON0000");
    uniqueAnonUsers.add(anonId);

    const normalizedPath = normalizeTrackedPath(v.path || "/");
    const label = getFriendlyRouteLabel(normalizedPath);
    const ts = new Date(v.viewed_at).getTime();
    const dateKey = getMadridDateKey(v.viewed_at);
    const hour = getMadridHour(v.viewed_at);
    const dwell =
      v.duration_ms && v.duration_ms >= 1000 && v.duration_ms <= 30 * 60 * 1000
        ? Number(v.duration_ms)
        : 0;

    if (dwell > 0) {
      totalDwellSum += dwell;
      totalDwellCount += 1;
    }

    const sessionKey = v.session_id || `${anonId}:${dateKey}`;
    const roleGroup: "staff" | "player" | "other" =
      v.role_group === "staff" || v.role_group === "player" || v.role_group === "other"
        ? v.role_group
        : (v.user_id && roleGroupByUserId.get(v.user_id)) || "other";

    // Page aggregation
    let ps = pageStats.get(normalizedPath);
    if (!ps) {
      ps = { path: normalizedPath, label, views: 0, users: new Set(), dwellSum: 0, dwellCount: 0 };
      pageStats.set(normalizedPath, ps);
    }
    ps.views += 1;
    ps.users.add(anonId);
    if (dwell > 0) {
      ps.dwellSum += dwell;
      ps.dwellCount += 1;
    }

    // Daily series
    let ds = dailyStatsMap.get(dateKey);
    if (!ds) {
      ds = { date: dateKey, views: 0, users: new Set(), dwellSum: 0, dwellCount: 0 };
      dailyStatsMap.set(dateKey, ds);
    }
    ds.views += 1;
    ds.users.add(anonId);
    if (dwell > 0) {
      ds.dwellSum += dwell;
      ds.dwellCount += 1;
    }

    // Hourly distribution
    hourlyCounts[hour].views += 1;

    // Session aggregation
    let ss = sessionMap.get(sessionKey);
    if (!ss) {
      ss = { views: 0, dwellSum: 0, firstTs: ts, lastTs: ts, anonId };
      sessionMap.set(sessionKey, ss);
    }
    ss.views += 1;
    ss.dwellSum += dwell;
    if (ts < ss.firstTs) ss.firstTs = ts;
    if (ts > ss.lastTs) ss.lastTs = ts;

    // Role breakdown
    const rb = roleStats[roleGroup];
    rb.users.add(anonId);
    rb.views += 1;
    if (dwell > 0) {
      rb.dwellSum += dwell;
      rb.dwellCount += 1;
    }

    // Anonymized user rollup
    let us = userStatsMap.get(anonId);
    if (!us) {
      us = {
        anonId,
        roleGroup,
        sessions: new Set(),
        views: 0,
        dwellSum: 0,
        dwellCount: 0,
        pageCounts: new Map(),
        lastSeenIso: v.viewed_at,
      };
      userStatsMap.set(anonId, us);
    }
    us.sessions.add(sessionKey);
    us.views += 1;
    if (dwell > 0) {
      us.dwellSum += dwell;
      us.dwellCount += 1;
    }
    us.pageCounts.set(label, (us.pageCounts.get(label) || 0) + 1);
    if (new Date(v.viewed_at).getTime() > new Date(us.lastSeenIso).getTime()) {
      us.lastSeenIso = v.viewed_at;
    }
  }

  // Ensure continuous daily date buckets across windowDays
  const dailySeries: Array<{ date: string; views: number; uniqueUsers: number; avgDwellMs: number }> = [];
  for (let i = windowDays - 1; i >= 0; i--) {
    const dIso = new Date(now - i * 24 * 60 * 60 * 1000).toISOString();
    const dateKey = getMadridDateKey(dIso);
    const ds = dailyStatsMap.get(dateKey);
    dailySeries.push({
      date: dateKey,
      views: ds?.views || 0,
      uniqueUsers: ds?.users.size || 0,
      avgDwellMs: ds && ds.dwellCount > 0 ? Math.round(ds.dwellSum / ds.dwellCount) : 0,
    });
  }

  const totalSessions = sessionMap.size;
  const bounceSessions = Array.from(sessionMap.values()).filter((s) => s.views <= 1).length;
  const sessionDurations = Array.from(sessionMap.values())
    .map((s) => {
      if (s.dwellSum > 0) return s.dwellSum;
      const span = s.lastTs - s.firstTs;
      return span > 0 && span <= 2 * 60 * 60 * 1000 ? span : 0;
    })
    .filter((d) => d > 0);

  const avgSessionDurationMs =
    sessionDurations.length > 0
      ? Math.round(sessionDurations.reduce((a, b) => a + b, 0) / sessionDurations.length)
      : 0;

  const totalViews = wViews.length;
  const topPages = Array.from(pageStats.values())
    .map((p) => ({
      path: p.path,
      label: p.label,
      views: p.views,
      sharePct: totalViews > 0 ? Math.round((p.views / totalViews) * 100) : 0,
      uniqueUsers: p.users.size,
      avgDwellMs: p.dwellCount > 0 ? Math.round(p.dwellSum / p.dwellCount) : 0,
      totalDwellMs: p.dwellSum,
    }))
    .sort((a, b) => b.views - a.views)
    .slice(0, 15);

  const featMap = new Map<string, { feature_name: string; count: number; users: Set<string> }>();
  for (const f of wFeatures) {
    const fname = f.feature_name || "unknown";
    const anonId = f.user_id ? anonymizeUserId(f.user_id) : "USR-ANON0000";
    let entry = featMap.get(fname);
    if (!entry) {
      entry = { feature_name: fname, count: 0, users: new Set() };
      featMap.set(fname, entry);
    }
    entry.count += 1;
    entry.users.add(anonId);
  }
  const topFeatures = Array.from(featMap.values())
    .map((f) => ({
      feature_name: f.feature_name,
      count: f.count,
      uniqueUsers: f.users.size,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  const anonymousUsers = Array.from(userStatsMap.values())
    .map((u) => {
      let topPageLabel = "—";
      let topPageCount = 0;
      for (const [label, cnt] of u.pageCounts.entries()) {
        if (cnt > topPageCount) {
          topPageCount = cnt;
          topPageLabel = label;
        }
      }
      return {
        anonId: u.anonId,
        roleGroup: u.roleGroup,
        sessions: u.sessions.size,
        pageViews: u.views,
        avgDwellMs: u.dwellCount > 0 ? Math.round(u.dwellSum / u.dwellCount) : 0,
        totalDwellMs: u.dwellSum,
        topPageLabel,
        lastSeenDate: getMadridDateKey(u.lastSeenIso),
      };
    })
    .sort((a, b) => b.pageViews - a.pageViews || b.totalDwellMs - a.totalDwellMs)
    .slice(0, 25);

  return {
    summary: {
      dau,
      wau,
      mau,
      stickinessPct: mau > 0 ? Math.round((dau / mau) * 100) : 0,
      totalViews,
      uniqueUsers: uniqueAnonUsers.size,
      totalSessions,
      pagesPerSession: totalSessions > 0 ? Number((totalViews / totalSessions).toFixed(1)) : 0,
      avgDwellMs: totalDwellCount > 0 ? Math.round(totalDwellSum / totalDwellCount) : 0,
      avgSessionDurationMs,
      bounceRatePct: totalSessions > 0 ? Math.round((bounceSessions / totalSessions) * 100) : 0,
      viewsWithDuration: totalDwellCount,
    },
    topPages,
    dailySeries,
    hourlyDistribution: hourlyCounts,
    roleBreakdown: {
      staff: {
        users: roleStats.staff.users.size,
        views: roleStats.staff.views,
        avgDwellMs:
          roleStats.staff.dwellCount > 0
            ? Math.round(roleStats.staff.dwellSum / roleStats.staff.dwellCount)
            : 0,
      },
      player: {
        users: roleStats.player.users.size,
        views: roleStats.player.views,
        avgDwellMs:
          roleStats.player.dwellCount > 0
            ? Math.round(roleStats.player.dwellSum / roleStats.player.dwellCount)
            : 0,
      },
      other: {
        users: roleStats.other.users.size,
        views: roleStats.other.views,
        avgDwellMs:
          roleStats.other.dwellCount > 0
            ? Math.round(roleStats.other.dwellSum / roleStats.other.dwellCount)
            : 0,
      },
    },
    topFeatures,
    anonymousUsers,
  };
}

export default async function AdminPortalPage() {
  const supabaseAdmin = createAdminClient();
  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // Strictly restrict global Admin Portal to verified super_admin roles in DB
  const { data: orgRoles } = await supabaseAdmin
    .from("user_organization_roles")
    .select("role")
    .eq("user_id", user.id);

  const isSuperAdmin = Boolean(orgRoles?.some((r: any) => r.role === "super_admin"));

  if (!isSuperAdmin) {
    notFound();
  }

  // Load registered organizations, players, users, roles, pending requests, and global position overrides in parallel
  const [
    { data: organizations },
    { data: rawPlayers },
    authUsers,
    { data: roles },
    { data: pendingInvitations },
    { data: globalPositionOverrides },
  ] = await Promise.all([
    supabaseAdmin
      .from("organizations")
      .select("id, name, slug, type, created_at, settings")
      .order("created_at", { ascending: false }),
    supabaseAdmin
      .from("players")
      .select("id, organization_id, team_id, user_id, first_name, last_name, sporting_name, email, physical_status, availability_status, adjective, is_invisible, created_at")
      .order("created_at", { ascending: false }),
    listAllAuthUsers(supabaseAdmin),
    supabaseAdmin.from("user_organization_roles").select("id, user_id, organization_id, role, is_admin, created_at"),
    supabaseAdmin
      .from("player_invitations")
      .select("*")
      .eq("status", "pending_approval")
      .order("created_at", { ascending: false }),
    supabaseAdmin
      .from("global_player_position_overrides")
      .select("player_key, player_name, team_name, position, updated_at")
      .order("updated_at", { ascending: false })
      .limit(500),
  ]);

  const filteredPlayers = (rawPlayers ?? []).filter(
    (p: any) => p.adjective !== "invisible" && p.is_invisible !== true
  );

  const roleGroupByUserId = new Map<string, "staff" | "player" | "other">();
  const superAdminUserIds = new Set<string>();
  for (const r of roles || []) {
    if (r.role === "super_admin") superAdminUserIds.add(r.user_id);
    if (STAFF_ROLES.has(r.role)) {
      roleGroupByUserId.set(r.user_id, "staff");
    } else if (r.role === "player" && !roleGroupByUserId.has(r.user_id)) {
      roleGroupByUserId.set(r.user_id, "player");
    } else if (!roleGroupByUserId.has(r.user_id)) {
      roleGroupByUserId.set(r.user_id, "other");
    }
  }

  const mappedUsers = authUsers.map((au: any) => {
    const roleRecord = roles?.find((r: any) => r.user_id === au.id);
    const orgId = roleRecord?.organization_id || au.user_metadata?.organization_id || null;
    const roleVal = roleRecord?.role || au.user_metadata?.role || "Ninguno";
    const org = organizations?.find((o: any) => o.id === orgId);
    const isAdmin = roleVal === "super_admin" || roleVal === "club_admin" || (roleRecord as any)?.is_admin === true || au.user_metadata?.is_admin === true;
    return {
      id: au.id,
      email: au.email,
      role: roleVal,
      is_admin: Boolean(isAdmin),
      organization_id: orgId,
      organization_name: org?.name || "Ninguna",
      created_at: au.created_at,
    };
  });

  const mappedPlayers = filteredPlayers?.map((p: any) => {
    const org = organizations?.find((o: any) => o.id === p.organization_id);
    return {
      ...p,
      organization_name: org?.name || "ClubLab",
    };
  }) || [];

  // Exclude test / superadmin accounts from telemetry metrics via env var + DB role
  const excludedEmails = (process.env.ADMIN_EXCLUDED_EMAILS || "")
    .split(",")
    .map((e) => e.toLowerCase().trim())
    .filter(Boolean);
  const excludedUserIds = new Set<string>(superAdminUserIds);
  for (const au of authUsers) {
    if (au.email && excludedEmails.includes(au.email.toLowerCase().trim())) {
      excludedUserIds.add(au.id);
    }
  }

  let onlineSnapshots: any[] = [];
  let dailyStats: any[] = [];
  let currentOnlineCount = 0;
  let tablesExist = true;
  let analytics: {
    "7d": ReturnType<typeof buildWindowAnalytics>;
    "30d": ReturnType<typeof buildWindowAnalytics>;
  } = {
    "7d": buildWindowAnalytics([], [], 7, roleGroupByUserId, 0, 0, 0),
    "30d": buildWindowAnalytics([], [], 30, roleGroupByUserId, 0, 0, 0),
  };

  try {
    const now = Date.now();
    const fiveMinsAgo = new Date(now - 5 * 60 * 1000).toISOString();
    const thirtyDaysAgo = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();

    // Paginate last 30 days of page views (capped at 15,000 rows to protect DB/RAM)
    const rawViews: RawViewRow[] = [];
    const pageSize = 1000;
    for (let from = 0; from < 15000; from += pageSize) {
      const { data: page, error } = await supabaseAdmin
        .from("platform_page_views")
        .select("viewed_at, path, user_id, duration_ms, session_id, anon_user_id, role_group")
        .gte("viewed_at", thirtyDaysAgo)
        .order("viewed_at", { ascending: false })
        .range(from, from + pageSize - 1);
      if (error) {
        tablesExist = false;
        break;
      }
      if (!page || page.length === 0) break;
      rawViews.push(...(page as RawViewRow[]));
      if (page.length < pageSize) break;
    }

    const rawFeatures: RawFeatureRow[] = [];
    for (let from = 0; from < 5000; from += pageSize) {
      const { data: fPage, error: fErr } = await supabaseAdmin
        .from("platform_feature_usage")
        .select("used_at, feature_name, user_id")
        .gte("used_at", thirtyDaysAgo)
        .order("used_at", { ascending: false })
        .range(from, from + pageSize - 1);
      if (fErr || !fPage || fPage.length === 0) break;
      rawFeatures.push(...(fPage as RawFeatureRow[]));
      if (fPage.length < pageSize) break;
    }

    const realViews = rawViews.filter((v) => !v.user_id || !excludedUserIds.has(v.user_id));
    const realFeatures = rawFeatures.filter((f) => !f.user_id || !excludedUserIds.has(f.user_id));

    // Online count (last 5 minutes)
    const fiveMinMs = new Date(fiveMinsAgo).getTime();
    const onlineSet = new Set(
      realViews
        .filter((v) => new Date(v.viewed_at).getTime() >= fiveMinMs && v.user_id)
        .map((v) => v.user_id as string)
    );
    currentOnlineCount = onlineSet.size;

    // DAU / WAU / MAU (anonymized unique users)
    const oneDayMs = now - 24 * 60 * 60 * 1000;
    const sevenDaysMs = now - 7 * 24 * 60 * 60 * 1000;
    const getAnon = (v: RawViewRow) => v.anon_user_id || (v.user_id ? anonymizeUserId(v.user_id) : "USR-ANON0000");

    const dau = new Set(realViews.filter((v) => new Date(v.viewed_at).getTime() >= oneDayMs).map(getAnon)).size;
    const wau = new Set(realViews.filter((v) => new Date(v.viewed_at).getTime() >= sevenDaysMs).map(getAnon)).size;
    const mau = new Set(realViews.map(getAnon)).size;

    analytics = {
      "7d": buildWindowAnalytics(realViews, realFeatures, 7, roleGroupByUserId, dau, wau, mau),
      "30d": buildWindowAnalytics(realViews, realFeatures, 30, roleGroupByUserId, dau, wau, mau),
    };

    // Log 5-minute snapshot only when stale
    const { data: recentSnap } = await supabaseAdmin
      .from("platform_online_users")
      .select("checked_at")
      .order("checked_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const shouldLogSnap =
      !recentSnap || Date.now() - new Date(recentSnap.checked_at).getTime() > 5 * 60 * 1000;
    if (shouldLogSnap) {
      await supabaseAdmin.from("platform_online_users").insert({ online_count: currentOnlineCount });
    }

    const [{ data: snaps }, { data: dStats }] = await Promise.all([
      supabaseAdmin
        .from("platform_online_users")
        .select("*")
        .order("checked_at", { ascending: false })
        .limit(20),
      supabaseAdmin
        .from("platform_daily_usage_stats")
        .select("*")
        .order("date", { ascending: false })
        .limit(30),
    ]);

    onlineSnapshots = snaps || [];
    dailyStats = dStats || [];
  } catch (error) {
    console.warn("Analytics telemetry not yet initialized or table missing:", error);
    tablesExist = false;
  }

  const initialData = {
    organizations: organizations || [],
    users: mappedUsers,
    players: mappedPlayers,
    onlineSnapshots,
    dailyStats,
    topPages: analytics["30d"].topPages,
    topFeatures: analytics["30d"].topFeatures,
    analytics,
    currentOnlineCount,
    tablesExist,
    pendingInvitations: pendingInvitations || [],
    globalPositionOverrides: globalPositionOverrides || [],
  };

  return (
    <div className="animate-fade-in p-1">
      <AdminPortalClient initialData={initialData} />
    </div>
  );
}
