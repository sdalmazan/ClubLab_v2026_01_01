import { SidebarProvider, SidebarTrigger, SidebarInset } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { LanguageSelector } from "@/components/layout/LanguageSelector";
import { HeaderContextSelector } from "@/components/layout/HeaderContextSelector";
import { RoleViewSelector } from "@/components/layout/RoleViewSelector";
import { BottomNavBar } from "@/components/layout/BottomNavBar";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { unstable_cache } from "next/cache";
import type { AuthUser, UserRole } from "@/types";
import { findClosestValidatedColor } from "@/lib/colors";
import { PageTracker } from "@/components/layout/PageTracker";
import { OnboardingTour, TourTriggerButton } from "@/components/layout/OnboardingTour";
import { CACHE_TAGS } from "@/features/analysis/cache/layer";
import { isSuperAdminUser, ROLE_MODE_OPTIONS } from "@/lib/permissions/roleOverride";
import { resolveMedicalCapabilities } from "@/lib/permissions/medicalCapabilities";

/**
 * Module-scope cached layout context loader — avoids recreating unstable_cache on every render.
 * Only called once a verified org role exists; includes organization_id in the cache key.
 */
const getLayoutContext = unstable_cache(
  async (userId: string, organizationId: string) => {
    const sb = createAdminClient();

    const [{ data: orgRole }, { data: clubs }] = await Promise.all([
      sb
        .from("user_organization_roles")
        .select(`
          role,
          team_id,
          organization_id,
          organizations (
            name,
            slug,
            type,
            settings,
            subscriptions (
              plans ( slug )
            )
          )
        `)
        .eq("user_id", userId)
        .eq("organization_id", organizationId)
        .limit(1)
        .maybeSingle(),
      sb
        .from("clubs")
        .select("id")
        .eq("organization_id", organizationId),
    ]);

    if (!orgRole) {
      return { orgRole: null, teams: [], seasons: [] };
    }

    const clubIds = clubs?.map((c: any) => c.id) || [];

    let teamsQuery = sb
      .from("teams")
      .select("id, name, category, season_id")
      .order("created_at", { ascending: true });

    if (clubIds.length > 0) {
      teamsQuery = teamsQuery.or(`organization_id.eq.${organizationId},club_id.in.(${clubIds.join(",")})`);
    } else {
      teamsQuery = teamsQuery.eq("organization_id", organizationId);
    }

    let seasonsQuery = sb
      .from("seasons")
      .select("id, name, is_active")
      .order("name", { ascending: false });

    if (clubIds.length > 0) {
      seasonsQuery = seasonsQuery.or(`organization_id.eq.${organizationId},club_id.in.(${clubIds.join(",")})`);
    } else {
      seasonsQuery = seasonsQuery.eq("organization_id", organizationId);
    }

    const [{ data: teamsData }, { data: seasonsData }] = await Promise.all([
      teamsQuery,
      seasonsQuery,
    ]);

    const rawTeams = teamsData ?? [];
    const seenTeamNames = new Set<string>();
    const teams = rawTeams
      .map((t: any) => ({
        ...t,
        name: t.name === "Senior A" ? "Primera Plantilla" : t.name,
      }))
      .filter((t: any) => {
        const cleanName = (t.name || "").trim().toLowerCase();
        if (seenTeamNames.has(cleanName)) return false;
        seenTeamNames.add(cleanName);
        return true;
      });

    const seasons = seasonsData ?? [];
    return { orgRole, teams, seasons };
  },
  ["dashboard-layout-context-v2"],
  {
    revalidate: 60,
  }
);

/**
 * Dashboard layout.
 * - Verifies Supabase auth session
 * - Loads user's organization and role
 * - Injects club branding as semantic CSS variables (no Tailwind class overrides)
 * - Renders sidebar (desktop) + bottom nav bar (mobile) + main content area
 */
export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();

  // Get authenticated user
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) {
    redirect("/login");
  }

  // 1. Verify current org role directly (NEVER cache null orgRole and NEVER trust client-writable user_metadata)
  const adminSupabase = createAdminClient();
  const { data: initialOrgRole } = await adminSupabase
    .from("user_organization_roles")
    .select("organization_id, role, team_id")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!initialOrgRole?.organization_id) {
    redirect("/onboarding");
  }

  const { orgRole, teams: teamList, seasons: seasonList } = await getLayoutContext(
    user.id,
    initialOrgRole.organization_id
  );

  if (!orgRole) {
    redirect("/onboarding");
  }

  // organizations.settings is now lightweight (~5 KB) after extracting scouting.matches,
  // so it is safely cached inside getLayoutContext with zero extra Postgres round-trip.
  const org = (orgRole as any).organizations;
  const orgSettings = org?.settings as any;
  const orgType = org?.type ?? "club";
  const plan = org?.subscriptions?.[0]?.plans?.slug ?? "free";

  // Custom branding variables
  const clubName = orgSettings?.club_name ?? org?.name ?? "ClubLab";
  const clubLogoUrl = orgSettings?.club_logo_url ?? "";
  const rawPrimary = orgSettings?.club_primary_color ?? "";
  const rawSecondary = orgSettings?.club_secondary_color ?? "";
  const clubPrimaryColor = rawPrimary ? findClosestValidatedColor(rawPrimary) : "";
  const clubSecondaryColor = rawSecondary ? findClosestValidatedColor(rawSecondary) : "";

  /**
   * WCAG 2.1 relative luminance helper.
   */
  const getLuminance = (hex: string): number => {
    const h = hex.replace("#", "");
    if (h.length !== 6) return 0.5;
    const toLinear = (c: number) => {
      const s = c / 255;
      return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    const r = toLinear(parseInt(h.substring(0, 2), 16));
    const g = toLinear(parseInt(h.substring(2, 4), 16));
    const b = toLinear(parseInt(h.substring(4, 6), 16));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };

  /**
   * A color is "extreme" when it is near-black (<0.03) or near-white (>0.85).
   * Extreme colors produce invisible/washed-out UI on the dark app background.
   */
  const isExtreme = (color: string) => {
    if (!color) return true;
    const L = getLuminance(color);
    return L < 0.03 || L > 0.85;
  };

  /**
   * Smart effective accent color.
   * 1. Use club primary if it is not extreme.
   * 2. Else try secondary color.
   * 3. Else fall back to ClubLab emerald green.
   * This ensures UI elements are always visible regardless of the club's color choice.
   */
  const CLUBLAB_FALLBACK = "#22a06b";
  let effectivePrimary = clubPrimaryColor || CLUBLAB_FALLBACK;
  if (isExtreme(effectivePrimary)) {
    if (clubSecondaryColor && !isExtreme(clubSecondaryColor)) {
      effectivePrimary = clubSecondaryColor;
    } else {
      effectivePrimary = CLUBLAB_FALLBACK;
    }
  }

  const effectiveLuminance = getLuminance(effectivePrimary);
  const effectiveForeground = effectiveLuminance > 0.179 ? "#0f172a" : "#ffffff";
  const effectiveIsDark = effectiveLuminance < 0.05;

  /**
   * Branding CSS: only semantic variables are set — no Tailwind utility class overrides.
   * --primary is always the effective (non-extreme) accent so UI is always visible.
   * --primary-raw preserves the original club choice for reference.
   */
  const brandingCss = `
    :root {
      --primary: ${effectivePrimary};
      --primary-foreground: ${effectiveForeground};
      --ring: ${effectivePrimary};
      --sidebar-primary: ${effectivePrimary};
      --sidebar-ring: ${effectivePrimary};
      --sidebar-primary-foreground: ${effectiveForeground};
      ${clubSecondaryColor && !isExtreme(clubSecondaryColor) && clubSecondaryColor !== effectivePrimary ? `--accent: ${clubSecondaryColor};` : ""}
      ${effectiveIsDark ? "--primary-border-boost: rgba(255,255,255,0.2);" : ""}
      --primary-raw: ${clubPrimaryColor || effectivePrimary};
    }
  `;


  const cookieStore = await cookies();
  let activeTeamId: string = cookieStore.get("cl_active_team_id")?.value ?? "";
  let activeSeasonId: string = cookieStore.get("cl_active_season_id")?.value ?? "";
  const roleOverrideCookie = cookieStore.get("cl_role_override")?.value as UserRole | undefined;

  const isRealSuperAdmin = isSuperAdminUser(orgRole.role, user.email);
  const activeRole: UserRole =
    isRealSuperAdmin && roleOverrideCookie && ROLE_MODE_OPTIONS.some((r) => r.value === roleOverrideCookie)
      ? roleOverrideCookie
      : orgRole.role;

  let activeTeam = teamList.find((t) => t.id === activeTeamId);
  if (!activeTeam || orgType === "club") {
    activeTeam = teamList.find((t) => t.id === orgRole.team_id) ?? teamList[0] ?? null;
    activeTeamId = activeTeam?.id ?? "";
  }

  let activeSeason = seasonList.find((s) => s.id === activeSeasonId);
  if (!activeSeason) {
    activeSeason = seasonList.find((s) => s.id === activeTeam?.season_id) ?? seasonList.find((s) => s.is_active) ?? seasonList[0] ?? null;
    activeSeasonId = activeSeason?.id ?? "";
  }

  const authUser: AuthUser = {
    id: user.id,
    email: user.email ?? "",
    organization_id: orgRole.organization_id,
    organization_slug: org?.slug ?? "",
    role: activeRole,
    team_id: activeTeamId || null,
    plan_slug: plan,
    club_name: clubName,
    club_logo_url: clubLogoUrl,
    club_primary_color: clubPrimaryColor,
    club_secondary_color: clubSecondaryColor,
    medical_capabilities: resolveMedicalCapabilities(orgSettings),
  };

  const isSimulatedRole = isRealSuperAdmin && activeRole !== orgRole.role;
  const tourCompleted = Boolean(user.user_metadata?.clublab_tour_completed_v1);

  return (
    <SidebarProvider>
      <PageTracker />
      <OnboardingTour
        userId={user.id}
        role={authUser.role}
        clubName={clubName}
        initialCompleted={tourCompleted}
        isSimulated={isSimulatedRole}
      />
      {brandingCss && (
        <style dangerouslySetInnerHTML={{ __html: brandingCss }} />
      )}
      {orgSettings?.custom_positions && (
        <script
          dangerouslySetInnerHTML={{
            __html: `window.cl_custom_positions = ${JSON.stringify(orgSettings.custom_positions).replace(/</g, "\\u003c")};`,
          }}
        />
      )}
      {orgSettings?.formation_coordinates && (
        <script
          dangerouslySetInnerHTML={{
            __html: `window.cl_formation_coordinates = ${JSON.stringify(orgSettings.formation_coordinates).replace(/</g, "\\u003c")};`,
          }}
        />
      )}
      {/* Sidebar — desktop only (md and above) */}
      <AppSidebar user={authUser} />
      <SidebarInset>
        {/* Top header */}
        <header className="flex h-14 shrink-0 items-center gap-2 sm:gap-3 border-b border-border bg-background/95 backdrop-blur-sm px-3 sm:px-4 sticky top-0 z-40">
          {/* Sidebar trigger — desktop */}
          <SidebarTrigger className="hidden md:flex text-muted-foreground hover:text-foreground transition-colors" />
          <div className="hidden md:block h-4 w-px bg-border" />

          {/* Compact club mark — mobile */}
          <div className="flex md:hidden items-center gap-2 min-w-0">
            {clubLogoUrl ? (
              <div className="h-7 w-7 rounded-md bg-card border border-border p-0.5 shrink-0 overflow-hidden">
                <img src={clubLogoUrl} alt={clubName} className="h-full w-full object-contain" />
              </div>
            ) : null}
            {authUser.role === "player" && (
              <span className="text-xs font-semibold text-white truncate max-w-[140px]">
                {clubName}
              </span>
            )}
          </div>

          {authUser.role !== "player" && (
            <HeaderContextSelector
              teams={teamList}
              seasons={seasonList}
              activeTeamId={activeTeamId}
              activeSeasonId={activeSeasonId}
              orgType={orgType}
              userRole={authUser.role}
            />
          )}

          <div className="flex-1" />
          <TourTriggerButton />
          {isRealSuperAdmin && (
            <RoleViewSelector currentRole={activeRole} actualRole={orgRole.role} />
          )}
          <LanguageSelector />
        </header>

        {/* Page content — responsive padding + safe bottom space for mobile nav */}
        <main className="flex flex-1 flex-col gap-0 p-3 sm:p-5 md:p-6 pb-24 md:pb-6 min-h-[calc(100vh-3.5rem)]">
          {children}
        </main>
      </SidebarInset>

      {/* Bottom navigation — mobile only */}
      <BottomNavBar user={authUser} />
    </SidebarProvider>
  );
}
