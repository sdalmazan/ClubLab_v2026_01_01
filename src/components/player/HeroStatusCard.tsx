"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { CheckCircle, AlertTriangle, RefreshCw, Zap, LogOut, Settings } from "lucide-react";
import { ClubBranding } from "@/components/ui/ClubBranding";

interface HeroStatusCardProps {
  playerName: string;
  status: "GOOD" | "READY" | "RECOVER" | "ATTENTION" | "PENDING";
  message: string;
  clubLogoUrl?: string | null;
  clubName?: string | null;
  onOpenSettings?: () => void;
}

export function HeroStatusCard({
  playerName,
  status,
  message,
  clubLogoUrl,
  clubName,
  onOpenSettings,
}: HeroStatusCardProps) {
  const router = useRouter();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch (e) {
      console.error("Error signing out:", e);
    } finally {
      router.push("/login");
      router.refresh();
    }
  };

  const statusConfig: Record<string, { label: string; badgeBg: string; icon: any; glowColor: string }> = {
    PREPARADO: {
      label: "PREPARADO",
      badgeBg: "bg-emerald-500/10 border-emerald-500/30 text-emerald-400",
      icon: CheckCircle,
      glowColor: "from-emerald-500/20 via-transparent to-transparent",
    },
    GOOD: {
      label: "PREPARADO",
      badgeBg: "bg-emerald-500/10 border-emerald-500/30 text-emerald-400",
      icon: CheckCircle,
      glowColor: "from-emerald-500/20 via-transparent to-transparent",
    },
    READY: {
      label: "PREPARADO",
      badgeBg: "bg-emerald-500/10 border-emerald-500/30 text-emerald-400",
      icon: CheckCircle,
      glowColor: "from-emerald-500/20 via-transparent to-transparent",
    },
    FATIGADO: {
      label: "FATIGADO",
      badgeBg: "bg-amber-500/10 border-amber-500/30 text-amber-400",
      icon: AlertTriangle,
      glowColor: "from-amber-500/20 via-transparent to-transparent",
    },
    RECOVER: {
      label: "FATIGADO",
      badgeBg: "bg-amber-500/10 border-amber-500/30 text-amber-400",
      icon: AlertTriangle,
      glowColor: "from-amber-500/20 via-transparent to-transparent",
    },
    ATTENTION: {
      label: "FATIGADO",
      badgeBg: "bg-rose-500/10 border-rose-500/30 text-rose-400",
      icon: AlertTriangle,
      glowColor: "from-rose-500/20 via-transparent to-transparent",
    },
    READAPTACIÓN: {
      label: "READAPTACIÓN",
      badgeBg: "bg-sky-500/10 border-sky-500/30 text-sky-400",
      icon: Zap,
      glowColor: "from-sky-500/20 via-transparent to-transparent",
    },
    RECUPERACIÓN: {
      label: "RECUPERACIÓN",
      badgeBg: "bg-rose-500/10 border-rose-500/30 text-rose-400",
      icon: RefreshCw,
      glowColor: "from-rose-500/20 via-transparent to-transparent",
    },
    PENDING: {
      label: "PENDIENTE",
      badgeBg: "bg-amber-500/10 border-amber-500/30 text-amber-400",
      icon: RefreshCw,
      glowColor: "from-amber-500/20 via-transparent to-transparent",
    },
  };

  const config = statusConfig[status] || statusConfig.PREPARADO;
  const Icon = config.icon;

  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <ClubBranding logoUrl={clubLogoUrl} clubName={clubName} size="md" />
            <div className="min-w-0">
              <p className="text-[10px] font-mono uppercase tracking-wider text-primary">
                Tu estado de hoy
              </p>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-foreground truncate">
                Hola, {playerName}
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border ${config.badgeBg} font-mono font-bold text-[10px] uppercase tracking-wider shrink-0`}>
              <Icon className="w-3.5 h-3.5" />
              <span>{config.label}</span>
            </div>

            {onOpenSettings && (
              <button
                onClick={onOpenSettings}
                className="p-2 rounded-lg bg-background hover:bg-muted border border-border text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
                title="Ajustes y datos del perfil"
              >
                <Settings className="w-4 h-4" />
              </button>
            )}

            <button
              onClick={handleLogout}
              disabled={isLoggingOut}
              className="p-2 rounded-lg bg-background hover:bg-rose-500/10 border border-border hover:border-rose-500/30 text-muted-foreground hover:text-rose-400 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
              title="Cerrar sesión"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        <p className="text-xs sm:text-sm text-foreground/90 leading-relaxed bg-muted/40 rounded-lg p-3 border border-border">
          {message}
        </p>
      </div>
    </div>
  );
}
