import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { findAuthUserByEmail } from "@/lib/supabase/authLookup";
import { dispatchClubNotification } from "@/lib/notifications/router";
import { acceptInvitationForUser, isInvitationExpired } from "@/lib/auth/invitations";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { token, fullName, password, privacyAccepted } = body;

    if (!token || typeof token !== "string") {
      return NextResponse.json({ error: "Token de invitación obligatorio." }, { status: 400 });
    }

    if (!privacyAccepted) {
      return NextResponse.json({ error: "Debes aceptar la Política de Privacidad RGPD para continuar." }, { status: 400 });
    }

    if (!password || typeof password !== "string" || password.length < 8) {
      return NextResponse.json({ error: "La contraseña debe tener al menos 8 caracteres." }, { status: 400 });
    }

    const adminSupabase = createAdminClient();

    // 1. Validate Invitation Server-Side (status + expiration)
    const { data: invitation, error: invErr } = await adminSupabase
      .from("player_invitations")
      .select("*, organizations(name)")
      .eq("token", token)
      .single();

    if (invErr || !invitation) {
      return NextResponse.json({ error: "La invitación no es válida o no existe." }, { status: 404 });
    }

    if (invitation.status !== "pending") {
      return NextResponse.json({ error: "Esta invitación ya ha sido utilizada previamente." }, { status: 400 });
    }

    if (isInvitationExpired(invitation.expires_at)) {
      return NextResponse.json({ error: "Esta invitación ha expirado. Solicita una nueva invitación al administrador del club." }, { status: 400 });
    }

    const targetEmail = (invitation.email || "").trim().toLowerCase();
    if (!targetEmail || !targetEmail.includes("@")) {
      return NextResponse.json({ error: "La invitación no tiene un correo electrónico válido asociado." }, { status: 400 });
    }

    const orgName = (invitation as any)?.organizations?.name || "ClubLab";
    const role = invitation.role || "player";
    const resolvedFullName = (typeof fullName === "string" && fullName.trim()) || invitation.full_name || targetEmail.split("@")[0];

    // 2. Strictly require verified, unexpired Email OTP matching invitation.email AND purpose='onboarding'
    const nowIso = new Date().toISOString();
    const { data: verifiedOtp } = await adminSupabase
      .from("auth_otp_codes")
      .select("id")
      .eq("identifier", targetEmail)
      .eq("channel", "email")
      .eq("purpose", "onboarding")
      .not("verified_at", "is", null)
      .gt("expires_at", nowIso)
      .limit(1)
      .maybeSingle();

    if (!verifiedOtp) {
      return NextResponse.json(
        { error: "El correo electrónico de la invitación debe ser verificado por código OTP antes de activar la cuenta." },
        { status: 400 }
      );
    }

    // 3. Refuse to overwrite existing accounts' passwords (prevents account takeover)
    const existingUser = await findAuthUserByEmail(adminSupabase, targetEmail);
    if (existingUser) {
      return NextResponse.json(
        {
          error:
            "Ya existe una cuenta con este correo electrónico. Inicia sesión con tu contraseña actual para aceptar la invitación o restablécela desde '¿Olvidaste tu contraseña?'.",
          code: "ACCOUNT_EXISTS",
        },
        { status: 409 }
      );
    }

    const { data: newUser, error: createError } = await adminSupabase.auth.admin.createUser({
      email: targetEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: resolvedFullName, role },
    });

    if (createError || !newUser.user) {
      throw new Error(createError?.message || "No se pudo crear la cuenta de usuario.");
    }

    const authUserId = newUser.user.id;
    const ipAddress = request.headers.get("x-forwarded-for") || "unknown";
    const userAgent = request.headers.get("user-agent") || "unknown";

    // 4. Atomically accept invitation (role, player link + membership, consent, cache invalidation)
    const result = await acceptInvitationForUser({
      adminSupabase,
      invitation,
      userId: authUserId,
      email: targetEmail,
      fullName: resolvedFullName,
      ipAddress,
      userAgent,
      recordConsent: true,
    });

    // 5. Consume onboarding OTP records (single-use)
    await adminSupabase
      .from("auth_otp_codes")
      .delete()
      .eq("identifier", targetEmail)
      .eq("channel", "email")
      .eq("purpose", "onboarding");

    // 6. Dispatch admin registration alert (best-effort)
    try {
      const { sendRegistrationNotificationAlert } = await import("@/lib/email/mailer");
      await sendRegistrationNotificationAlert({
        newUserName: resolvedFullName,
        newUserEmail: targetEmail,
        newUserRole: result.role,
        organizationName: orgName,
      });
    } catch (alertErr) {
      console.warn("[Registration Alert Warning] Could not dispatch alert email:", alertErr);
    }

    // 7. Dispatch single welcome notification if linked to a player record
    if (result.playerId) {
      await dispatchClubNotification({
        playerId: result.playerId,
        title: `¡Bienvenido a ${orgName}!`,
        body: `Hola ${resolvedFullName}, tu cuenta de Jugador ha sido activada correctamente en ${orgName}. Recibirás tus avisos por correo electrónico.`,
        actionUrl: result.redirectUrl,
        actionText: "Entrar a Mi Perfil de Jugador",
      });
    }

    return NextResponse.json({
      success: true,
      role: result.role,
      redirectUrl: result.redirectUrl,
      message: "Cuenta activada correctamente.",
    });
  } catch (err: any) {
    console.error("[POST /api/auth/complete-onboarding] Error:", err);
    return NextResponse.json({ error: err.message || "Error al activar la cuenta." }, { status: 500 });
  }
}
