"use client";

import { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { MailCheck, Check, X, AlertTriangle } from "lucide-react";
import { PrivacyPolicyModal } from "@/components/auth/PrivacyPolicyModal";

function InviteFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tokenParam = searchParams.get("token");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [inviteEmailLocked, setInviteEmailLocked] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [role, setRole] = useState<string>("player");
  const [invitationOrg, setInvitationOrg] = useState<string>("");

  const [channelVerified, setChannelVerified] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otpMessage, setOtpMessage] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);

  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  const [completedSuccess, setCompletedSuccess] = useState(false);
  const [completedRedirect, setCompletedRedirect] = useState("/player");
  const [error, setError] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchingInvite, setFetchingInvite] = useState(true);

  const hasMinLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSpecial = /[^A-Za-z0-9]/.test(password);
  const isPasswordValid = hasMinLength && hasUpper && hasLower && hasNumber && hasSpecial;
  const passwordsMatch = password.length > 0 && confirmPassword.length > 0 && password === confirmPassword;

  useEffect(() => {
    if (!tokenParam) {
      setInviteError("El enlace de invitación no contiene un token válido. Solicita una nueva invitación al administrador de tu club.");
      setFetchingInvite(false);
      return;
    }

    setFetchingInvite(true);
    setInviteError(null);
    fetch(`/api/organization/invitations?token=${encodeURIComponent(tokenParam)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok || !data.success || !data.invitation) {
          setInviteError(data.error || "La invitación no es válida, ya fue utilizada o ha expirado.");
          return;
        }
        if (data.invitation.fullName) setFullName(data.invitation.fullName);
        if (data.invitation.email) {
          setEmail(data.invitation.email);
          setInviteEmailLocked(true);
        }
        if (data.invitation.role) setRole(data.invitation.role);
        setInvitationOrg(data.invitation.organizationName || "tu club");
      })
      .catch(() => {
        setInviteError("No se pudo verificar la invitación. Comprueba tu conexión e inténtalo de nuevo.");
      })
      .finally(() => setFetchingInvite(false));
  }, [tokenParam]);

  const roleLabel =
    role === "player"
      ? "Jugador"
      : role === "head_coach"
        ? "Primer Entrenador"
        : role === "medical_director"
          ? "Director Médico"
          : role === "physio"
            ? "Servicios Médicos"
          : role === "club_admin"
            ? "Administrador"
            : "Staff Técnico";

  const handleSendOtp = async () => {
    setOtpError(null);
    setOtpMessage(null);
    setSendingOtp(true);

    if (!email || !email.includes("@")) {
      setOtpError("No hay un correo electrónico válido asociado a esta invitación.");
      setSendingOtp(false);
      return;
    }

    try {
      const res = await fetch("/api/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: email,
          channel: "email",
          purpose: "onboarding",
          recipientName: fullName,
        }),
      });
      const data = await res.json();

      if (!res.ok || data.error) {
        setOtpError(data.error || "Error al enviar el código OTP.");
      } else {
        setOtpSent(true);
        setOtpMessage(`Hemos enviado un código de 6 dígitos a ${email}. Revisa tu bandeja de entrada (y SPAM).`);
      }
    } catch {
      setOtpError("Error de conexión al solicitar el código OTP.");
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyOtp = async () => {
    setOtpError(null);
    setOtpMessage(null);
    setVerifyingOtp(true);

    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: email,
          code: otpCode,
          channel: "email",
          purpose: "onboarding",
        }),
      });
      const data = await res.json();

      if (!res.ok || data.error) {
        setOtpError(data.error || "Código incorrecto o expirado.");
      } else {
        setChannelVerified(true);
        setOtpMessage("Correo electrónico verificado correctamente.");
      }
    } catch {
      setOtpError("Error al verificar el código OTP.");
    } finally {
      setVerifyingOtp(false);
    }
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!privacyAccepted) {
      setError("Debes aceptar la Política de Privacidad de Datos para continuar.");
      return;
    }

    if (!channelVerified) {
      setError("Debes verificar tu correo electrónico mediante el código OTP antes de activar tu cuenta.");
      return;
    }

    if (!isPasswordValid) {
      setError("La contraseña no cumple con los requisitos mínimos de seguridad.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    setLoading(true);

    try {
      const res = await fetch("/api/auth/complete-onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: tokenParam,
          fullName,
          password,
          privacyAccepted: true,
        }),
      });

      const data = await res.json();

      if (!res.ok || data.error) {
        setError(data.error || "No se pudo activar la cuenta.");
        setLoading(false);
        return;
      }

      const supabase = createClient();
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (signInErr) {
        setError("Cuenta activada correctamente, pero no se pudo iniciar sesión automáticamente. Accede desde Iniciar sesión.");
        setLoading(false);
        return;
      }

      const targetUrl = data.redirectUrl || (data.role === "player" ? "/player" : "/dashboard");
      setCompletedRedirect(targetUrl);
      setCompletedSuccess(true);
      setTimeout(() => {
        router.push(targetUrl);
        router.refresh();
      }, 1000);
    } catch (err: any) {
      setError(err.message || "Error al completar el registro.");
      setLoading(false);
    }
  }

  if (fetchingInvite) {
    return (
      <div className="bg-card rounded-lg border border-border p-8 text-center text-xs text-muted-foreground space-y-2">
        <div className="animate-spin rounded-full h-6 w-6 border-2 border-border border-t-primary mx-auto" />
        <p>Verificando invitación...</p>
      </div>
    );
  }

  if (inviteError) {
    return (
      <div className="bg-card rounded-lg border border-border p-6 sm:p-8 text-center space-y-4">
        <div className="mx-auto w-11 h-11 rounded-lg bg-destructive/10 border border-destructive/25 flex items-center justify-center text-destructive">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg font-semibold text-foreground">Invitación no disponible</h2>
          <p className="text-xs text-muted-foreground leading-relaxed">{inviteError}</p>
        </div>
        <div className="pt-2 flex flex-col sm:flex-row gap-2 justify-center">
          <Link
            href="/login"
            className="px-5 py-2.5 rounded-md bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-xs transition-colors"
          >
            Ir a Iniciar sesión
          </Link>
        </div>
      </div>
    );
  }

  if (completedSuccess) {
    return (
      <div className="bg-card rounded-lg border border-primary/30 p-8 animate-fade-in text-center space-y-4">
        <div className="mx-auto w-12 h-12 rounded-lg bg-primary/10 border border-primary/25 flex items-center justify-center text-primary">
          <Check className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-foreground">Cuenta activada</h2>
          <p className="text-xs text-muted-foreground">
            Tu perfil de <strong className="text-foreground">{roleLabel}</strong> en{" "}
            <strong className="text-foreground">{invitationOrg}</strong> ya está listo.
          </p>
        </div>
        <p className="text-[11px] font-mono text-muted-foreground">
          {completedRedirect === "/player"
            ? "Redirigiendo a tu Portal de Jugador..."
            : "Redirigiendo al panel de control..."}
        </p>
      </div>
    );
  }

  return (
    <div className="bg-card rounded-lg border border-border p-6 sm:p-8 animate-fade-in space-y-6">
      {/* Cabecera */}
      <div className="space-y-3 border-b border-border pb-5">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-primary/10 border border-primary/25 text-primary text-[11px] font-medium uppercase tracking-wider">
          <MailCheck className="h-3.5 w-3.5" />
          <span>Invitación Oficial</span>
        </div>
        <div>
          <h1 className="text-xl font-semibold text-foreground tracking-tight">
            Unirte a {invitationOrg}
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Verifica tu correo electrónico y crea tu contraseña para activar tu cuenta.
          </p>
        </div>

        <div className="p-3.5 rounded-md bg-background border border-border divide-y divide-border text-xs">
          <div className="flex items-center justify-between pb-2">
            <span className="text-[11px] text-muted-foreground uppercase tracking-wider">Club / Entidad</span>
            <span className="font-medium text-foreground">{invitationOrg}</span>
          </div>
          <div className="flex items-center justify-between py-2">
            <span className="text-[11px] text-muted-foreground uppercase tracking-wider">Rol asignado</span>
            <span className="text-[11px] font-medium text-primary bg-primary/10 px-2 py-0.5 rounded-md border border-primary/25">
              {roleLabel}
            </span>
          </div>
          <div className="flex items-center justify-between pt-2">
            <span className="text-[11px] text-muted-foreground uppercase tracking-wider">Correo</span>
            <span className="font-mono text-foreground">{email}</span>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" id="invite-form">
        {/* Nombre completo */}
        <div className="space-y-1.5">
          <label htmlFor="invite-name" className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
            Nombre completo
          </label>
          <input
            id="invite-name"
            type="text"
            autoComplete="name"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full rounded-md bg-background border border-border px-3.5 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/40"
            placeholder="Nombre Apellido"
          />
        </div>

        {/* Email (bloqueado si viene de invitación) */}
        <div className="space-y-1.5">
          <label htmlFor="invite-email" className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
            Correo electrónico
          </label>
          <input
            id="invite-email"
            type="email"
            autoComplete="email"
            required
            readOnly={inviteEmailLocked}
            value={email}
            onChange={(e) => !inviteEmailLocked && setEmail(e.target.value)}
            className={`w-full rounded-md bg-background border border-border px-3.5 py-2 text-sm font-mono text-foreground focus:outline-none ${
              inviteEmailLocked ? "opacity-75 cursor-not-allowed" : "focus:border-primary focus:ring-1 focus:ring-primary/40"
            }`}
          />
        </div>

        {/* Verificación OTP por Email */}
        <div className="space-y-3 p-3.5 rounded-md bg-background border border-border">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-foreground uppercase tracking-wider">
              Verificación de correo (OTP)
            </span>
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-secondary text-muted-foreground border border-border">
              Correo electrónico
            </span>
          </div>

          {!channelVerified ? (
            <button
              type="button"
              onClick={handleSendOtp}
              disabled={sendingOtp}
              className="w-full py-2 rounded-md bg-secondary hover:bg-secondary/80 text-foreground border border-border font-medium text-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              {sendingOtp ? "Enviando código..." : otpSent ? "Reenviar código de 6 dígitos" : "Enviar código de verificación"}
            </button>
          ) : (
            <div className="w-full py-2 rounded-md bg-primary/10 border border-primary/25 text-primary text-xs font-medium flex items-center justify-center gap-1.5">
              <Check className="w-3.5 h-3.5" /> Correo verificado
            </div>
          )}

          {otpMessage && (
            <p className="text-[11px] text-primary bg-primary/10 px-3 py-2 rounded-md border border-primary/20 leading-relaxed">
              {otpMessage}
            </p>
          )}

          {otpSent && !channelVerified && (
            <div className="space-y-2 pt-1">
              <label className="text-[11px] text-muted-foreground block">
                Introduce el código de 6 dígitos enviado a tu correo:
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="000000"
                  className="flex-1 rounded-md bg-card border border-border px-3 py-2 text-sm font-mono text-center font-medium text-foreground tracking-[0.25em] focus:outline-none focus:border-primary"
                />
                <button
                  type="button"
                  onClick={handleVerifyOtp}
                  disabled={verifyingOtp || otpCode.trim().length !== 6}
                  className="px-4 py-2 rounded-md bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {verifyingOtp ? "Validando..." : "Validar"}
                </button>
              </div>
            </div>
          )}

          {otpError && (
            <p className="text-[11px] text-destructive bg-destructive/10 px-3 py-2 rounded-md border border-destructive/20 leading-relaxed">
              {otpError}
            </p>
          )}
        </div>

        {/* Contraseña */}
        <div className="space-y-1.5">
          <label htmlFor="invite-password" className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
            Crea tu contraseña
          </label>
          <input
            id="invite-password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-md bg-background border border-border px-3.5 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/40"
            placeholder="Mínimo 8 caracteres"
          />

          {password.length > 0 && (
            <div className="p-3 rounded-md bg-background border border-border text-[11px] grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-1.5">
              <div className={`flex items-center gap-1.5 ${hasMinLength ? "text-primary" : "text-muted-foreground"}`}>
                {hasMinLength ? <Check className="h-3.5 w-3.5 shrink-0" /> : <X className="h-3.5 w-3.5 shrink-0 opacity-50" />}
                <span>Mínimo 8 caracteres</span>
              </div>
              <div className={`flex items-center gap-1.5 ${hasUpper ? "text-primary" : "text-muted-foreground"}`}>
                {hasUpper ? <Check className="h-3.5 w-3.5 shrink-0" /> : <X className="h-3.5 w-3.5 shrink-0 opacity-50" />}
                <span>Una mayúscula (A-Z)</span>
              </div>
              <div className={`flex items-center gap-1.5 ${hasLower ? "text-primary" : "text-muted-foreground"}`}>
                {hasLower ? <Check className="h-3.5 w-3.5 shrink-0" /> : <X className="h-3.5 w-3.5 shrink-0 opacity-50" />}
                <span>Una minúscula (a-z)</span>
              </div>
              <div className={`flex items-center gap-1.5 ${hasNumber ? "text-primary" : "text-muted-foreground"}`}>
                {hasNumber ? <Check className="h-3.5 w-3.5 shrink-0" /> : <X className="h-3.5 w-3.5 shrink-0 opacity-50" />}
                <span>Un número (0-9)</span>
              </div>
              <div className={`flex items-center gap-1.5 col-span-1 sm:col-span-2 ${hasSpecial ? "text-primary" : "text-muted-foreground"}`}>
                {hasSpecial ? <Check className="h-3.5 w-3.5 shrink-0" /> : <X className="h-3.5 w-3.5 shrink-0 opacity-50" />}
                <span>Un carácter especial (@, #, $, %, !, etc.)</span>
              </div>
            </div>
          )}
        </div>

        {/* Confirmar contraseña */}
        <div className="space-y-1.5">
          <label htmlFor="invite-confirm-password" className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
            Repetir contraseña
          </label>
          <input
            id="invite-confirm-password"
            type="password"
            autoComplete="new-password"
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className={`w-full rounded-md bg-background border px-3.5 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 ${
              confirmPassword.length > 0
                ? passwordsMatch
                  ? "border-primary/60 focus:ring-primary/40"
                  : "border-destructive/60 focus:ring-destructive/40"
                : "border-border focus:border-primary focus:ring-primary/40"
            }`}
            placeholder="Repite tu contraseña"
          />
          {confirmPassword.length > 0 && (
            <p className={`text-[11px] flex items-center gap-1 pt-0.5 ${passwordsMatch ? "text-primary" : "text-destructive"}`}>
              {passwordsMatch ? <><Check className="h-3.5 w-3.5" /> Las contraseñas coinciden</> : <><X className="h-3.5 w-3.5" /> Las contraseñas no coinciden</>}
            </p>
          )}
        </div>

        {/* RGPD */}
        <div className="pt-1">
          <label className="flex items-start gap-2.5 cursor-pointer group">
            <input
              type="checkbox"
              id="privacy-consent-checkbox-invite"
              checked={privacyAccepted}
              onChange={(e) => setPrivacyAccepted(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-border bg-background text-primary focus:ring-primary accent-primary cursor-pointer"
            />
            <span className="text-xs text-muted-foreground group-hover:text-foreground leading-tight transition-colors">
              Acepto la{" "}
              <button
                type="button"
                onClick={() => setShowPrivacyModal(true)}
                className="text-primary hover:underline font-medium focus:outline-none cursor-pointer"
              >
                Política de Privacidad y Protección de Datos
              </button>{" "}
              de ClubLab para vincular mi perfil a {invitationOrg}.
            </span>
          </label>
        </div>

        {error && (
          <div className="rounded-md bg-destructive/10 border border-destructive/25 px-3.5 py-2.5 text-xs text-destructive">
            {error}
          </div>
        )}

        <button
          id="invite-submit"
          type="submit"
          disabled={loading}
          className="w-full rounded-md bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-sm py-2.5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          {loading ? "Activando cuenta..." : `Completar registro en ${invitationOrg}`}
        </button>
      </form>

      <PrivacyPolicyModal isOpen={showPrivacyModal} onClose={() => setShowPrivacyModal(false)} />
    </div>
  );
}

export function InviteForm() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-muted-foreground">Cargando invitación...</div>}>
      <InviteFormContent />
    </Suspense>
  );
}
