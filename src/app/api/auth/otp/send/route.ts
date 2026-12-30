import { NextResponse } from "next/server";
import crypto from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendOtpEmail } from "@/lib/email/mailer";
import { normalizePhoneNumber } from "@/lib/whatsapp/service";
import { assertNotBot } from "@/lib/security/botGuard";
import {
  acquireConcurrencySlot,
  checkRateLimit,
  getClientIp,
  RATE_LIMIT_AUTH,
  rateLimitResponse,
} from "@/lib/security/rateLimit";

const ALLOWED_OTP_PURPOSES = new Set([
  "onboarding",
  "password_reset",
  "phone_verify",
  "email_change",
  "register",
]);

export async function POST(request: Request) {
  const botCheck = await assertNotBot();
  if (botCheck.blocked) {
    return NextResponse.json({ error: "Acceso denegado: tráfico automatizado detectado." }, { status: 403 });
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(`auth:otp-send:${ip}`, RATE_LIMIT_AUTH);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSec, "Demasiadas solicitudes de código. Espera un minuto.");
  }

  const slot = acquireConcurrencySlot(`auth-slot:otp-send:${ip}`, RATE_LIMIT_AUTH.maxConcurrent ?? 2);
  if (!slot.allowed) {
    return rateLimitResponse(5, "Ya hay una solicitud de verificación en curso.");
  }

  try {
    const { identifier, channel = "email", purpose = "onboarding", recipientName = "Usuario" } = await request.json();

    if (!ALLOWED_OTP_PURPOSES.has(purpose)) {
      return NextResponse.json({ error: "Propósito OTP no válido." }, { status: 400 });
    }

    if (!identifier || typeof identifier !== "string") {
      return NextResponse.json({ error: "Identificador obligatorio (email o teléfono)." }, { status: 400 });
    }

    let cleanIdentifier = identifier.trim().toLowerCase();
    let formattedPhone = "";

    if (channel === "whatsapp") {
      const { cleanPhone, digitsOnly } = normalizePhoneNumber(identifier);
      if (!digitsOnly || digitsOnly.length < 8) {
        return NextResponse.json({ error: "Número de teléfono de WhatsApp inválido." }, { status: 400 });
      }
      cleanIdentifier = digitsOnly;
      formattedPhone = cleanPhone;
    } else {
      if (!cleanIdentifier.includes("@")) {
        return NextResponse.json({ error: "Dirección de correo electrónico inválida." }, { status: 400 });
      }
    }

    const now = Date.now();
    const adminSupabase = createAdminClient();

    // Distributed rate limiting check via DB (max 1 OTP request per 15 seconds)
    const { data: lastOtp } = await adminSupabase
      .from("auth_otp_codes")
      .select("created_at")
      .eq("identifier", cleanIdentifier)
      .eq("channel", channel)
      .eq("purpose", purpose)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (lastOtp?.created_at) {
      const elapsedMs = now - new Date(lastOtp.created_at).getTime();
      if (elapsedMs >= 0 && elapsedMs < 15000) {
        const remainingSecs = Math.ceil((15000 - elapsedMs) / 1000);
        return NextResponse.json({
          error: `Por favor espera ${remainingSecs} segundos antes de solicitar otro código OTP.`,
        }, { status: 429 });
      }
    }

    // Generate cryptographically secure 6-digit code
    const otpCode = crypto.randomInt(100000, 1000000).toString();
    const otpHash = crypto.createHash("sha256").update(otpCode).digest("hex");
    const expiresAt = new Date(now + 10 * 60 * 1000); // 10 minutes expiry

    // Invalidate existing unverified OTPs and store the new hash in DB
    await adminSupabase
      .from("auth_otp_codes")
      .delete()
      .eq("identifier", cleanIdentifier)
      .eq("channel", channel)
      .eq("purpose", purpose);

    const { error: insErr } = await adminSupabase.from("auth_otp_codes").insert({
      identifier: cleanIdentifier,
      otp_hash: otpHash,
      channel,
      purpose,
      expires_at: expiresAt.toISOString(),
      attempts_count: 0,
    });

    if (insErr) {
      console.error("[OTP Send] DB insert error:", insErr.message);
      return NextResponse.json({ error: "Error interno al generar el código OTP." }, { status: 500 });
    }

    // SEND REAL OTP BASED ON CHANNEL
    if (channel === "email") {
      const sent = await sendOtpEmail({
        to: cleanIdentifier,
        recipientName,
        otpCode,
        purpose: purpose as any,
      });

      if (!sent) {
        return NextResponse.json({ error: "Error al enviar el correo de verificación OTP." }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        channel: "email",
        message: `Código OTP de 6 dígitos enviado correctamente a ${cleanIdentifier}.`,
      });
    } else {
      // SEND REAL WHATSAPP MESSAGE VIA META CLOUD API SERVICE
      const { sendWhatsAppOTP } = await import("@/lib/whatsapp/service");
      const result = await sendWhatsAppOTP({
        phoneNumber: formattedPhone || cleanIdentifier,
        code: otpCode,
        recipientName,
      });

      if (!result.success) {
        console.error("[WhatsApp Cloud API OTP Error] Failed to dispatch to:", formattedPhone || cleanIdentifier);
        return NextResponse.json({
          error: "No se pudo entregar el mensaje de WhatsApp. Verifica que el número de teléfono con prefijo internacional (+34...) sea correcto y tenga WhatsApp activo.",
        }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        channel: "whatsapp",
        message: `Código OTP de 6 dígitos enviado por WhatsApp a ${formattedPhone || cleanIdentifier}.`,
      });
    }
  } catch (err: any) {
    console.error("[POST /api/auth/otp/send] Error:", err);
    return NextResponse.json({ error: err.message || "Error al procesar OTP." }, { status: 500 });
  } finally {
    slot.release();
  }
}
