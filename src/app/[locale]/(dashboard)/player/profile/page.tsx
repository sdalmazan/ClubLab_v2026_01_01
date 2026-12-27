"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PlayerBottomNav } from "@/components/player/PlayerBottomNav";
import { ProfileCompletionBar } from "@/components/player/ProfileCompletionBar";
import { PlayerProfileEditModal } from "@/components/player/PlayerProfileEditModal";
import { User, Dumbbell, Activity, ChevronRight, Lock, Edit3, LogOut } from "lucide-react";
import { calculatePlayerProfileCompletion } from "@/services/playerExperienceService";

const POSITION_LABELS: Record<string, string> = {
  goalkeeper: "Portero",
  right_back: "Lateral Derecho",
  left_back: "Lateral Izquierdo",
  center_back: "Central",
  right_center_back: "Central Derecho",
  left_center_back: "Central Izquierdo",
  defensive_midfielder: "Mediocentro Defensivo",
  central_midfielder: "Mediocentro",
  playmaker_midfielder: "Mediocentro",
  attacking_midfielder: "Mediapunta",
  left_winger: "Extremo Izquierdo",
  right_winger: "Extremo Derecho",
  striker: "Delantero",
};

const FOOT_LABELS: Record<string, string> = {
  right: "Diestro",
  left: "Zurdo",
  both: "Ambidiestro",
};

function computeAge(dob?: string | null): number | null {
  if (!dob) return null;
  const birth = new Date(`${dob}T00:00:00`);
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
  return age >= 0 ? age : null;
}

export default function PlayerProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [player, setPlayer] = useState<any | null>(null);
  const [clubName, setClubName] = useState("ClubLab");
  const [hasInjuriesRecord, setHasInjuriesRecord] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [focusedField, setFocusedField] = useState<string | undefined>();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const loadProfile = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/player/me");
      const data = await res.json();
      if (res.ok && data) {
        if (data.club?.name) setClubName(data.club.name);
        setPlayer(data.player || null);
        setHasInjuriesRecord(
          (Array.isArray(data.injuries) && data.injuries.length > 0) ||
          Boolean(typeof window !== "undefined" && localStorage.getItem("cl_player_injury_history_done"))
        );
      }
    } catch (err) {
      console.error("Error loading profile:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, []);

  const handleOpenEdit = (fieldKey?: string) => {
    setFocusedField(fieldKey);
    setEditModalOpen(true);
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch (e) {
      console.error("Error al cerrar sesión:", e);
    } finally {
      router.push("/login");
      router.refresh();
    }
  };

  const { percentage, missingFields } = calculatePlayerProfileCompletion(player, hasInjuriesRecord);
  const displayName = player?.sporting_name || `${player?.first_name || ""} ${player?.last_name || ""}`.trim() || "Mi Perfil";
  const initials = `${player?.first_name?.[0] || ""}${player?.last_name?.[0] || ""}`.toUpperCase() || "CL";
  const age = computeAge(player?.date_of_birth);
  const primaryPos = player?.positions?.[0] ? (POSITION_LABELS[player.positions[0]] || player.positions[0]) : "Sin definir";
  const footLabel = player?.dominant_foot ? (FOOT_LABELS[player.dominant_foot] || player.dominant_foot) : "Sin definir";

  return (
    <div className="min-h-screen bg-background text-foreground pb-32 px-4 py-6 max-w-lg mx-auto space-y-4">
      {/* Header Profile */}
      <div className="rounded-lg border border-border bg-card p-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-14 h-14 rounded-lg bg-secondary border border-border text-foreground font-mono font-semibold text-lg flex items-center justify-center shrink-0 overflow-hidden">
            {player?.avatar_url ? (
              <img src={player.avatar_url} alt={displayName} className="w-full h-full object-cover" />
            ) : (
              initials
            )}
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-mono text-muted-foreground uppercase tracking-wider block">
              Perfil del Jugador
            </span>
            <h1 className="text-lg font-semibold text-foreground tracking-tight truncate">
              {loading ? "Cargando..." : displayName}
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5 truncate font-mono tabular-nums">
              {clubName}
              {player?.jersey_number != null ? ` · #${player.jersey_number}` : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => handleOpenEdit()}
            className="p-2.5 bg-primary hover:bg-primary/90 text-primary-foreground rounded-md transition-colors cursor-pointer"
            title="Editar Mi Perfil"
          >
            <Edit3 className="w-4 h-4" />
          </button>
          <button
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="p-2.5 bg-destructive/10 hover:bg-destructive/20 text-destructive rounded-md border border-destructive/25 transition-colors cursor-pointer disabled:opacity-50"
            title="Cerrar Sesión"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Completitud del perfil */}
      {!loading && player && (
        <ProfileCompletionBar
          percentage={percentage}
          missingFields={missingFields}
          onCompleteField={(key) => handleOpenEdit(key)}
        />
      )}

      {/* Privacy Center */}
      <Link
        href="/player/profile/privacy"
        className="rounded-lg border border-border bg-card p-4 flex items-center justify-between group hover:border-foreground/20 transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-secondary text-primary rounded-md border border-border">
            <Lock className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-medium text-foreground">Privacidad y Consentimientos</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Gestiona consentimientos RGPD, exportación y eliminación de datos.
            </p>
          </div>
        </div>
        <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-foreground transition-colors" />
      </Link>

      {/* Datos reales */}
      {!loading && !player ? (
        <div className="rounded-lg border border-border bg-card p-6 text-center text-xs text-muted-foreground">
          No se encontró una ficha de jugador vinculada a tu cuenta en {clubName}.
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-lg border border-border bg-card p-4 space-y-3">
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-primary" />
              <h3 className="text-xs font-semibold text-foreground uppercase tracking-wider">
                Datos Personales
              </h3>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-3 rounded-md bg-background border border-border">
                <span className="text-[11px] text-muted-foreground block">Nacimiento</span>
                <span className="font-mono font-medium text-foreground tabular-nums">
                  {player?.date_of_birth
                    ? `${player.date_of_birth.slice(0, 4)}${age != null ? ` (${age} años)` : ""}`
                    : "Sin definir"}
                </span>
              </div>
              <div className="p-3 rounded-md bg-background border border-border">
                <span className="text-[11px] text-muted-foreground block">Nacionalidad</span>
                <span className="font-medium text-foreground">{player?.nationality || "Sin definir"}</span>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-card p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-primary" />
              <h3 className="text-xs font-semibold text-foreground uppercase tracking-wider">
                Datos Físicos
              </h3>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-3 rounded-md bg-background border border-border">
                <span className="text-[11px] text-muted-foreground block">Altura</span>
                <span className="font-mono font-medium text-foreground tabular-nums">
                  {player?.height_cm != null ? `${player.height_cm} cm` : "Sin definir"}
                </span>
              </div>
              <div className="p-3 rounded-md bg-background border border-border">
                <span className="text-[11px] text-muted-foreground block">Peso</span>
                <span className="font-mono font-medium text-foreground tabular-nums">
                  {player?.weight_kg != null ? `${player.weight_kg} kg` : "Sin definir"}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-card p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Dumbbell className="w-4 h-4 text-primary" />
              <h3 className="text-xs font-semibold text-foreground uppercase tracking-wider">
                Datos Deportivos
              </h3>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-3 rounded-md bg-background border border-border">
                <span className="text-[11px] text-muted-foreground block">Posición</span>
                <span className="font-medium text-foreground">{primaryPos}</span>
              </div>
              <div className="p-3 rounded-md bg-background border border-border">
                <span className="text-[11px] text-muted-foreground block">Pie Dominante</span>
                <span className="font-medium text-foreground">{footLabel}</span>
              </div>
            </div>
          </div>

          <button
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="w-full py-3 px-4 rounded-md bg-destructive/10 hover:bg-destructive/20 border border-destructive/25 text-destructive font-medium text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
          >
            <LogOut className="w-4 h-4" />
            <span>{isLoggingOut ? "Cerrando sesión..." : "Cerrar sesión"}</span>
          </button>
        </div>
      )}

      <PlayerProfileEditModal
        isOpen={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        initialFieldFocus={focusedField}
        onSaved={() => {
          setEditModalOpen(false);
          loadProfile();
        }}
      />

      <PlayerBottomNav />
    </div>
  );
}
