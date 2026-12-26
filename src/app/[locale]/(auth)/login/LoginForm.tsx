"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get("redirectTo") ?? "/dashboard";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const supabase = createClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      setError("Credenciales incorrectas. Revisa tu email y contraseña.");
      setLoading(false);
      return;
    }

    const user = data.user;
    const mustChange = Boolean(
      user?.user_metadata?.must_change_password ||
      user?.user_metadata?.is_temporary_password
    );

    if (mustChange) {
      window.location.href = "/reset-password?firstLogin=true";
      return;
    }

    // Role-based destination if redirectTo wasn't explicitly customized
    if (!searchParams.get("redirectTo")) {
      let role = user?.user_metadata?.role;
      if (!role && user) {
        const { data: orgRole } = await supabase
          .from("user_organization_roles")
          .select("role")
          .eq("user_id", user.id)
          .limit(1)
          .maybeSingle();
        role = orgRole?.role;
      }
      const dest = role === "player" ? "/player" : "/dashboard";
      window.location.href = dest;
    } else {
      window.location.href = redirectTo;
    }
  }

  return (
    <div className="bg-card rounded-lg border border-border p-6 sm:p-8 animate-fade-in">
      <div className="mb-6">
        <h2 className="text-lg font-semibold text-foreground tracking-tight">Iniciar sesión</h2>
        <p className="text-xs text-muted-foreground mt-1">
          Accede al entorno de gestión y análisis de tu club
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" id="login-form">
        {/* Email */}
        <div className="space-y-1.5">
          <label
            htmlFor="login-email"
            className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider"
          >
            Correo electrónico
          </label>
          <input
            id="login-email"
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
          <div className="flex items-center justify-between">
            <label
              htmlFor="login-password"
              className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider"
            >
              Contraseña
            </label>
            <Link
              href="/forgot-password"
              className="text-xs text-primary hover:underline transition-colors"
            >
              ¿Olvidaste tu contraseña?
            </Link>
          </div>
          <input
            id="login-password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-md bg-background border border-border px-3.5 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/40 transition-colors"
            placeholder="••••••••"
          />
        </div>

        {/* Error message */}
        {error && (
          <div className="rounded-md bg-destructive/10 border border-destructive/25 px-3.5 py-2.5 text-xs text-destructive">
            {error}
          </div>
        )}

        {/* Submit */}
        <button
          id="login-submit"
          type="submit"
          disabled={loading}
          className="w-full rounded-md bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-sm py-2.5 transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
        >
          {loading ? "Accediendo..." : "Iniciar sesión"}
        </button>
      </form>

      <p className="mt-6 text-center text-xs text-muted-foreground">
        ¿No tienes cuenta?{" "}
        <Link
          href="/register"
          className="text-primary hover:underline font-medium transition-colors"
        >
          Regístrate
        </Link>
      </p>
    </div>
  );
}
