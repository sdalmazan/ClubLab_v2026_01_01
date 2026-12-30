import { NextRequest, NextResponse } from "next/server";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { findAuthUserByEmail } from "@/lib/supabase/authLookup";
import { statsAdmin } from "@/lib/supabase/stats-admin";
import {
  ALLOWED_STAT_POSITIONS,
  normalizePlayerPositionKey,
} from "@/lib/scouting/playerPositions";

export async function POST(req: NextRequest) {
  try {
    const supabaseAdmin = createAdminClient();
    const supabase = await createServerClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Verify role strictly from DB (separate global super_admin from org-scoped managers)
    const { data: orgRoles } = await supabaseAdmin
      .from("user_organization_roles")
      .select("role, organization_id")
      .eq("user_id", user.id);

    const isSuperAdmin = Boolean(orgRoles?.some((r: any) => r.role === "super_admin"));
    const managerRole = orgRoles?.find((r: any) => r.role === "club_admin" || r.role === "head_coach");
    const callerOrgId: string | null = managerRole?.organization_id || orgRoles?.[0]?.organization_id || null;

    if (!isSuperAdmin && !managerRole) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json();
    const { action } = body;

    const SUPER_ADMIN_ONLY_ACTIONS = new Set([
      "delete_org",
      "create_org",
      "toggle_user_admin_permission",
      "assign_user_organization_role",
      "update_user_role",
      "approve_registration_request",
      "reject_registration_request",
      "delete_user",
      "delete_player",
      "invite_user",
      "aggregate_stats",
      "approve_position_override",
      "reject_position_override",
      "search_stat_players",
      "set_global_player_position",
      "delete_global_player_position",
    ]);

    if (SUPER_ADMIN_ONLY_ACTIONS.has(action) && !isSuperAdmin) {
      return NextResponse.json({ error: "Forbidden: se requiere rol super_admin" }, { status: 403 });
    }

    switch (action) {
      case "send_password_reset": {
        const { email } = body;
        if (!email || email === "Sin correo") {
          return NextResponse.json({ error: "El correo electrónico es requerido." }, { status: 400 });
        }

        const cleanEmail = email.toLowerCase().trim();

        // Non-super_admin managers can only reset passwords for users belonging to their own org
        if (!isSuperAdmin) {
          if (!callerOrgId) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
          }
          const [{ data: orgPlayer }, { data: orgInv }] = await Promise.all([
            supabaseAdmin
              .from("players")
              .select("id")
              .eq("organization_id", callerOrgId)
              .ilike("email", cleanEmail)
              .limit(1)
              .maybeSingle(),
            supabaseAdmin
              .from("player_invitations")
              .select("id")
              .eq("organization_id", callerOrgId)
              .ilike("email", cleanEmail)
              .limit(1)
              .maybeSingle(),
          ]);

          if (!orgPlayer && !orgInv) {
            return NextResponse.json({ error: "Forbidden: el usuario no pertenece a tu organización" }, { status: 403 });
          }
        }

        // Generate password recovery link
        const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://clublabapp.com";
        const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
          type: "recovery",
          email: cleanEmail,
          options: {
            redirectTo: `${appUrl}/auth/update-password`,
          },
        });

        let actionUrl = linkData?.properties?.action_link || `${appUrl}/login`;

        try {
          const { sendEmailAlert } = await import("@/lib/email/mailer");
          await sendEmailAlert({
            to: cleanEmail,
            recipientName: cleanEmail.split("@")[0],
            title: "Restablecimiento de Contraseña — ClubLab",
            body: `Hola,\n\nSe ha solicitado un restablecimiento de contraseña para tu cuenta en ClubLab.\n\nHaz clic en el enlace a continuación para asignar tu nueva contraseña de acceso:`,
            actionUrl: actionUrl,
            actionText: "Restablecer mi Contraseña",
          });
        } catch (e: any) {
          console.error("Error enviando email de recuperación:", e.message);
        }

        return NextResponse.json({ success: true, message: `Instrucciones enviadas a ${cleanEmail}` });
      }

      case "remind_invitation": {
        const { invitationId, email } = body;
        let targetEmail = email;
        const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://clublabapp.com";

        const getRoleName = (role?: string) => {
          if (!role) return "Miembro del Club";
          if (role === "player") return "Jugador";
          if (role === "head_coach") return "Primer Entrenador";
          if (role === "assistant_coach") return "Segundo Entrenador";
          if (role === "physical_coach") return "Preparador Físico";
          if (role === "medical_director") return "Director Médico";
          if (role === "physio") return "Fisioterapeuta";
          if (role === "club_admin") return "Administrador del Club";
          return role;
        };

        if (invitationId && typeof invitationId === "string") {
          const cleanInvId = invitationId.replace("invitation_", "");
          let invQuery = supabaseAdmin
            .from("player_invitations")
            .select("email, token, full_name, role, organization_id, organizations(name)")
            .eq("id", cleanInvId);
          if (!isSuperAdmin && callerOrgId) {
            invQuery = invQuery.eq("organization_id", callerOrgId);
          }
          const { data: inv } = await invQuery.maybeSingle();

          if (!inv && !isSuperAdmin) {
            return NextResponse.json({ error: "Forbidden: invitación fuera de tu organización" }, { status: 403 });
          }

          if (inv) {
            targetEmail = inv.email;
            const invitationUrl = `${appUrl}/invite?token=${encodeURIComponent(inv.token)}&email=${encodeURIComponent(inv.email)}`;
            const { sendPlayerInvitationEmail } = await import("@/lib/email/mailer");
            await sendPlayerInvitationEmail({
              to: inv.email,
              recipientName: inv.full_name || inv.email.split("@")[0],
              invitationUrl,
              orgName: (inv.organizations as any)?.name || "ClubLab",
              roleName: getRoleName(inv.role),
            });

            return NextResponse.json({ success: true, message: `Recordatorio enviado a ${targetEmail}` });
          }
        }

        if (targetEmail) {
          const cleanEmail = targetEmail.toLowerCase().trim();
          let invQuery = supabaseAdmin
            .from("player_invitations")
            .select("email, token, full_name, role, organizations(name)")
            .ilike("email", cleanEmail);
          if (!isSuperAdmin && callerOrgId) {
            invQuery = invQuery.eq("organization_id", callerOrgId);
          }
          const { data: inv } = await invQuery.maybeSingle();

          if (!inv && !isSuperAdmin) {
            return NextResponse.json({ error: "Forbidden: invitación fuera de tu organización" }, { status: 403 });
          }

          if (inv) {
            const invitationUrl = `${appUrl}/invite?token=${encodeURIComponent(inv.token)}&email=${encodeURIComponent(inv.email)}`;
            const { sendPlayerInvitationEmail } = await import("@/lib/email/mailer");
            await sendPlayerInvitationEmail({
              to: inv.email,
              recipientName: inv.full_name || inv.email.split("@")[0],
              invitationUrl,
              orgName: (inv.organizations as any)?.name || "ClubLab",
              roleName: getRoleName(inv.role),
            });
          }
        }

        return NextResponse.json({ success: true, message: `Recordatorio enviado a ${targetEmail}` });
      }

      case "delete_org": {
        const { id } = body;
        const { error } = await supabaseAdmin.from("organizations").delete().eq("id", id);
        if (error) throw error;
        return NextResponse.json({ success: true });
      }
      case "toggle_user_admin_permission": {
        const { userId: targetUserId, isAdmin } = body;
        if (!targetUserId) {
          return NextResponse.json({ error: "Falta el ID del usuario" }, { status: 400 });
        }

        const nextIsAdmin = Boolean(isAdmin);

        // Case A: Invitation ID
        if (typeof targetUserId === "string" && targetUserId.startsWith("invitation_")) {
          const invId = targetUserId.replace("invitation_", "");
          const { data: inv } = await supabaseAdmin
            .from("player_invitations")
            .update({ role: nextIsAdmin ? "club_admin" : "coach" })
            .eq("id", invId)
            .select("email")
            .maybeSingle();

          if (inv?.email) {
            const authU = await findAuthUserByEmail(supabaseAdmin, inv.email);

            if (authU) {
              await supabaseAdmin.auth.admin.updateUserById(authU.id, {
                user_metadata: {
                  ...authU.user_metadata,
                  is_admin: nextIsAdmin,
                  role: nextIsAdmin ? "club_admin" : (authU.user_metadata?.role || "coach"),
                },
              });

              await supabaseAdmin
                .from("user_organization_roles")
                .update({
                  role: nextIsAdmin ? "club_admin" : "coach",
                })
                .eq("user_id", authU.id);
            }
          }

          return NextResponse.json({ success: true, isAdmin: nextIsAdmin });
        }

        // Case B: Real Auth User UUID
        try {
          const { data: userRecord } = await supabaseAdmin.auth.admin.getUserById(targetUserId);
          const currentMeta = userRecord?.user?.user_metadata || {};

          await supabaseAdmin.auth.admin.updateUserById(targetUserId, {
            user_metadata: {
              ...currentMeta,
              is_admin: nextIsAdmin,
              role: nextIsAdmin ? "club_admin" : (currentMeta.role === "club_admin" ? "coach" : currentMeta.role || "coach"),
            },
          });

          await supabaseAdmin
            .from("user_organization_roles")
            .update({
              role: nextIsAdmin ? "club_admin" : "coach",
            })
            .eq("user_id", targetUserId);
        } catch (e: any) {
          console.error("toggle_user_admin_permission error:", e.message);
        }

        return NextResponse.json({ success: true, isAdmin: nextIsAdmin });
      }
      case "assign_user_organization_role":
      case "update_user_role": {
        const targetUserId = body.userId || body.targetUserId;
        const { organizationId, role } = body;
        if (!targetUserId) {
          return NextResponse.json({ error: "Falta el ID del usuario" }, { status: 400 });
        }

        const orgIdToSave = (organizationId && organizationId !== "" && organizationId !== "null" && organizationId !== "undefined")
          ? organizationId
          : null;

        const roleToSave = role && role !== "Ninguno" ? role : "player";
        const isAdminFlag = roleToSave === "super_admin" || roleToSave === "club_admin";

        // 1. Update Auth user_metadata
        const { data: userRecord } = await supabaseAdmin.auth.admin.getUserById(targetUserId);
        const currentMeta = userRecord?.user?.user_metadata || {};

        await supabaseAdmin.auth.admin.updateUserById(targetUserId, {
          user_metadata: {
            ...currentMeta,
            role: roleToSave,
            organization_id: orgIdToSave,
            is_admin: isAdminFlag || Boolean(currentMeta.is_admin),
          },
        });

        // 2. Clear previous role entries in user_organization_roles
        await supabaseAdmin
          .from("user_organization_roles")
          .delete()
          .eq("user_id", targetUserId);

        // 3. Insert new role entry in user_organization_roles
        if (orgIdToSave) {
          const { error: insertErr } = await supabaseAdmin
            .from("user_organization_roles")
            .insert({
              user_id: targetUserId,
              organization_id: orgIdToSave,
              role: roleToSave,
              is_admin: isAdminFlag || Boolean(currentMeta.is_admin),
            });

          if (insertErr) {
            console.error("Error inserting into user_organization_roles:", insertErr);
          }
        } else {
          try {
            await supabaseAdmin
              .from("user_organization_roles")
              .insert({
                user_id: targetUserId,
                organization_id: null,
                role: roleToSave,
                is_admin: isAdminFlag || Boolean(currentMeta.is_admin),
              });
          } catch (e) {}
        }

        // 4. Update player record if targetUserId belongs to a player
        if (orgIdToSave) {
          const playerQuery = userRecord?.user?.email
            ? `user_id.eq.${targetUserId},email.eq.${userRecord.user.email}`
            : `user_id.eq.${targetUserId}`;

          await supabaseAdmin
            .from("players")
            .update({ organization_id: orgIdToSave })
            .or(playerQuery);
        }

        return NextResponse.json({ success: true, organizationId: orgIdToSave, role: roleToSave });
      }
      case "approve_registration_request": {
        const { invitationId } = body;
        const { data: inv } = await supabaseAdmin
          .from("player_invitations")
          .select("*")
          .eq("id", invitationId)
          .single();

        if (inv) {
          await supabaseAdmin
            .from("player_invitations")
            .update({ status: "accepted", accepted_at: new Date().toISOString() })
            .eq("id", invitationId);

          const userId = inv.metadata?.userId;
          if (userId) {
            await supabaseAdmin
              .from("players")
              .update({ availability_status: "available", physical_status: "green" })
              .eq("user_id", userId);
          }

          try {
            let orgName = "tu club";
            if (inv.organization_id) {
              const { data: orgRow } = await supabaseAdmin
                .from("organizations")
                .select("name")
                .eq("id", inv.organization_id)
                .maybeSingle();
              if (orgRow?.name) orgName = orgRow.name;
            }
            const { sendEmailAlert } = await import("@/lib/email/mailer");
            await sendEmailAlert({
              to: inv.email,
              recipientName: inv.metadata?.fullName || "Futbolista",
              title: "¡Tu Solicitud de Registro ha sido APROBADA!",
              body: `Hola, el Administrador del Club ha revisado y APROBADO tu solicitud de incorporación en ClubLab.\n\n` +
                `Ya tienes acceso completo al portal del futbolista de ${orgName}. Puedes iniciar sesión normalmente con tu correo y contraseña.`,
              actionUrl: "/login",
              actionText: "Iniciar Sesión en ClubLab",
            });
          } catch (e) {}
        }
        return NextResponse.json({ success: true });
      }
      case "reject_registration_request": {
        const { invitationId } = body;
        const { data: inv } = await supabaseAdmin
          .from("player_invitations")
          .select("*")
          .eq("id", invitationId)
          .single();

        if (inv) {
          await supabaseAdmin
            .from("player_invitations")
            .update({ status: "rejected" })
            .eq("id", invitationId);

          try {
            const { sendEmailAlert } = await import("@/lib/email/mailer");
            await sendEmailAlert({
              to: inv.email,
              recipientName: inv.metadata?.fullName || "Usuario",
              title: "Estado de tu Solicitud de Registro",
              body: `Hola, el Administrador del Club ha revisado tu solicitud de registro y ha determinado no autorizar la vinculación a esta plantilla.`,
            });
          } catch (e) {}
        }
        return NextResponse.json({ success: true });
      }
      case "create_org": {
        const { name, slug, adminEmail, adminName } = body;

        // Check if organization slug already exists
        const { data: existingOrg } = await supabaseAdmin
          .from("organizations")
          .select("id")
          .eq("slug", slug)
          .limit(1)
          .maybeSingle();

        if (existingOrg) {
          return NextResponse.json({ error: "El slug de la organización ya existe" }, { status: 400 });
        }

        // 1. Create Organization
        const { data: org, error: orgErr } = await supabaseAdmin
          .from("organizations")
          .insert({ name, slug, type: "club", settings: {} })
          .select("id")
          .single();

        if (orgErr) throw orgErr;

        // 2. Assign free plan subscription
        const { data: freePlan } = await supabaseAdmin
          .from("plans")
          .select("id")
          .eq("slug", "free")
          .limit(1)
          .maybeSingle();

        if (freePlan) {
          await supabaseAdmin.from("subscriptions").insert({
            organization_id: org.id,
            plan_id: freePlan.id,
            status: "manual",
          });
        }

        // 3. Create or associate Admin User
        let adminUserId: string;

        try {
          const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
            email: adminEmail,
            email_confirm: true,
            user_metadata: { name: adminName, invitedByAdmin: true },
          });

          if (createError) {
            // Check if user already exists (paginated lookup)
            const matched = await findAuthUserByEmail(supabaseAdmin, adminEmail);
            if (matched) {
              adminUserId = matched.id;
            } else {
              throw createError;
            }
          } else {
            adminUserId = newUser.user.id;
          }
        } catch (err) {
          // As a fallback, search across all Auth pages
          const matched = await findAuthUserByEmail(supabaseAdmin, adminEmail);
          if (matched) {
            adminUserId = matched.id;
          } else {
            throw err;
          }
        }

        // 4. Create role
        const { error: roleError } = await supabaseAdmin
          .from("user_organization_roles")
          .insert({
            user_id: adminUserId,
            organization_id: org.id,
            role: "club_admin",
            invited_by: user.id,
          });

        if (roleError) throw roleError;

        // 5. Create Club
        const { data: club, error: clubErr } = await supabaseAdmin
          .from("clubs")
          .insert({ organization_id: org.id, name })
          .select("id")
          .single();

        if (clubErr) throw clubErr;

        // 6. Create default active season
        const { data: season, error: seasonErr } = await supabaseAdmin
          .from("seasons")
          .insert({
            club_id: club.id,
            name: "Temporada Actual",
            start_date: "2026-07-01",
            end_date: "2027-06-30",
            is_active: true,
          })
          .select("id")
          .single();

        if (seasonErr) throw seasonErr;

        // 7. Create default team
        const { error: teamErr } = await supabaseAdmin
          .from("teams")
          .insert({
            club_id: club.id,
            season_id: season.id,
            name: "Primer Equipo",
            category: "Senior",
          });

        if (teamErr) throw teamErr;

        return NextResponse.json({ success: true });
      }
      case "delete_user": {
        const { userId, organizationId } = body;
        
        // 1. Delete user_organization_roles
        let roleQuery = supabaseAdmin.from("user_organization_roles").delete().eq("user_id", userId);
        if (organizationId) {
          roleQuery = roleQuery.eq("organization_id", organizationId);
        }
        await roleQuery;

        // 2. Delete user_profiles
        await supabaseAdmin.from("user_profiles").delete().eq("id", userId);

        // 3. Attempt auth.admin.deleteUser, swallow foreign key errors
        try {
          await supabaseAdmin.auth.admin.deleteUser(userId);
        } catch (authErr) {
          console.warn("Notice: auth.admin.deleteUser failed due to DB foreign keys, but user was removed from team roles successfully.", authErr);
        }

        return NextResponse.json({ success: true });
      }
      case "delete_player": {
        const { playerId } = body;
        const { error } = await supabaseAdmin.from("players").delete().eq("id", playerId);
        if (error) throw error;
        return NextResponse.json({ success: true });
      }
      case "invite_user": {
        const { email, role, organizationId } = body;
        
        // Create user directly in supabase auth and send an invitation
        const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
          email,
          email_confirm: true,
          user_metadata: { invitedByAdmin: true },
        });

        if (createError) throw createError;

        if (newUser && newUser.user) {
          const { error: roleError } = await supabaseAdmin
            .from("user_organization_roles")
            .insert({
              user_id: newUser.user.id,
              organization_id: organizationId,
              role,
              invited_by: user.id,
            });
          if (roleError) throw roleError;
        }

        return NextResponse.json({ success: true });
      }
      case "aggregate_stats": {
        await runDailyAggregation();
        return NextResponse.json({ success: true });
      }
      case "approve_position_override": {
        const { organizationId, playerName } = body;
        const { data: org, error: orgErr } = await supabaseAdmin
          .from("organizations")
          .select("settings")
          .eq("id", organizationId)
          .single();
        if (orgErr) throw orgErr;

        const settings = org?.settings || {};
        if (!settings.scouting) settings.scouting = {};
        if (!settings.scouting.player_positions) settings.scouting.player_positions = {};

        const key = normalizePlayerPositionKey(playerName);
        const existing = settings.scouting.player_positions[key] || {};
        const approvedPosition = existing.suggestedPosition || existing.position || "";

        settings.scouting.player_positions[key] = {
          ...existing,
          position: approvedPosition,
          status: "approved",
          playerName: existing.playerName || playerName,
        };
        delete settings.scouting.player_positions[key].suggestedPosition;
        delete settings.scouting.player_positions[key].proposedByUserId;

        const { error: updateErr } = await supabaseAdmin
          .from("organizations")
          .update({ settings })
          .eq("id", organizationId);
        if (updateErr) throw updateErr;

        // Also promote super_admin approval to global_player_position_overrides
        if (approvedPosition && ALLOWED_STAT_POSITIONS.has(approvedPosition)) {
          await supabaseAdmin
            .from("global_player_position_overrides")
            .upsert(
              {
                player_key: key,
                player_name: existing.playerName || String(playerName || "").trim(),
                position: approvedPosition,
                updated_by: user.id,
                updated_at: new Date().toISOString(),
              },
              { onConflict: "player_key" }
            );
        }

        return NextResponse.json({ success: true });
      }
      case "search_stat_players": {
        const rawQuery = String(body.query || "").trim();
        if (rawQuery.length < 2) {
          return NextResponse.json({ success: true, players: [] });
        }
        const safe = rawQuery.replace(/[%,()]/g, "").trim();
        const { data: rows, error: searchErr } = await statsAdmin
          .from("v_player_season_stats")
          .select("player_name, team_name, competition, season, position, minutes")
          .ilike("player_name", `%${safe}%`)
          .order("season", { ascending: false })
          .order("minutes", { ascending: false })
          .limit(60);
        if (searchErr) throw searchErr;

        const dedup = new Map<string, any>();
        for (const r of rows || []) {
          const k = normalizePlayerPositionKey(r.player_name);
          if (!dedup.has(k)) {
            dedup.set(k, {
              player_key: k,
              player_name: r.player_name,
              team_name: r.team_name || "",
              competition: r.competition || "",
              season: r.season || "",
              db_position: r.position || "midfielder",
              minutes: Number(r.minutes || 0),
            });
          }
        }
        return NextResponse.json({
          success: true,
          players: Array.from(dedup.values()).slice(0, 20),
        });
      }
      case "set_global_player_position": {
        const playerName = String(body.playerName || "").trim();
        const position = String(body.position || "").trim();
        const teamName = body.teamName ? String(body.teamName).trim() : null;

        if (!playerName || !ALLOWED_STAT_POSITIONS.has(position)) {
          return NextResponse.json({ error: "Jugador o posición no válidos." }, { status: 400 });
        }

        const key = normalizePlayerPositionKey(playerName);
        const { data: saved, error: saveErr } = await supabaseAdmin
          .from("global_player_position_overrides")
          .upsert(
            {
              player_key: key,
              player_name: playerName,
              team_name: teamName,
              position,
              updated_by: user.id,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "player_key" }
          )
          .select("player_key, player_name, team_name, position, updated_at")
          .single();
        if (saveErr) throw saveErr;

        return NextResponse.json({ success: true, override: saved });
      }
      case "delete_global_player_position": {
        const playerKey = normalizePlayerPositionKey(body.playerKey || body.playerName || "");
        if (!playerKey) {
          return NextResponse.json({ error: "Identificador de jugador requerido." }, { status: 400 });
        }
        const { error: delErr } = await supabaseAdmin
          .from("global_player_position_overrides")
          .delete()
          .eq("player_key", playerKey);
        if (delErr) throw delErr;

        return NextResponse.json({ success: true });
      }
      case "reject_position_override": {
        const { organizationId, playerName } = body;
        const { data: org, error: orgErr } = await supabaseAdmin
          .from("organizations")
          .select("settings")
          .eq("id", organizationId)
          .single();
        if (orgErr) throw orgErr;

        const settings = org?.settings || {};
        if (!settings.scouting) settings.scouting = {};
        if (!settings.scouting.player_positions) settings.scouting.player_positions = {};

        const key = playerName.toUpperCase().trim().toLowerCase();
        const existing = settings.scouting.player_positions[key] || {};

        if (existing.position) {
          settings.scouting.player_positions[key] = {
            position: existing.position,
            status: "approved",
            playerName: existing.playerName || playerName
          };
        } else {
          delete settings.scouting.player_positions[key];
        }

        const { error: updateErr } = await supabaseAdmin
          .from("organizations")
          .update({ settings })
          .eq("id", organizationId);
        if (updateErr) throw updateErr;

        return NextResponse.json({ success: true });
      }
      default:
        return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }
  } catch (error: any) {
    console.error("Admin management error:", error);
    return NextResponse.json({ error: error.message || "Operation failed" }, { status: 500 });
  }
}

// Daily Aggregator Helper logic
async function runDailyAggregation() {
  const supabaseAdmin = createAdminClient();
  // Get list of already aggregated dates so we only query new rows
  const { data: aggregated } = await supabaseAdmin
    .from("platform_daily_usage_stats")
    .select("date")
    .order("date", { ascending: false });

  const aggregatedDates = new Set(aggregated?.map((d) => d.date) || []);
  const latestAggregated = aggregated?.[0]?.date;

  // Paginate past PostgREST's 1,000-row cap
  const pageViews: any[] = [];
  const pageSize = 1000;
  for (let from = 0; from < 20000; from += pageSize) {
    let q = supabaseAdmin
      .from("platform_page_views")
      .select("viewed_at, path, user_id, duration_ms, session_id")
      .order("viewed_at", { ascending: true })
      .range(from, from + pageSize - 1);
    if (latestAggregated) {
      q = q.gt("viewed_at", `${latestAggregated}T23:59:59.999Z`);
    }
    const { data: page, error } = await q;
    if (error || !page || page.length === 0) break;
    pageViews.push(...page);
    if (page.length < pageSize) break;
  }

  if (pageViews.length === 0) return;

  // Group page views by YYYY-MM-DD date string
  const viewsByDate: Record<string, any[]> = {};
  pageViews.forEach((view) => {
    const dateStr = new Date(view.viewed_at).toISOString().split("T")[0];
    if (!viewsByDate[dateStr]) viewsByDate[dateStr] = [];
    viewsByDate[dateStr].push(view);
  });

  const todayStr = new Date().toISOString().split("T")[0];

  for (const dateStr of Object.keys(viewsByDate)) {
    // Skip today (ongoing data) and already aggregated dates
    if (dateStr === todayStr || aggregatedDates.has(dateStr)) continue;

    const views = viewsByDate[dateStr];
    const totalPageViews = views.length;

    // Count unique active users
    const uniqueUsers = new Set(views.map((v) => v.user_id).filter(Boolean));
    const activeUsersCount = uniqueUsers.size;

    // Compute most and least viewed screens
    const pathCounts: Record<string, number> = {};
    views.forEach((v) => {
      pathCounts[v.path] = (pathCounts[v.path] || 0) + 1;
    });

    let mostViewed = "";
    let mostCount = -1;
    let leastViewed = "";
    let leastCount = Infinity;

    Object.entries(pathCounts).forEach(([path, count]) => {
      if (count > mostCount) {
        mostCount = count;
        mostViewed = path;
      }
      if (count < leastCount) {
        leastCount = count;
        leastViewed = path;
      }
    });

    // Query features used on this day
    const startOfDay = `${dateStr}T00:00:00.000Z`;
    const endOfDay = `${dateStr}T23:59:59.999Z`;

    const { data: features } = await supabaseAdmin
      .from("platform_feature_usage")
      .select("feature_name")
      .gte("used_at", startOfDay)
      .lte("used_at", endOfDay);

    let mostUsedFeature = "Ninguna";
    if (features && features.length > 0) {
      const featCounts: Record<string, number> = {};
      features.forEach((f) => {
        featCounts[f.feature_name] = (featCounts[f.feature_name] || 0) + 1;
      });
      let maxFeatCount = -1;
      Object.entries(featCounts).forEach(([feat, count]) => {
        if (count > maxFeatCount) {
          maxFeatCount = count;
          mostUsedFeature = feat;
        }
      });
    }

    // Compute avg dwell time and total sessions for this day
    const durations = views
      .map((v) => Number(v.duration_ms || 0))
      .filter((d) => Number.isFinite(d) && d > 0 && d <= 30 * 60 * 1000);
    const avgDurationMs =
      durations.length > 0
        ? Math.round(durations.reduce((acc, d) => acc + d, 0) / durations.length)
        : 0;
    const sessionKeys = new Set(
      views.map((v) => v.session_id || `${v.user_id || "anon"}:${dateStr}`)
    );

    // Insert statistics summary
    await supabaseAdmin.from("platform_daily_usage_stats").upsert({
      date: dateStr,
      active_users: activeUsersCount,
      total_page_views: totalPageViews,
      most_viewed_screen: mostViewed || "Ninguna",
      least_viewed_screen: leastViewed || "Ninguna",
      most_used_feature: mostUsedFeature,
      avg_duration_ms: avgDurationMs,
      total_sessions: sessionKeys.size,
    });
  }
}
