'use server';

import { revalidatePath } from 'next/cache';
import { invalidateUserContext } from '@/features/analysis/cache/layer';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { acceptInvitationForUser, isInvitationExpired } from '@/lib/auth/invitations';

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/**
 * Creates the initial free subscription for a new organization.
 */
export async function createInitialSubscription(
  organizationId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabaseAdmin = createAdminClient();

    const { data: freePlan, error: planErr } = await supabaseAdmin
      .from('plans')
      .select('id')
      .eq('slug', 'free')
      .single();

    if (planErr || !freePlan) {
      return { success: false, error: 'Plan gratuito no encontrado' };
    }

    const { error: subErr } = await supabaseAdmin
      .from('subscriptions')
      .insert({
        organization_id: organizationId,
        plan_id: freePlan.id,
        status: 'manual',
      });

    if (subErr) {
      return { success: false, error: subErr.message };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Error inesperado' };
  }
}

/**
 * Checks if the authenticated user is already assigned or has a valid,
 * non-expired pending invitation matching their verified email.
 */
export async function checkUserOnboardingStatusAction(): Promise<{
  alreadyAssigned: boolean;
  orgName?: string;
  role?: string;
}> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return { alreadyAssigned: false };
    }

    const adminSupabase = createAdminClient();

    const { data: orgRole } = await adminSupabase
      .from("user_organization_roles")
      .select("role, organization_id, organizations(name)")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (orgRole && orgRole.organization_id) {
      const orgName = (orgRole as any).organizations?.name || "tu club";
      return {
        alreadyAssigned: true,
        orgName,
        role: orgRole.role || "player",
      };
    }

    // Only auto-accept a pending, unexpired invitation if email is confirmed
    if (user.email && user.email_confirmed_at) {
      const nowIso = new Date().toISOString();
      const { data: inv } = await adminSupabase
        .from("player_invitations")
        .select("*, organizations(name)")
        .ilike("email", user.email.trim())
        .eq("status", "pending")
        .gt("expires_at", nowIso)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (inv && inv.organization_id && !isInvitationExpired(inv.expires_at)) {
        const orgName = (inv as any).organizations?.name || "tu club";
        const result = await acceptInvitationForUser({
          adminSupabase,
          invitation: inv,
          userId: user.id,
          email: user.email,
          fullName: user.user_metadata?.full_name || inv.full_name,
          recordConsent: false,
        });

        return {
          alreadyAssigned: true,
          orgName,
          role: result.role,
        };
      }
    }

    return { alreadyAssigned: false };
  } catch (err) {
    console.error("[checkUserOnboardingStatusAction Error]", err);
    return { alreadyAssigned: false };
  }
}

/**
 * Purges layout cache tags for an assigned user and returns their role destination.
 * Never writes authorization claims to client-writable user_metadata.
 */
export async function acceptAssignedOrgAction(): Promise<{ redirectUrl: string; error?: string }> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { redirectUrl: "/login" };

    const adminSupabase = createAdminClient();

    const { data: orgRole } = await adminSupabase
      .from("user_organization_roles")
      .select("role, organization_id")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    invalidateUserContext(user.id);
    revalidatePath("/", "layout");

    if (orgRole?.role === "player") return { redirectUrl: "/player" };
    if (orgRole?.role === "physio" || orgRole?.role === "medical_director") return { redirectUrl: "/injuries" };
    if (orgRole?.role === "physical_coach") return { redirectUrl: "/performance/dashboard" };
    return { redirectUrl: "/dashboard" };
  } catch (err: any) {
    console.error("[acceptAssignedOrgAction Error]", err);
    return { redirectUrl: "/dashboard" };
  }
}

export interface CompleteOnboardingInput {
  orgType: "club" | "academy" | "independent_coach";
  orgName: string;
  clubName: string;
  seasonName: string;
  teamName: string;
  role: string;
  playerData?: {
    dob?: string;
    nationality?: string;
    dominantFoot?: "right" | "left" | "both";
    heightCm?: string;
    weightKg?: string;
    position?: string;
  };
}

/**
 * Complete full onboarding for a new organization.
 * Invalidates layout cache and returns role-appropriate redirectUrl.
 */
export async function completeOnboardingAction(input: CompleteOnboardingInput): Promise<{
  success: boolean;
  redirectUrl?: string;
  error?: string;
}> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, error: "Usuario no autenticado." };
    }

    const adminSupabase = createAdminClient();

    const { data: existingRole } = await adminSupabase
      .from("user_organization_roles")
      .select("organization_id, role")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (existingRole) {
      invalidateUserContext(user.id);
      revalidatePath("/", "layout");
      return {
        success: true,
        redirectUrl: existingRole.role === "player" ? "/player" : "/dashboard",
      };
    }

    const fullName = user.user_metadata?.full_name || "Miembro";
    const finalOrgName = input.orgName.trim() || `${fullName} Space`;
    const slug = `${slugify(finalOrgName)}-${Date.now().toString().slice(-4)}`;

    const { data: org, error: orgErr } = await adminSupabase
      .from("organizations")
      .insert({
        name: finalOrgName,
        slug,
        type: input.orgType,
      })
      .select("id")
      .single();

    if (orgErr || !org) {
      return { success: false, error: `Error creando organización: ${orgErr?.message}` };
    }

    await createInitialSubscription(org.id);

    const finalRole = input.role === "player" ? "player" : input.role === "head_coach" ? "head_coach" : "club_admin";
    await adminSupabase.from("user_organization_roles").insert({
      user_id: user.id,
      organization_id: org.id,
      role: finalRole,
    });

    const { data: club, error: clubErr } = await adminSupabase
      .from("clubs")
      .insert({
        organization_id: org.id,
        name: input.clubName.trim() || finalOrgName,
      })
      .select("id")
      .single();

    if (clubErr || !club) {
      return { success: false, error: `Error creando club: ${clubErr?.message}` };
    }

    const { data: season, error: seasonErr } = await adminSupabase
      .from("seasons")
      .insert({
        club_id: club.id,
        name: input.seasonName || "2026/27",
        start_date: "2026-07-01",
        end_date: "2027-06-30",
        is_active: true,
      })
      .select("id")
      .single();

    if (seasonErr || !season) {
      return { success: false, error: `Error creando temporada: ${seasonErr?.message}` };
    }

    const { data: team, error: teamErr } = await adminSupabase
      .from("teams")
      .insert({
        club_id: club.id,
        season_id: season.id,
        name: input.teamName || "Primer equipo",
        category: "Senior",
      })
      .select("id")
      .single();

    if (teamErr || !team) {
      return { success: false, error: `Error creando equipo: ${teamErr?.message}` };
    }

    if (finalRole === "player") {
      const nameParts = fullName.trim().split(/\s+/);
      const firstName = nameParts[0] || "Jugador";
      const lastName = nameParts.slice(1).join(" ") || "Individual";

      const { data: playerRecord } = await adminSupabase
        .from("players")
        .insert({
          organization_id: org.id,
          user_id: user.id,
          email: user.email,
          first_name: firstName,
          last_name: lastName,
          date_of_birth: input.playerData?.dob || null,
          nationality: input.playerData?.nationality || "Española",
          dominant_foot: input.playerData?.dominantFoot || "right",
          height_cm: input.playerData?.heightCm ? parseFloat(input.playerData.heightCm) : null,
          weight_kg: input.playerData?.weightKg ? parseFloat(input.playerData.weightKg) : null,
          notification_channel: "email",
          notification_pref_email: true,
          notification_pref_whatsapp: false,
        })
        .select("id")
        .single();

      if (playerRecord) {
        await adminSupabase.from("player_team_memberships").insert({
          player_id: playerRecord.id,
          team_id: team.id,
          season_id: season.id,
          positions: [input.playerData?.position || "striker"],
          status: "active",
        });
      }
    }

    invalidateUserContext(user.id);
    revalidatePath("/", "layout");

    return {
      success: true,
      redirectUrl: finalRole === "player" ? "/player" : "/dashboard",
    };
  } catch (err: any) {
    console.error("[completeOnboardingAction Error]", err);
    return { success: false, error: err.message || "Error al completar la configuración de la entidad." };
  }
}
