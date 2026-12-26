"use client";

import { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Shield, UserCheck, User, MailCheck, Check, X, Lock } from "lucide-react";
import { PrivacyPolicyModal } from "@/components/auth/PrivacyPolicyModal";

function RegisterFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tokenParam = searchParams.get("token");
  const emailParam = searchParams.get("email");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState(emailParam || "");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [role, setRole] = useState<"club_admin" | "head_coach" | "player">("club_admin");
  const [preferredChannel, setPreferredChannel] = useState<"whatsapp" | "email">("email");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  const [invitationOrg, setInvitationOrg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);

  // Password complexity rules
  const hasMinLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSpecial = /[^A-Za-z0-9]/.test(password);
  const isPasswordValid = hasMinLength && hasUpper && hasLower && hasNumber && hasSpecial;
  const passwordsMatch = password.length > 0 && confirmPassword.length > 0 && password === confirmPassword;

  // Auto-redirect to dedicated /invite page if token is present in /register
  useEffect(() => {
    if (tokenParam) {
      router.replace(`/invite?token=${encodeURIComponent(tokenParam)}${emailParam ? `&email=${encodeURIComponent(emailParam)}` : ""}`);
    }
  }, [tokenParam, emailParam, router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!privacyAccepted) {
      setError("Debes marcar la casilla para aceptar la Política de Privacidad de Datos.");
      return;
    }

    if (!isPasswordValid) {
      setError("La contraseña no cumple con los requisitos mínimos de seguridad.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Las contraseñas no coinciden. Por favor, verifica ambas contraseñas.");
      return;
    }

    setLoading(true);

    const supabase = createClient();
    const appBaseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://clublabapp.com";
    const nextPath = role === "player" ? "/player" : "/onboarding";

    const { data: authData, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          role: role,
        },
        emailRedirectTo: `${appBaseUrl}/api/auth/callback?next=${nextPath}&token=${encodeURIComponent(tokenParam || "")}&preferredChannel=${preferredChannel}&phone=${encodeURIComponent(phoneNumber || "")}`,
      },
    });

    if (signUpError) {
      setError(signUpError.message);
      setLoading(false);
      return;
    }

    if (authData.user) {
      // Record RGPD consent and link invitation/player profile
      try {
        await fetch("/api/auth/register-consent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: authData.user.id,
            email: email,
            consentAccepted: true,
            token: tokenParam || undefined,
            preferredChannel: preferredChannel,
            phoneNumber: phoneNumber || undefined,
          }),
        });
      } catch (err) {
        console.error("[Consent Error]", err);
      }
    }

    setLoading(false);

    // If session exists (email confirmation disabled in Supabase), go to player/onboarding directly.
    if (authData.session) {
      router.push(nextPath);
      router.refresh();
    } else {
      setSubmittedEmail(email);
    }
  }

  // Verification Pending View
  if (submittedEmail) {
    return (
      <div className="bg-card rounded-lg border border-border p-6 sm:p-8 animate-fade-in text-center space-y-5">
        <div className="mx-auto w-12 h-12 rounded-lg bg-primary/10 border border-primary/25 flex items-center justify-center text-primary">
          <MailCheck className="h-6 w-6" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-foreground tracking-tight">Verifica tu correo electrónico</h2>
          <p className="text-xs text-muted-foreground mt-2 max-w-md mx-auto leading-relaxed">
            Hemos enviado un correo de verificación a:
            <br />
            <strong className="text-foreground font-mono text-sm">{submittedEmail}</strong>
          </p>
        </div>
        <div className="p-4 rounded-md bg-background border border-border text-xs text-muted-foreground text-left space-y-2">
          <p className="font-medium text-foreground">Pasos para activar tu cuenta:</p>
          <ol className="list-decimal list-inside space-y-1">
            <li>Revisa tu bandeja de entrada (y la carpeta de SPAM).</li>
            <li>Haz clic en el enlace de confirmación en el email.</li>
            <li>Accederás directamente a tu perfil sin errores.</li>
          </ol>
        </div>
        <div className="pt-1 flex justify-center">
          <Link
            href="/login"
            className="w-full sm:w-auto px-6 py-2.5 rounded-md bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-sm transition-colors"
          >
            Ir al inicio de sesión
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-card rounded-lg border border-border p-6 sm:p-8 animate-fade-in relative">
      {tokenParam ? (
        <div className="space-y-4 mb-6">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-primary/10 border border-primary/25 text-primary text-[11px] font-medium uppercase tracking-wider">
            <MailCheck className="h-3.5 w-3.5" />
            <span>Invitación Oficial de Club</span>
          </div>
          <div>
            <h2 className="text-lg font-semibold text-foreground tracking-tight">
              Te han invitado a unirte a {invitationOrg || "tu club"}
            </h2>
            <p className="text-xs text-muted-foreground mt-1">
              Crea tu contraseña para activar tu perfil en la plataforma.
            </p>
          </div>

          {/* Tarjeta de Resumen de Invitación */}
          <div className="p-3.5 rounded-md bg-background border border-border space-y-2.5">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Club / Entidad</span>
              <span className="text-xs font-semibold text-foreground">{invitationOrg || "tu club"}</span>
            </div>
            <div className="flex items-center justify-between border-b border-border pb-2">
              <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Rol Asignado</span>
              <span className="text-[11px] font-medium text-primary uppercase tracking-wider bg-primary/10 px-2 py-0.5 rounded-md border border-primary/25">
                {role === "player" ? "Jugador" : role === "head_coach" ? "Entrenador" : "Staff"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Correo de Alta</span>
              <span className="text-xs font-mono text-foreground">{email}</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="mb-6">
          <h2 className="text-lg font-semibold text-foreground tracking-tight">Crea tu cuenta</h2>
          <p className="text-xs text-muted-foreground mt-1">
            Empieza a gestionar tu club con ClubLab
          </p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" id="register-form">
        {/* Full name */}
        <div className="space-y-1.5">
          <label
            htmlFor="register-name"
            className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider"
          >
            Nombre completo
          </label>
          <input
            id="register-name"
            type="text"
            autoComplete="name"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full rounded-md bg-background border border-border px-3.5 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/40 transition-colors"
            placeholder="Nombre Apellido"
          />
        </div>

        {/* Role Selection — Hidden if invited via token */}
        {!tokenParam && (
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              ¿Cómo usarás ClubLab?
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => setRole("club_admin")}
                className={`flex flex-col items-center justify-center p-3 rounded-md border transition-colors text-center cursor-pointer ${
                  role === "club_admin"
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-background text-muted-foreground hover:border-foreground/25 hover:text-foreground"
                }`}
              >
                <Shield className="h-4 w-4 mb-1.5 text-primary" />
                <span className="text-xs font-medium block">Club / Academia</span>
                <span className="text-[10px] text-muted-foreground mt-0.5 leading-tight">Admin corporativo</span>
              </button>

              <button
                type="button"
                onClick={() => setRole("head_coach")}
                className={`flex flex-col items-center justify-center p-3 rounded-md border transition-colors text-center cursor-pointer ${
                  role === "head_coach"
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-background text-muted-foreground hover:border-foreground/25 hover:text-foreground"
                }`}
              >
                <UserCheck className="h-4 w-4 mb-1.5 text-primary" />
                <span className="text-xs font-medium block">Entrenador</span>
                <span className="text-[10px] text-muted-foreground mt-0.5 leading-tight">Uso individual</span>
              </button>

              <button
                type="button"
                onClick={() => setRole("player")}
                className={`flex flex-col items-center justify-center p-3 rounded-md border transition-colors text-center cursor-pointer ${
                  role === "player"
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-background text-muted-foreground hover:border-foreground/25 hover:text-foreground"
                }`}
              >
                <User className="h-4 w-4 mb-1.5 text-primary" />
                <span className="text-xs font-medium block">Jugador</span>
                <span className="text-[10px] text-muted-foreground mt-0.5 leading-tight">Perfil personal</span>
              </button>
            </div>
          </div>
        )}

        {/* Notification Channel Info (Email only) */}
        <div className="space-y-1.5 p-3 rounded-md bg-background border border-border">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] font-medium text-foreground uppercase tracking-wider block">
              Verificación y Notificaciones
            </label>
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-secondary text-foreground border border-border">
              Correo electrónico
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            La verificación de tu cuenta y las notificaciones del club se enviarán al correo electrónico indicado abajo. Solo recibirás avisos indispensables.
          </p>
        </div>

        {/* Email */}
        <div className="space-y-1.5">
          <label
            htmlFor="register-email"
            className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider"
          >
            Correo electrónico
          </label>
          <input
            id="register-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-md bg-background border border-border px-3.5 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/40 transition-colors"
            placeholder="tu@email.com"
          />
        </div>

        {/* Password */}
        <div className="space-y-1.5">
          <label
            htmlFor="register-password"
            className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider"
          >
            Contraseña
          </label>
          <input
            id="register-password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-md bg-background border border-border px-3.5 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/40 transition-colors"
            placeholder="Mínimo 8 caracteres"
          />

          {/* Password Validation Checklist */}
          {password.length > 0 && (
            <div className="p-3 rounded-md bg-background border border-border text-[11px] space-y-1.5 text-muted-foreground animate-fade-in mt-2">
              <p className="font-medium text-foreground text-[11px] mb-1">Requisitos de contraseña:</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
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
            </div>
          )}
        </div>

        {/* Confirm Password */}
        <div className="space-y-1.5">
          <label
            htmlFor="register-confirm-password"
            className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider"
          >
            Repetir Contraseña
          </label>
          <input
            id="register-confirm-password"
            type="password"
            autoComplete="new-password"
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className={`w-full rounded-md bg-background border px-3.5 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 transition-colors ${
              confirmPassword.length > 0
                ? passwordsMatch
                  ? "border-primary/60 focus:ring-primary/40"
                  : "border-destructive/60 focus:ring-destructive/40"
                : "border-border focus:border-primary focus:ring-primary/40"
            }`}
            placeholder="Repite tu contraseña"
          />
          {confirmPassword.length > 0 && (
            <p className={`text-[11px] font-medium flex items-center gap-1 pt-0.5 ${passwordsMatch ? "text-primary" : "text-destructive"}`}>
              {passwordsMatch ? (
                <>
                  <Check className="h-3.5 w-3.5" /> Las contraseñas coinciden
                </>
              ) : (
                <>
                  <X className="h-3.5 w-3.5" /> Las contraseñas no coinciden
                </>
              )}
            </p>
          )}
        </div>

        {/* RGPD Privacy Policy Acceptance Checkbox */}
        <div className="pt-1">
          <label className="flex items-start gap-2.5 cursor-pointer group">
            <input
              type="checkbox"
              id="privacy-consent-checkbox"
              checked={privacyAccepted}
              onChange={(e) => setPrivacyAccepted(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-border bg-background text-primary focus:ring-primary cursor-pointer accent-primary"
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
              de ClubLab para vincular mi perfil y tratar mis datos deportivos (RGPD).
            </span>
          </label>
        </div>

        {/* Error */}
        {error && (
          <div className="rounded-md bg-destructive/10 border border-destructive/25 px-3.5 py-2.5 text-xs text-destructive">
            {error}
          </div>
        )}

        {/* Submit */}
        <button
          id="register-submit"
          type="submit"
          disabled={loading}
          className="w-full rounded-md bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-sm py-2.5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          {loading
            ? "Activando cuenta..."
            : tokenParam
            ? `Completar Registro en ${invitationOrg || "tu club"}`
            : "Crear cuenta"}
        </button>
      </form>

      <p className="mt-6 text-center text-xs text-muted-foreground">
        ¿Ya tienes cuenta?{" "}
        <Link
          href="/login"
          className="text-primary hover:underline font-medium transition-colors"
        >
          Inicia sesión
        </Link>
      </p>

      {/* Privacy Policy Modal */}
      <PrivacyPolicyModal
        isOpen={showPrivacyModal}
        onClose={() => setShowPrivacyModal(false)}
      />
    </div>
  );
}

export function RegisterForm() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-400">Cargando...</div>}>
      <RegisterFormContent />
    </Suspense>
  );
}
