"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Mail, CheckCircle2, AlertTriangle, ArrowLeft } from "lucide-react";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sentEmail, setSentEmail] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSuccess(null);
    setError(null);
    setLoading(true);

    const normalizedEmail = email.trim().toLowerCase();

    try {
      // 1. Trigger Supabase Auth Reset Link
      const supabase = createClient();
      await supabase.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo: `${location.origin}/api/auth/callback?next=/reset-password`,
      }).catch((err) => console.warn("Supabase resetPasswordForEmail notice:", err));

      // 2. Also send guaranteed 6-digit OTP code via our verified SMTP transporter
      const otpRes = await fetch("/api/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: normalizedEmail,
          channel: "email",
          purpose: "password_reset",
          recipientName: "Usuario",
        }),
      });

      const otpData = await otpRes.json();

      if (!otpRes.ok && otpData.error && !otpData.error.includes("espera")) {
        console.warn("OTP send notice:", otpData.error);
      }

      setSentEmail(normalizedEmail);
      setSuccess("¡Instrucciones enviadas! Revisa tu bandeja de entrada (y la carpeta de SPAM). Puedes usar el enlace del correo o el código de 6 dígitos.");
    } catch (err: any) {
      setError(err.message || "Error al procesar la solicitud de recuperación.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="bg-card rounded-lg border border-border p-8 animate-fade-in">
      <div className="mb-6">
        <h2 className="text-xl font-bold text-white">Recuperar contraseña</h2>
        <p className="text-sm text-slate-400 mt-1">
          Escribe tu correo y te enviaremos el enlace y el código de verificación para restablecer tu contraseña.
        </p>
      </div>

      {!sentEmail ? (
        <form onSubmit={handleSubmit} className="space-y-4" id="forgot-password-form">
          {/* Email */}
          <div className="space-y-1.5">
            <label
              htmlFor="forgot-email"
              className="text-xs font-semibold text-slate-400 uppercase tracking-wider"
            >
              Correo electrónico
            </label>
            <div className="relative">
              <input
                id="forgot-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl bg-white/5 border border-white/10 pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500/50 transition-all"
                placeholder="tu@email.com"
              />
              <Mail className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
            </div>
          </div>

          {/* Status messages */}
          {error && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/20 px-4 py-3 text-sm text-red-400 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Submit */}
          <button
            id="forgot-submit"
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white font-semibold text-sm py-2.5 transition-all shadow-lg shadow-emerald-950/50 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {loading ? "Enviando código y enlace..." : "Enviar instrucciones de recuperación"}
          </button>
        </form>
      ) : (
        <div className="space-y-5 animate-fade-in">
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-4 text-sm text-emerald-400 space-y-2">
            <div className="flex items-center gap-2 font-bold">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
              <span>Correo enviado a {sentEmail}</span>
            </div>
            <p className="text-xs text-emerald-300/90 leading-relaxed">
              Hemos enviado un correo con el <strong>enlace directo de acceso</strong> y un <strong>código de 6 dígitos</strong>.
            </p>
          </div>

          <div className="space-y-3 pt-2">
            <Link
              href={`/reset-password?email=${encodeURIComponent(sentEmail)}`}
              className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm py-3 flex items-center justify-center gap-2 transition-all shadow-lg shadow-emerald-950/50 cursor-pointer"
            >
              <span>Introducir código de 6 dígitos o restablecer &rarr;</span>
            </Link>

            <button
              onClick={() => { setSentEmail(null); setSuccess(null); }}
              className="w-full text-center text-xs text-slate-400 hover:text-slate-200 py-1 transition-colors cursor-pointer"
            >
              ¿No recibiste el correo? Probar con otro email
            </button>
          </div>
        </div>
      )}

      <div className="mt-6 flex justify-center">
        <Link
          href="/login"
          className="text-xs text-slate-500 hover:text-slate-300 transition-colors flex items-center gap-1.5"
        >
          <ArrowLeft className="h-3 w-3" />
          Volver a iniciar sesión
        </Link>
      </div>
    </div>
  );
}
