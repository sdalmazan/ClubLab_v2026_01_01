import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { UserRole } from "@/types";
import { isSuperAdminUser } from "./roleOverride";

export interface UserRoleContext {
  userId: string;
  email: string;
  role: UserRole;
  organizationId: string | null;
  teamId: string | null;
  isSuperAdmin: boolean;
}

/**
 * Resolves the authenticated user's role and organization context reliably using the admin client.
 * Falls back to the `players` table to prevent players from defaulting to staff roles.
 */
export async function getServerUserRole(): Promise<UserRoleContext> {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) {
    redirect("/login");
  }

  const adminSb = createAdminClient();
  const userEmail = user.email?.trim().toLowerCase() || "";

  // 1. Fetch user_organization_roles
  let { data: orgRole } = await adminSb
    .from("user_organization_roles")
    .select("role, team_id, organization_id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  // 2. If not found, check players table
  if (!orgRole && userEmail) {
    const { data: playerRow } = await adminSb
      .from("players")
      .select("id, organization_id, team_id")
      .or(`user_id.eq.${user.id},email.ilike.${userEmail}`)
      .limit(1)
      .maybeSingle();

    if (playerRow && playerRow.organization_id) {
      orgRole = {
        role: "player",
        team_id: playerRow.team_id || null,
        organization_id: playerRow.organization_id,
      };

      await adminSb.from("user_organization_roles").upsert({
        user_id: user.id,
        organization_id: playerRow.organization_id,
        role: "player",
      }, { onConflict: "user_id,organization_id" });
    }
  }

  // 3. If still not found, check user metadata or invitations
  if (!orgRole) {
    if (user.user_metadata?.organization_id) {
      const userMetaRole = user.user_metadata.role || "player";
      orgRole = {
        role: userMetaRole,
        team_id: user.user_metadata.team_id || null,
        organization_id: user.user_metadata.organization_id,
      };
    } else if (userEmail) {
      const { data: inv } = await adminSb
        .from("player_invitations")
        .select("organization_id, role")
        .ilike("email", userEmail)
        .limit(1)
        .maybeSingle();

      if (inv && inv.organization_id) {
        orgRole = {
          role: inv.role || "player",
          team_id: null,
          organization_id: inv.organization_id,
        };
      }
    }
  }

  const rawRole: UserRole = orgRole?.role || "player";
  const isSuperAdmin = isSuperAdminUser(rawRole, user.email);

  const cookieStore = await cookies();
  const roleOverride = cookieStore.get("cl_role_override")?.value as UserRole | undefined;
  const activeRole: UserRole = (isSuperAdmin && roleOverride) ? roleOverride : rawRole;

  return {
    userId: user.id,
    email: userEmail,
    role: activeRole,
    organizationId: orgRole?.organization_id || null,
    teamId: orgRole?.team_id || null,
    isSuperAdmin,
  };
}

/**
 * Route guard: ensures the current user is NOT a player.
 * If user is a player, immediately redirects to `/player`.
 */
export async function requireStaffRole(): Promise<UserRoleContext> {
  const ctx = await getServerUserRole();
  if (ctx.role === "player") {
    redirect("/player");
  }
  return ctx;
}
