"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Key, CheckCircle2, AlertTriangle, ArrowLeft, ShieldCheck, Mail, Lock } from "lucide-react";
import Link from "next/link";

export function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isFirstLogin = searchParams.get("firstLogin") === "true";
  const urlEmail = searchParams.get("email") || "";
  const initialMode = searchParams.get("mode") === "otp" || !!urlEmail ? "otp" : "auto";

  const [mode, setMode] = useState<"session" | "otp">(initialMode === "otp" ? "otp" : "session");
  const [email, setEmail] = useState(urlEmail);
  const [otpCode, setOtpCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [hasActiveSession, setHasActiveSession] = useState(false);
  const [targetDestination, setTargetDestination] = useState<string>("/dashboard");

  useEffect(() => {
    const supabase = createClient();

    // Listen to Auth State Change (catches PASSWORD_RECOVERY and SIGNED_IN from URL hash)
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (session?.user) {
        setHasActiveSession(true);
        setMode("session");
        setError(null);

        let role = session.user.user_metadata?.role;
        if (!role) {
          const { data: orgRole } = await supabase
            .from("user_organization_roles")
            .select("role")
            .eq("user_id", session.user.id)
            .limit(1)
            .maybeSingle();
          role = orgRole?.role;
        }

        if (role === "player") {
          setTargetDestination("/player");
        } else {
          setTargetDestination("/dashboard");
        }
      }
      setCheckingSession(false);
    });

    // Check existing session
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (user) {
        setHasActiveSession(true);
        if (mode !== "otp") setMode("session");

        let role = user.user_metadata?.role;
        if (!role) {
          const { data: orgRole } = await supabase
            .from("user_organization_roles")
            .select("role")
            .eq("user_id", user.id)
            .limit(1)
            .maybeSingle();
          role = orgRole?.role;
        }

        if (role === "player") {
          setTargetDestination("/player");
        } else {
          setTargetDestination("/dashboard");
        }
      } else {
        // If no active session and urlEmail is present or mode is otp, switch to OTP mode
        if (urlEmail) {
          setMode("otp");
        }
      }
      setCheckingSession(false);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [urlEmail]);

  function navigateToDestination(dest: string) {
    window.location.href = dest;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSuccess(null);
    setError(null);

    if (newPassword.length < 8) {
      setError("La contraseña debe tener al menos 8 caracteres.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    setLoading(true);

    if (mode === "otp") {
      // 1. Submit via OTP endpoint
      try {
        const cleanEmail = email.trim().toLowerCase();
        const cleanOtp = otpCode.trim();

        if (!cleanEmail || !cleanEmail.includes("@")) {
          setError("Introduce un correo electrónico válido.");
          setLoading(false);
          return;
        }

        if (cleanOtp.length !== 6) {
          setError("Introduce el código de verificación de 6 dígitos que has recibido.");
          setLoading(false);
          return;
        }

        const res = await fetch("/api/auth/reset-password-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: cleanEmail,
            otpCode: cleanOtp,
            newPassword,
          }),
        });

        const data = await res.json();

        if (!res.ok || data.error) {
          setError(data.error || "No se pudo restablecer la contraseña.");
          setLoading(false);
          return;
        }

        setSuccess(data.message || "¡Contraseña actualizada con éxito! Redirigiéndote al inicio de sesión...");
        setNewPassword("");
        setConfirmPassword("");
        setOtpCode("");

        setTimeout(() => {
          navigateToDestination("/login?status=password-updated");
        }, 1500);
      } catch (err: any) {
        setError(err.message || "Error al procesar la solicitud.");
        setLoading(false);
      }
    } else {
      // 2. Submit via active Supabase session
      const supabase = createClient();
      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
        data: {
          must_change_password: false,
          is_temporary_password: false,
        },
      });

      if (updateError) {
        setError(updateError.message);
        setLoading(false);
      } else {
        setSuccess("¡Contraseña actualizada con éxito! Redirigiéndote a tu portal...");
        setNewPassword("");
        setConfirmPassword("");

        setTimeout(() => {
          navigateToDestination(targetDestination);
        }, 1000);
      }
    }
  }

  function handleSkip() {
    navigateToDestination(targetDestination);
  }

  if (checkingSession) {
    return (
      <div className="bg-card rounded-lg border border-border p-8 text-center text-slate-400">
        Verificando sesión de seguridad...
      </div>
    );
  }

  return (
    <div className="bg-card rounded-lg border border-border p-8 animate-fade-in">
      <div className="mb-6">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-medium mb-3">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>{isFirstLogin ? "Primer Inicio de Sesión" : "Seguridad de Cuenta"}</span>
        </div>
        <h2 className="text-xl font-bold text-white">
          {isFirstLogin ? "Personaliza tu contraseña" : "Restablecer tu contraseña"}
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          {isFirstLogin
            ? "Has accedido con una clave provisional. Te recomendamos definir tu contraseña definitiva a continuación."
            : mode === "otp"
            ? "Introduce tu correo, el código de 6 dígitos que has recibido y tu nueva contraseña."
            : "Escribe tu nueva contraseña de acceso a continuación."}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" id="reset-password-form">
        {/* OTP Mode Fields */}
        {mode === "otp" && (
          <>
            {/* Email */}
            <div className="space-y-1.5">
              <label
                htmlFor="reset-email"
                className="text-xs font-semibold text-slate-400 uppercase tracking-wider"
              >
                Correo electrónico
              </label>
              <div className="relative">
                <input
                  id="reset-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl bg-white/5 border border-white/10 pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500/50 transition-all"
                  placeholder="tu@email.com"
                />
                <Mail className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
              </div>
            </div>

            {/* 6-digit OTP Code */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="reset-otp"
                  className="text-xs font-semibold text-slate-400 uppercase tracking-wider"
                >
                  Código de 6 dígitos (OTP)
                </label>
                <Link
                  href="/forgot-password"
                  className="text-[11px] text-emerald-400 hover:underline"
                >
                  ¿Reenviar código?
                </Link>
              </div>
              <input
                id="reset-otp"
                type="text"
                required
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                className="w-full rounded-xl bg-white/5 border border-white/10 px-4 py-2.5 text-sm text-white font-mono tracking-widest placeholder-slate-600 text-center focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500/50 transition-all"
                placeholder="123456"
              />
            </div>
          </>
        )}

        {/* New Password */}
        <div className="space-y-1.5">
          <label
            htmlFor="reset-new-password"
            className="text-xs font-semibold text-slate-400 uppercase tracking-wider"
          >
            Nueva contraseña
          </label>
          <div className="relative">
            <input
              id="reset-new-password"
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-xl bg-white/5 border border-white/10 pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500/50 transition-all"
              placeholder="Mínimo 8 caracteres"
            />
            <Lock className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
          </div>
        </div>

        {/* Confirm Password */}
        <div className="space-y-1.5">
          <label
            htmlFor="reset-confirm-password"
            className="text-xs font-semibold text-slate-400 uppercase tracking-wider"
          >
            Confirmar nueva contraseña
          </label>
          <div className="relative">
            <input
              id="reset-confirm-password"
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-xl bg-white/5 border border-white/10 pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500/50 transition-all"
              placeholder="Repite tu nueva contraseña"
            />
            <Lock className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
          </div>
        </div>

        {/* Status messages */}
        {error && (
          <div className="rounded-xl bg-red-500/10 border border-red-500/20 px-4 py-3 text-sm text-red-400 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-4 py-3 text-sm text-emerald-400 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        {/* Submit */}
        <button
          id="reset-submit"
          type="submit"
          disabled={loading || !!success}
          className="w-full rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white font-semibold text-sm py-2.5 transition-all shadow-lg shadow-emerald-950/50 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
        >
          {loading ? "Guardando..." : "Guardar mi nueva contraseña"}
        </button>

        {isFirstLogin && !success && (
          <button
            type="button"
            onClick={handleSkip}
            className="w-full rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 font-medium text-xs py-2.5 transition-colors cursor-pointer"
          >
            Omitir por ahora y continuar al portal
          </button>
        )}

        {/* Switch mode option if user has no session */}
        {!hasActiveSession && !isFirstLogin && (
          <div className="pt-2 text-center">
            {mode === "session" ? (
              <button
                type="button"
                onClick={() => setMode("otp")}
                className="text-xs text-emerald-400 hover:underline cursor-pointer"
              >
                ¿Tienes un código de 6 dígitos? Restablecer con código OTP
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setMode("session")}
                className="text-xs text-slate-400 hover:underline cursor-pointer"
              >
                Cambiar a modo enlace directo
              </button>
            )}
          </div>
        )}
      </form>

      {!success && !isFirstLogin && (
        <div className="mt-6 flex justify-center">
          <Link
            href="/login"
            className="text-xs text-slate-500 hover:text-slate-300 transition-colors flex items-center gap-1.5"
          >
            <ArrowLeft className="h-3 w-3" />
            Volver a iniciar sesión
          </Link>
        </div>
      )}
    </div>
  );
}
