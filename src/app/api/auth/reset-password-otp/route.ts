import { NextResponse } from "next/server";
import crypto from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { findAuthUserByEmail } from "@/lib/supabase/authLookup";
import { assertNotBot } from "@/lib/security/botGuard";
import {
  acquireConcurrencySlot,
  checkRateLimit,
  getClientIp,
  RATE_LIMIT_AUTH,
  rateLimitResponse,
} from "@/lib/security/rateLimit";

export async function POST(request: Request) {
  const botCheck = await assertNotBot();
  if (botCheck.blocked) {
    return NextResponse.json({ error: "Acceso denegado: tráfico automatizado detectado." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(`auth:reset-otp:${ip}`, RATE_LIMIT_AUTH);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSec, "Demasiadas solicitudes de restablecimiento. Espera un minuto.");
  }

  const slot = acquireConcurrencySlot(`auth-slot:reset-otp:${ip}`, RATE_LIMIT_AUTH.maxConcurrent ?? 2);
  if (!slot.allowed) {
    return rateLimitResponse(5, "Ya hay una solicitud en curso.");
  }

  try {
    const { email, otpCode, newPassword } = await request.json();

    if (!email || typeof email !== "string" || !email.includes("@")) {
      return NextResponse.json({ error: "Dirección de correo electrónico inválida." }, { status: 400 });
    }

    if (!otpCode || typeof otpCode !== "string" || otpCode.trim().length !== 6) {
      return NextResponse.json({ error: "El código de verificación debe tener 6 dígitos." }, { status: 400 });
    }

    if (!newPassword || typeof newPassword !== "string" || newPassword.length < 8) {
      return NextResponse.json({ error: "La nueva contraseña debe tener al menos 8 caracteres." }, { status: 400 });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanOtp = otpCode.trim();
    const inputHash = crypto.createHash("sha256").update(cleanOtp).digest("hex");
    const nowIso = new Date().toISOString();

    const adminSupabase = createAdminClient();

    // 1. Verify OTP in auth_otp_codes table
    const { data: record, error: otpErr } = await adminSupabase
      .from("auth_otp_codes")
      .select("*")
      .eq("identifier", cleanEmail)
      .eq("purpose", "password_reset")
      .is("verified_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (otpErr || !record) {
      return NextResponse.json({
        error: "No se encontró ningún código de recuperación activo para este correo. Solicita uno nuevo.",
      }, { status: 404 });
    }

    // Check attempts limit (Max 5 attempts)
    if (record.attempts_count >= 5) {
      await adminSupabase.from("auth_otp_codes").delete().eq("id", record.id);
      return NextResponse.json({
        error: "Has superado el límite de 5 intentos. El código ha sido bloqueado por seguridad. Solicita uno nuevo.",
      }, { status: 429 });
    }

    // Check expiration (15 minutes)
    if (new Date(record.expires_at).getTime() < Date.now()) {
      await adminSupabase.from("auth_otp_codes").delete().eq("id", record.id);
      return NextResponse.json({
        error: "El código de recuperación ha expirado. Solicita un nuevo código.",
      }, { status: 400 });
    }

    // Compare hash (timing-safe)
    const expectedBuf = Buffer.from(String(record.otp_hash || ""), "hex");
    const inputBuf = Buffer.from(String(inputHash || ""), "hex");
    const hashesMatch =
      expectedBuf.length === inputBuf.length &&
      expectedBuf.length > 0 &&
      crypto.timingSafeEqual(expectedBuf, inputBuf);
    if (!hashesMatch) {
      await adminSupabase
        .from("auth_otp_codes")
        .update({ attempts_count: (record.attempts_count || 0) + 1 })
        .eq("id", record.id);

      const attemptsLeft = 5 - ((record.attempts_count || 0) + 1);
      return NextResponse.json({
        error: `Código de verificación incorrecto. Quedan ${attemptsLeft} intento(s).`,
      }, { status: 400 });
    }

    // Mark OTP as verified
    await adminSupabase
      .from("auth_otp_codes")
      .update({ verified_at: nowIso })
      .eq("id", record.id);

    // 2. Find Auth user by email (paginated lookup, avoids 50-user cap)
    const targetUser = await findAuthUserByEmail(adminSupabase, cleanEmail);
    if (!targetUser) {
      return NextResponse.json({ error: "No se encontró ninguna cuenta asociada a este correo electrónico." }, { status: 404 });
    }

    // 3. Update password in Supabase Auth
    const { error: updateErr } = await adminSupabase.auth.admin.updateUserById(targetUser.id, {
      password: newPassword,
      user_metadata: {
        ...targetUser.user_metadata,
        must_change_password: false,
        is_temporary_password: false,
      },
    });

    if (updateErr) {
      console.error("❌ Error updating password via admin:", updateErr);
      return NextResponse.json({ error: updateErr.message || "Error al actualizar la contraseña." }, { status: 500 });
    }

    // Clean up OTP records for this email
    await adminSupabase
      .from("auth_otp_codes")
      .delete()
      .eq("identifier", cleanEmail)
      .eq("purpose", "password_reset");

    // Fetch user role for redirect hint
    const { data: orgRole } = await adminSupabase
      .from("user_organization_roles")
      .select("role")
      .eq("user_id", targetUser.id)
      .limit(1)
      .maybeSingle();

    const destination = orgRole?.role === "player" ? "/player" : "/dashboard";

    return NextResponse.json({
      success: true,
      destination,
      message: "¡Contraseña actualizada con éxito! Ya puedes iniciar sesión con tu nueva clave.",
    });
  } catch (err: any) {
    console.error("[POST /api/auth/reset-password-otp] Error:", err);
    return NextResponse.json({ error: err.message || "Error al restablecer la contraseña." }, { status: 500 });
  } finally {
    slot.release();
  }
}
