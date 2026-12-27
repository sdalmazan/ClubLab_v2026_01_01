import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { normalizePhoneNumber } from "@/lib/whatsapp/service";
import { isSuperAdminUser } from "@/lib/permissions/roleOverride";

const CHANNEL_ADMIN_ROLES = new Set(["super_admin", "club_admin", "head_coach"]);

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "No autorizado." }, { status: 401 });
    }

    const { playerId, newChannel, identifier } = await request.json();

    if (!playerId || typeof playerId !== "string") {
      return NextResponse.json({ error: "playerId obligatorio." }, { status: 400 });
    }

    if (!newChannel || !["email", "whatsapp"].includes(newChannel)) {
      return NextResponse.json({ error: "Canal inválido (debe ser 'email' o 'whatsapp')." }, { status: 400 });
    }

    const adminSupabase = createAdminClient();

    const { data: player, error: pErr } = await adminSupabase
      .from("players")
      .select("id, organization_id, user_id, notification_channel, email_verified, whatsapp_verified, phone_number, email")
      .eq("id", playerId)
      .single();

    if (pErr || !player) {
      return NextResponse.json({ error: "Perfil de jugador no encontrado." }, { status: 404 });
    }

    // Strict same-organization authorization when modifying another user's player record
    if (player.user_id !== user.id) {
      const { data: orgRole } = await adminSupabase
        .from("user_organization_roles")
        .select("role, organization_id")
        .eq("user_id", user.id)
        .eq("organization_id", player.organization_id)
        .limit(1)
        .maybeSingle();

      const isGlobalSuperAdmin = isSuperAdminUser((orgRole?.role || "player") as any, user.email);
      const isSameOrgStaff = Boolean(orgRole?.role && CHANNEL_ADMIN_ROLES.has(orgRole.role));

      if (!isGlobalSuperAdmin && !isSameOrgStaff) {
        return NextResponse.json(
          { error: "No tienes permisos para modificar las preferencias de este jugador." },
          { status: 403 }
        );
      }
    }

    let targetIdentifier = identifier || (newChannel === "email" ? player.email : player.phone_number);
    if (!targetIdentifier || typeof targetIdentifier !== "string") {
      return NextResponse.json({ error: "Identificador del canal obligatorio." }, { status: 400 });
    }

    if (newChannel === "whatsapp") {
      const norm = normalizePhoneNumber(targetIdentifier);
      targetIdentifier = norm.digitsOnly;
    } else {
      targetIdentifier = targetIdentifier.trim().toLowerCase();
    }

    const nowIso = new Date().toISOString();
    const { data: verifiedOtp } = await adminSupabase
      .from("auth_otp_codes")
      .select("id")
      .eq("identifier", targetIdentifier)
      .eq("channel", newChannel)
      .in("purpose", ["channel_change", "onboarding"])
      .not("verified_at", "is", null)
      .gt("expires_at", nowIso)
      .limit(1)
      .maybeSingle();

    if (!verifiedOtp) {
      return NextResponse.json(
        {
          error: `Debes verificar el nuevo canal (${newChannel === "whatsapp" ? "WhatsApp" : "Correo"}) mediante código OTP antes de poder activarlo.`,
        },
        { status: 400 }
      );
    }

    const updatePayload: Record<string, any> = {
      notification_channel: newChannel,
      channel_last_changed_at: nowIso,
      notification_pref_whatsapp: newChannel === "whatsapp",
      notification_pref_email: newChannel === "email",
    };

    if (newChannel === "whatsapp") {
      updatePayload.whatsapp_verified = true;
      updatePayload.whatsapp_verified_at = nowIso;
      if (identifier) updatePayload.phone_number = normalizePhoneNumber(identifier).cleanPhone;
    } else {
      updatePayload.email_verified = true;
      updatePayload.email_verified_at = nowIso;
      if (identifier) updatePayload.email = targetIdentifier;
    }

    const { error: updateErr } = await adminSupabase
      .from("players")
      .update(updatePayload)
      .eq("id", player.id)
      .eq("organization_id", player.organization_id);

    if (updateErr) throw updateErr;

    // Consume OTP so it cannot be replayed
    await adminSupabase
      .from("auth_otp_codes")
      .delete()
      .eq("id", verifiedOtp.id);

    return NextResponse.json({
      success: true,
      activeChannel: newChannel,
      message: `Canal de notificaciones actualizado correctamente a ${newChannel === "whatsapp" ? "WhatsApp" : "Correo Electrónico"}.`,
    });
  } catch (err: any) {
    console.error("[POST /api/player/settings/channel] Error:", err);
    return NextResponse.json({ error: err.message || "Error al cambiar de canal." }, { status: 500 });
  }
}
