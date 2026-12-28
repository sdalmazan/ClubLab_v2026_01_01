"use client";

import { useState, useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import { UniversalExplorer } from "@/components/analytics/UniversalExplorer";
import { PageHeader } from "@/components/ui/page-header";
import { Loader2 } from "lucide-react";

export default function ScoutingPage() {
  const [context, setContext] = useState<{
    userId: string;
    organizationId: string;
    activeSeasonName: string;
    userRole: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadContext() {
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) {
          const { data: orgRole } = await supabase
            .from("user_organization_roles")
            .select("organization_id, role")
            .eq("user_id", user.id)
            .limit(1)
            .maybeSingle();

          let resolvedRole = orgRole?.role;
          if (!resolvedRole) {
            const { data: pData } = await supabase
              .from("players")
              .select("id")
              .or(`user_id.eq.${user.id},email.ilike.${user.email}`)
              .limit(1)
              .maybeSingle();
            if (pData) resolvedRole = "player";
          }

          if (resolvedRole === "player") {
            window.location.href = "/player";
            return;
          }

          // Resolve active season dynamically from cookie + org seasons table
          let activeSeasonName = "";
          const cookieSeasonId =
            typeof document !== "undefined"
              ? document.cookie
                  .split("; ")
                  .find((row) => row.startsWith("cl_active_season_id="))
                  ?.split("=")[1]
              : undefined;

          if (orgRole?.organization_id) {
            const { data: seasons } = await supabase
              .from("seasons")
              .select("id, name")
              .eq("organization_id", orgRole.organization_id)
              .order("name", { ascending: false });

            if (seasons && seasons.length > 0) {
              const matched = cookieSeasonId
                ? seasons.find((s: any) => s.id === cookieSeasonId)
                : null;
              activeSeasonName = String(matched?.name || seasons[0].name || "");
            }
          }

          setContext({
            userId: user.id,
            organizationId: orgRole?.organization_id || "",
            activeSeasonName,
            userRole: resolvedRole || "coach",
          });
        }
      } catch (err) {
        console.error("Error cargando el contexto para Scouting:", err);
      } finally {
        setLoading(false);
      }
    }
    loadContext();
  }, []);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] text-muted-foreground space-y-2">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
        <span className="text-xs font-mono uppercase tracking-wider">
          Cargando Explorador Universal de Scouting...
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12 animate-fade-in text-white">
      <PageHeader
        title="Explorador Universal de Scouting & Análisis de Mercado"
        description="Filtra por posición, equipo o liga. Compara métricas avanzadas y genera radares de rendimiento."
      />

      {context?.organizationId ? (
        <UniversalExplorer
          userId={context.userId}
          organizationId={context.organizationId}
          activeSeasonName={context.activeSeasonName}
          userRole={context.userRole}
          defaultCompetition="Tercera Federación - Grupo 8"
        />
      ) : (
        <div className="rounded-xl border border-white/10 bg-slate-900 p-8 text-center text-xs text-slate-400">
          No se encontró ninguna organización activa asociada a tu cuenta.
        </div>
      )}
    </div>
  );
}
