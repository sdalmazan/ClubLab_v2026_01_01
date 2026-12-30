import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSuperAdminUser } from "@/lib/permissions/roleOverride";

export const STAFF_ROLES = new Set([
  "super_admin",
  "club_admin",
  "sporting_director",
  "academy_director",
  "academy_coordinator",
  "head_coach",
  "coach",
  "physical_coach",
  "medical_director",
  "physio",
]);

export interface AuthenticatedPlayerRecord {
  id: string;
  organization_id: string;
  user_id: string | null;
  first_name: string | null;
  last_name: string | null;
  sporting_name: string | null;
  email: string | null;
  weight_kg: number | null;
  height_cm: number | null;
  date_of_birth: string | null;
  nationality: string | null;
  dominant_foot: string | null;
  avatar_url: string | null;
  team_id: string | null;
  season_id: string | null;
  jersey_number: number | null;
  positions: string[];
  membership_id: string | null;
}

export interface AuthenticatedPlayerContext {
  userId: string;
  email: string;
  organizationId: string;
  role: string;
  isStaff: boolean;
  isSuperAdmin: boolean;
  player: AuthenticatedPlayerRecord | null;
}

interface RawMembership {
  id: string;
  team_id: string | null;
  season_id: string | null;
  jersey_number: number | null;
  positions: string[] | null;
  status: string | null;
}

const PLAYER_SELECT_COLUMNS = `
  id,
  organization_id,
  user_id,
  first_name,
  last_name,
  sporting_name,
  email,
  weight_kg,
  height_cm,
  date_of_birth,
  nationality,
  dominant_foot,
  avatar_url,
  player_team_memberships (
    id,
    team_id,
    season_id,
    jersey_number,
    positions,
    status
  )
`;

function mapPlayerRecord(row: any): AuthenticatedPlayerRecord {
  const memberships: RawMembership[] = Array.isArray(row.player_team_memberships)
    ? row.player_team_memberships
    : row.player_team_memberships
      ? [row.player_team_memberships]
      : [];

  const activeMembership =
    memberships.find((m) => m.status === "active") || memberships[0] || null;

  return {
    id: row.id,
    organization_id: row.organization_id,
    user_id: row.user_id ?? null,
    first_name: row.first_name ?? null,
    last_name: row.last_name ?? null,
    sporting_name: row.sporting_name ?? null,
    email: row.email ?? null,
    weight_kg: row.weight_kg ?? null,
    height_cm: row.height_cm ?? null,
    date_of_birth: row.date_of_birth ?? null,
    nationality: row.nationality ?? null,
    dominant_foot: row.dominant_foot ?? null,
    avatar_url: row.avatar_url ?? null,
    team_id: activeMembership?.team_id ?? null,
    season_id: activeMembership?.season_id ?? null,
    jersey_number: activeMembership?.jersey_number ?? null,
    positions: Array.isArray(activeMembership?.positions)
      ? activeMembership.positions
      : [],
    membership_id: activeMembership?.id ?? null,
  };
}

/**
 * Resolves the authenticated user's organization role and linked player record
 * using real database columns (joining player_team_memberships for team/jersey/positions).
 * Performs a safe one-time self-link if an unlinked player row matches the user's
 * verified email inside their verified organization.
 */
export async function getAuthenticatedPlayerContext(
  supabase: SupabaseClient,
  user: User
): Promise<AuthenticatedPlayerContext> {
  const email = (user.email || "").trim().toLowerCase();

  const { data: orgRole } = await supabase
    .from("user_organization_roles")
    .select("organization_id, role")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  const organizationId = orgRole?.organization_id || "";
  const role = orgRole?.role || "player";
  const isSuperAdmin = isSuperAdminUser(role as any, email);
  const isStaff = isSuperAdmin || STAFF_ROLES.has(role);

  if (!organizationId) {
    return {
      userId: user.id,
      email,
      organizationId: "",
      role,
      isStaff: isSuperAdmin,
      isSuperAdmin,
      player: null,
    };
  }

  // 1. Primary lookup: strictly linked by user_id within verified organization
  const { data: linkedRow } = await supabase
    .from("players")
    .select(PLAYER_SELECT_COLUMNS)
    .eq("user_id", user.id)
    .eq("organization_id", organizationId)
    .limit(1)
    .maybeSingle();

  if (linkedRow) {
    return {
      userId: user.id,
      email,
      organizationId,
      role,
      isStaff,
      isSuperAdmin,
      player: mapPlayerRecord(linkedRow),
    };
  }

  // 2. Safe one-time self-link by verified email ONLY inside the user's verified org
  if (email) {
    const adminSupabase = createAdminClient();
    const { data: unlinkedRow } = await adminSupabase
      .from("players")
      .select(PLAYER_SELECT_COLUMNS)
      .is("user_id", null)
      .eq("organization_id", organizationId)
      .ilike("email", email)
      .limit(1)
      .maybeSingle();

    if (unlinkedRow) {
      await adminSupabase
        .from("players")
        .update({ user_id: user.id })
        .eq("id", unlinkedRow.id)
        .is("user_id", null);

      return {
        userId: user.id,
        email,
        organizationId,
        role,
        isStaff,
        isSuperAdmin,
        player: mapPlayerRecord({ ...unlinkedRow, user_id: user.id }),
      };
    }
  }

  return {
    userId: user.id,
    email,
    organizationId,
    role,
    isStaff,
    isSuperAdmin,
    player: null,
  };
}

/**
 * Validates that a redirect target is a strict relative app path (prevents open redirects).
 */
export function sanitizeRelativeNextUrl(
  rawNext: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!rawNext || typeof rawNext !== "string") return fallback;
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//") || trimmed.includes("\\")) return fallback;
  if (trimmed.includes("://")) return fallback;
  const firstSegmentEnd = trimmed.indexOf("/", 1);
  const firstSegment = firstSegmentEnd === -1 ? trimmed.slice(1) : trimmed.slice(1, firstSegmentEnd);
  if (firstSegment.includes("@")) return fallback;
  return trimmed;
}

/**
 * Returns YYYY-MM-DD in the club's canonical timezone (Europe/Madrid).
 */
export function getLocalDateString(timeZone = "Europe/Madrid"): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone }).format(new Date());
}
