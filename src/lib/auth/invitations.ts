import crypto from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendPlayerInvitationEmail } from "@/lib/email/mailer";
import { findMatchingPlayer } from "@/lib/players/matching";
import { invalidateUserContext } from "@/features/analysis/cache/layer";

export const INVITE_EXPIRY_DAYS = 7;

export function isInvitationExpired(expiresAt?: string | null): boolean {
  if (!expiresAt) return false;
  const ts = new Date(expiresAt).getTime();
  return Number.isFinite(ts) && ts < Date.now();
}

export interface CreateInvitationParams {
  organizationId: string;
  orgName?: string;
  email: string;
  fullName?: string;
  role?: string;
  teamId?: string | null;
  sendEmail?: boolean;
}

export interface CreateInvitationResult {
  invitation: any;
  invitationUrl: string;
  isExisting: boolean;
  emailSent: boolean;
}

async function resolveDefaultTeamAndSeason(
  adminSupabase: SupabaseClient,
  organizationId: string,
  requestedTeamId?: string | null
): Promise<{ teamId: string | null; seasonId: string | null }> {
  if (requestedTeamId) {
    const { data: team } = await adminSupabase
      .from("teams")
      .select("id, season_id, club_id, organization_id")
      .eq("id", requestedTeamId)
      .maybeSingle();

    if (team) {
      let orgMatches = team.organization_id === organizationId;
      if (!orgMatches && team.club_id) {
        const { data: club } = await adminSupabase
          .from("clubs")
          .select("organization_id")
          .eq("id", team.club_id)
          .maybeSingle();
        orgMatches = club?.organization_id === organizationId;
      }
      if (orgMatches) {
        return { teamId: team.id, seasonId: team.season_id ?? null };
      }
    }
  }

  const { data: clubs } = await adminSupabase
    .from("clubs")
    .select("id")
    .eq("organization_id", organizationId);
  const clubIds = (clubs || []).map((c: any) => c.id).filter(Boolean);

  let teamQuery = adminSupabase
    .from("teams")
    .select("id, season_id")
    .order("created_at", { ascending: true })
    .limit(1);

  if (clubIds.length > 0) {
    teamQuery = teamQuery.or(`organization_id.eq.${organizationId},club_id.in.(${clubIds.join(",")})`);
  } else {
    teamQuery = teamQuery.eq("organization_id", organizationId);
  }

  const { data: firstTeam } = await teamQuery.maybeSingle();
  if (!firstTeam) return { teamId: null, seasonId: null };

  let seasonId = firstTeam.season_id ?? null;
  if (!seasonId) {
    let seasonQuery = adminSupabase
      .from("seasons")
      .select("id")
      .eq("is_active", true)
      .limit(1);
    if (clubIds.length > 0) {
      seasonQuery = seasonQuery.or(`organization_id.eq.${organizationId},club_id.in.(${clubIds.join(",")})`);
    } else {
      seasonQuery = seasonQuery.eq("organization_id", organizationId);
    }
    const { data: activeSeason } = await seasonQuery.maybeSingle();
    seasonId = activeSeason?.id ?? null;
  }

  return { teamId: firstTeam.id, seasonId };
}

async function ensurePlayerTeamMembership(
  adminSupabase: SupabaseClient,
  playerId: string,
  organizationId: string,
  requestedTeamId?: string | null
): Promise<void> {
  const { data: existingMembership } = await adminSupabase
    .from("player_team_memberships")
    .select("id")
    .eq("player_id", playerId)
    .limit(1)
    .maybeSingle();

  if (existingMembership) return;

  const { teamId, seasonId } = await resolveDefaultTeamAndSeason(
    adminSupabase,
    organizationId,
    requestedTeamId
  );

  if (!teamId || !seasonId) return;

  await adminSupabase.from("player_team_memberships").insert({
    player_id: playerId,
    team_id: teamId,
    season_id: seasonId,
    status: "active",
    positions: [],
    joined_date: new Date().toISOString().split("T")[0],
  });
}

function getRoleDisplayLabel(role: string): string {
  switch (role) {
    case "player":
      return "Jugador";
    case "head_coach":
      return "Primer Entrenador";
    case "coach":
      return "Cuerpo Técnico";
    case "physical_coach":
      return "Preparador Físico";
    case "medical_director":
      return "Director Médico";
    case "physio":
      return "Servicios Médicos";
    case "club_admin":
      return "Administrador del Club";
    case "sporting_director":
      return "Director Deportivo";
    case "academy_director":
      return "Director de Cantera";
    case "academy_coordinator":
      return "Coordinador de Cantera";
    default:
      return "Staff Técnico";
  }
}

/**
 * Single canonical invitation creator for ClubLab v2027_01.
 * - Creates a draft `players` row (and optional membership) ONLY when role === "player".
 * - Enforces 7-day expiration (`expires_at`).
 * - Reuses active non-expired pending invitations for the same (org, email).
 */
export async function createOrganizationInvitation(
  params: CreateInvitationParams
): Promise<CreateInvitationResult> {
  const adminSupabase = createAdminClient();
  const cleanEmail = params.email.trim().toLowerCase();
  const role = params.role || "player";
  const cleanName = (params.fullName || "").trim() || cleanEmail.split("@")[0];
  const orgName = params.orgName || "ClubLab";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://clublabapp.com";
  const nowIso = new Date().toISOString();

  // Check for existing active pending invitation
  const { data: existingInv } = await adminSupabase
    .from("player_invitations")
    .select("*")
    .eq("organization_id", params.organizationId)
    .ilike("email", cleanEmail)
    .eq("status", "pending")
    .gt("expires_at", nowIso)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existingInv) {
    const invitationUrl = `${appUrl}/invite?token=${existingInv.token}&email=${encodeURIComponent(cleanEmail)}`;
    let emailSent = false;
    if (params.sendEmail !== false) {
      emailSent = await sendPlayerInvitationEmail({
        to: cleanEmail,
        recipientName: existingInv.full_name || cleanName,
        invitationUrl,
        orgName,
        roleName: getRoleDisplayLabel(existingInv.role || role),
      });
    }
    return {
      invitation: existingInv,
      invitationUrl,
      isExisting: true,
      emailSent,
    };
  }

  // Only create/link a players row when inviting a player (never pollute roster with staff)
  let playerId: string | null = null;
  if (role === "player") {
    const { data: existingPlayer } = await adminSupabase
      .from("players")
      .select("id")
      .eq("organization_id", params.organizationId)
      .ilike("email", cleanEmail)
      .limit(1)
      .maybeSingle();

    if (existingPlayer) {
      playerId = existingPlayer.id;
    } else {
      const nameParts = cleanName.split(/\s+/);
      const firstName = nameParts[0] || cleanName;
      const lastName = nameParts.slice(1).join(" ") || "Jugador";

      const { data: newPlayer, error: playerErr } = await adminSupabase
        .from("players")
        .insert({
          organization_id: params.organizationId,
          first_name: firstName,
          last_name: lastName,
          email: cleanEmail,
        })
        .select("id")
        .single();

      if (playerErr) {
        throw new Error(`No se pudo crear la ficha del jugador: ${playerErr.message}`);
      }
      playerId = newPlayer.id;
    }

    if (playerId) {
      await ensurePlayerTeamMembership(
        adminSupabase,
        playerId,
        params.organizationId,
        params.teamId
      );
    }
  }

  const expiresAt = new Date(
    Date.now() + INVITE_EXPIRY_DAYS * 24 * 60 * 60 * 1000
  ).toISOString();

  const { data: invitation, error: invErr } = await adminSupabase
    .from("player_invitations")
    .insert({
      organization_id: params.organizationId,
      email: cleanEmail,
      full_name: cleanName,
      role,
      player_id: role === "player" ? playerId : null,
      token: crypto.randomUUID(),
      status: "pending",
      expires_at: expiresAt,
    })
    .select("*")
    .single();

  if (invErr || !invitation) {
    throw new Error(invErr?.message || "No se pudo crear la invitación.");
  }

  const invitationUrl = `${appUrl}/invite?token=${invitation.token}&email=${encodeURIComponent(cleanEmail)}`;
  let emailSent = false;
  if (params.sendEmail !== false) {
    emailSent = await sendPlayerInvitationEmail({
      to: cleanEmail,
      recipientName: cleanName,
      invitationUrl,
      orgName,
      roleName: getRoleDisplayLabel(role),
    });
  }

  return {
    invitation,
    invitationUrl,
    isExisting: false,
    emailSent,
  };
}

export interface AcceptInvitationParams {
  adminSupabase: SupabaseClient;
  invitation: any;
  userId: string;
  email: string;
  fullName?: string | null;
  ipAddress?: string;
  userAgent?: string;
  recordConsent?: boolean;
}

export interface AcceptInvitationResult {
  role: string;
  organizationId: string;
  playerId: string | null;
  redirectUrl: string;
}

/**
 * Atomically accepts a validated pending invitation for an authenticated/verified user.
 * Links user_organization_roles, players (only for player role), ensures team membership,
 * marks invitation accepted, optionally stores GDPR consent, and invalidates layout cache.
 */
export async function acceptInvitationForUser(
  params: AcceptInvitationParams
): Promise<AcceptInvitationResult> {
  const {
    adminSupabase,
    invitation,
    userId,
    ipAddress = "unknown",
    userAgent = "unknown",
    recordConsent = false,
  } = params;

  if (!invitation || invitation.status !== "pending") {
    throw new Error("Esta invitación ya ha sido utilizada o no es válida.");
  }

  if (isInvitationExpired(invitation.expires_at)) {
    throw new Error("Esta invitación ha caducado. Solicita una nueva invitación al administrador del club.");
  }

  const organizationId: string = invitation.organization_id;
  const role: string = invitation.role || "player";
  const isPlayerRole = role === "player";
  const cleanEmail = (params.email || invitation.email || "").trim().toLowerCase();
  const displayName = (params.fullName || invitation.full_name || "").trim() || cleanEmail.split("@")[0] || "Usuario";
  const nowIso = new Date().toISOString();

  // 1. Assign organization role strictly from invitation record
  const { error: roleErr } = await adminSupabase
    .from("user_organization_roles")
    .upsert(
      {
        user_id: userId,
        organization_id: organizationId,
        role,
      },
      { onConflict: "user_id,organization_id" }
    );

  if (roleErr) {
    throw new Error(`No se pudo asignar el rol en la organización: ${roleErr.message}`);
  }

  // 2. Link player record ONLY for player role
  let targetPlayerId: string | null = null;
  if (isPlayerRole) {
    const playerUpdateData = {
      user_id: userId,
      email: cleanEmail,
      notification_channel: "email",
      email_verified: true,
      email_verified_at: nowIso,
      whatsapp_verified: false,
      notification_pref_email: true,
      notification_pref_whatsapp: false,
    };

    if (invitation.player_id) {
      const { data: linked } = await adminSupabase
        .from("players")
        .update(playerUpdateData)
        .eq("id", invitation.player_id)
        .eq("organization_id", organizationId)
        .select("id")
        .maybeSingle();
      if (linked) targetPlayerId = linked.id;
    }

    if (!targetPlayerId) {
      const matchingPlayer = await findMatchingPlayer(adminSupabase, {
        email: cleanEmail,
        fullName: displayName,
        organizationId,
        userId,
      });

      if (matchingPlayer) {
        targetPlayerId = matchingPlayer.id;
        await adminSupabase
          .from("players")
          .update(playerUpdateData)
          .eq("id", targetPlayerId)
          .eq("organization_id", organizationId);
      } else {
        const nameParts = displayName.split(/\s+/);
        const { data: newPlayer } = await adminSupabase
          .from("players")
          .insert({
            organization_id: organizationId,
            first_name: nameParts[0] || displayName,
            last_name: nameParts.slice(1).join(" ") || "Jugador",
            ...playerUpdateData,
          })
          .select("id")
          .single();
        if (newPlayer) targetPlayerId = newPlayer.id;
      }
    }

    if (targetPlayerId) {
      await ensurePlayerTeamMembership(adminSupabase, targetPlayerId, organizationId);
    }
  }

  // 3. Record GDPR consent when explicitly confirmed by the user
  if (recordConsent) {
    await adminSupabase.from("user_data_consents").upsert(
      {
        user_id: userId,
        consent_type: "privacy_policy",
        version: "1.0",
        accepted: true,
        accepted_at: nowIso,
        ip_address: ipAddress,
        user_agent: userAgent,
      },
      { onConflict: "user_id,consent_type,version" }
    );
  }

  // 4. Mark invitation accepted
  await adminSupabase
    .from("player_invitations")
    .update({
      status: "accepted",
      accepted_at: nowIso,
    })
    .eq("id", invitation.id);

  // 5. Purge cached layout context so redirect immediately reflects the new role
  invalidateUserContext(userId);

  const redirectUrl = isPlayerRole
    ? "/player"
    : role === "physio" || role === "medical_director"
      ? "/injuries"
      : "/dashboard";

  return {
    role,
    organizationId,
    playerId: targetPlayerId,
    redirectUrl,
  };
}
