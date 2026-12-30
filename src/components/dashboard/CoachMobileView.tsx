"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  CalendarDays,
  Users,
  HeartPulse,
  Activity,
  CheckCircle2,
  AlertTriangle,
  ChevronRight,
  Plus,
  Clock,
  Send,
  UserCheck,
  History,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getSessionCheckinCheckoutWindow } from "@/services/playerTemporalStateService";

const PlayerDailyCheckDetailModal = dynamic(
  () => import("@/components/dashboard/PlayerDailyCheckDetailModal").then((m) => m.PlayerDailyCheckDetailModal),
  { ssr: false }
);
const TeamCheckinHistoryModal = dynamic(
  () => import("@/components/dashboard/TeamCheckinHistoryModal").then((m) => m.TeamCheckinHistoryModal),
  { ssr: false }
);

interface CoachMobileViewProps {
  clubName: string;
  userRole: string;
  totalPlayers: number;
  availableCount: number;
  injuredCount: number;
  readaptCount: number;
  fatiguedCount: number;
  availabilityRate: number;
  completedCheckinsCount: number;
  checkinPct: number;
  pendingCheckinCount: number;
  completedCheckoutsCount: number;
  checkoutPct: number;
  pendingCheckoutCount: number;
  todaySession: any;
  weekSessions: any[];
  alertsList: any[];
  injuredList: any[];
  players: any[];
}

export function CoachMobileView({
  clubName,
  userRole,
  totalPlayers,
  availableCount,
  injuredCount,
  readaptCount,
  fatiguedCount,
  availabilityRate,
  completedCheckinsCount,
  checkinPct,
  pendingCheckinCount,
  completedCheckoutsCount,
  checkoutPct,
  pendingCheckoutCount,
  todaySession,
  weekSessions,
  alertsList,
  injuredList,
  players,
}: CoachMobileViewProps) {
  const [activeTab, setActiveTab] = useState<"today" | "checkin" | "squad" | "medical">("today");
  const [attendanceModalOpen, setAttendanceModalOpen] = useState(false);
  const [attendanceState, setAttendanceState] = useState<Record<string, "present" | "absent" | "injured" | "late">>(() => {
    const map: Record<string, "present" | "absent" | "injured" | "late"> = {};
    const existing = todaySession?.session_attendance || [];
    for (const row of existing) {
      if (row?.player_id && row?.status) {
        map[row.player_id] = row.status;
      }
    }
    return map;
  });
  const [savingAttendance, setSavingAttendance] = useState(false);
  const [attendanceFeedback, setAttendanceFeedback] = useState<string | null>(null);
  const [selectedDetailPlayer, setSelectedDetailPlayer] = useState<any | null>(null);
  const [isTeamHistoryOpen, setIsTeamHistoryOpen] = useState(false);

  const windowInfo = getSessionCheckinCheckoutWindow(todaySession, new Date());

  // Helper role label
  const roleLabel =
    userRole === "head_coach"
      ? "Primer Entrenador"
      : userRole === "assistant_coach"
      ? "Segundo Entrenador"
      : userRole === "physical_coach"
      ? "Preparador Físico"
      : userRole === "medical_director"
      ? "Director Médico"
      : userRole === "physio"
      ? "Fisioterapeuta"
      : "Cuerpo Técnico";

  const handleToggleAttendance = (playerId: string, status: "present" | "absent" | "injured" | "late") => {
    setAttendanceState((prev) => ({
      ...prev,
      [playerId]: prev[playerId] === status ? "present" : status,
    }));
  };

  const getShareWhatsAppText = () => {
    if (!todaySession) return `Entrenamiento ${clubName}: Sin sesión programada hoy.`;
    const title = todaySession.title || "Sesión de Entrenamiento";
    const notes = todaySession.notes ? `\n📌 Indicaciones: ${todaySession.notes}` : "";
    return encodeURIComponent(
      `${clubName.toUpperCase()} — CONVOCATORIA DE HOY\n` +
      `Fecha: ${new Date().toLocaleDateString("es-ES")}\n` +
      `Plan: ${title}${todaySession.notes ? `\nIndicaciones: ${todaySession.notes}` : ""}`
    );
  };

  return (
    <div className="md:hidden space-y-4 pb-20 animate-fade-in font-sans">
      {/* ── MOBILE HEADER BANNER ── */}
      <div className="rounded-lg bg-card border border-border overflow-hidden">
        <div className="p-4 flex items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" />
              <span className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">
                Hub Entrenador
              </span>
            </div>
            <h1 className="text-lg font-semibold text-foreground tracking-tight truncate">{clubName}</h1>
            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
              <span className="truncate">{roleLabel}</span>
              <span>·</span>
              <span className="text-primary font-mono tabular-nums">{availabilityRate}% lista</span>
            </p>
          </div>

          <div className="flex flex-col items-end gap-1 shrink-0">
            <Link
              href="/training/new"
              className="flex items-center gap-1 bg-primary text-primary-foreground px-3 py-1.5 rounded-md font-medium text-xs transition-opacity hover:opacity-90"
            >
              <Plus className="size-3.5" />
              <span>Sesión</span>
            </Link>
            <span className="text-[10px] font-mono tabular-nums text-muted-foreground">
              {totalPlayers} jugadores
            </span>
          </div>
        </div>

        {/* Quick KPI Strip */}
        <div className="grid grid-cols-4 border-t border-border divide-x divide-border text-center bg-background/40">
          <div className="py-2.5 px-1">
            <span className="block text-sm font-mono font-semibold tabular-nums text-foreground">{availableCount}</span>
            <span className="text-[9px] font-medium uppercase tracking-wider text-primary">Listos</span>
          </div>
          <div className="py-2.5 px-1">
            <span className="block text-sm font-mono font-semibold tabular-nums text-foreground">{injuredCount + readaptCount}</span>
            <span className="text-[9px] font-medium uppercase tracking-wider text-amber-400">Bajas</span>
          </div>
          <div className="py-2.5 px-1">
            <span className="block text-sm font-mono font-semibold tabular-nums text-foreground">{fatiguedCount}</span>
            <span className="text-[9px] font-medium uppercase tracking-wider text-muted-foreground">Fatiga</span>
          </div>
          <div className="py-2.5 px-1">
            <span className="block text-sm font-mono font-semibold tabular-nums text-foreground">{completedCheckinsCount}/{totalPlayers}</span>
            <span className="text-[9px] font-medium uppercase tracking-wider text-muted-foreground">Check-in</span>
          </div>
        </div>
      </div>

      {/* ── MOBILE NAVIGATION SEGMENT TABS ── */}
      <div className="grid grid-cols-4 gap-1 p-1 bg-muted border border-border rounded-lg">
        <button
          onClick={() => setActiveTab("today")}
          className={cn(
            "py-2 rounded-md text-[11px] font-medium transition-colors text-center flex items-center justify-center gap-1 cursor-pointer",
            activeTab === "today"
              ? "bg-card text-foreground border border-border"
              : "text-muted-foreground hover:text-foreground border border-transparent"
          )}
        >
          <CalendarDays className="size-3.5" />
          <span>Hoy</span>
        </button>

        <button
          onClick={() => setActiveTab("checkin")}
          className={cn(
            "py-2 rounded-md text-[11px] font-medium transition-colors text-center flex items-center justify-center gap-1 cursor-pointer",
            activeTab === "checkin"
              ? "bg-card text-foreground border border-border"
              : "text-muted-foreground hover:text-foreground border border-transparent"
          )}
        >
          <Activity className="size-3.5" />
          <span>Control</span>
          {pendingCheckinCount > 0 && (
            <span className="text-[9px] font-mono tabular-nums px-1 rounded bg-amber-500/20 text-amber-400">
              {pendingCheckinCount}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab("squad")}
          className={cn(
            "py-2 rounded-md text-[11px] font-medium transition-colors text-center flex items-center justify-center gap-1 cursor-pointer",
            activeTab === "squad"
              ? "bg-card text-foreground border border-border"
              : "text-muted-foreground hover:text-foreground border border-transparent"
          )}
        >
          <Users className="size-3.5" />
          <span>Plantilla</span>
        </button>

        <button
          onClick={() => setActiveTab("medical")}
          className={cn(
            "py-2 rounded-md text-[11px] font-medium transition-colors text-center flex items-center justify-center gap-1 cursor-pointer",
            activeTab === "medical"
              ? "bg-card text-foreground border border-border"
              : "text-muted-foreground hover:text-foreground border border-transparent"
          )}
        >
          <HeartPulse className="size-3.5" />
          <span>Médico</span>
          {injuredCount > 0 && (
            <span className="text-[9px] font-mono tabular-nums px-1 rounded bg-destructive/20 text-destructive">
              {injuredCount}
            </span>
          )}
        </button>
      </div>

      {/* ── TAB CONTENT 1: HOY (TODAY) ── */}
      {activeTab === "today" && (
        <div className="space-y-3">
          {/* Today's Main Card */}
          <div className="bg-card border border-border rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <div className="flex items-center gap-1.5 font-medium">
                <Clock className="size-3.5 text-primary" />
                <span>
                  {new Date().toLocaleDateString("es-ES", {
                    weekday: "long",
                    day: "numeric",
                    month: "short",
                  })}
                </span>
              </div>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-medium uppercase tracking-wider bg-secondary text-foreground border border-border">
                {todaySession ? todaySession.session_type : "Descanso"}
              </span>
            </div>

            {todaySession ? (
              <div className="space-y-3 pt-1">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">{todaySession.title || "Sesión de Hoy"}</h3>
                  {todaySession.notes && (
                    <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{todaySession.notes}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-border">
                  <button
                    onClick={() => setAttendanceModalOpen(true)}
                    className="flex-1 flex items-center justify-center gap-1.5 bg-primary hover:opacity-90 text-primary-foreground py-2 rounded-md font-medium text-xs transition-opacity cursor-pointer"
                  >
                    <UserCheck className="size-3.5" />
                    <span>Pasar Lista</span>
                  </button>

                  <a
                    href={`https://wa.me/?text=${getShareWhatsAppText()}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center p-2 bg-secondary hover:bg-secondary/80 text-foreground rounded-md border border-border transition-colors"
                    title="Compartir Convocatoria por WhatsApp"
                  >
                    <Send className="size-4" />
                  </a>
                </div>
              </div>
            ) : (
              <div className="py-4 text-center space-y-3">
                <p className="text-xs text-muted-foreground">Sin sesión agendada para el día de hoy.</p>
                <Link
                  href="/training/new"
                  className="inline-flex items-center gap-1.5 bg-secondary text-foreground border border-border px-4 py-2 rounded-md text-xs font-medium hover:bg-secondary/80 transition-colors"
                >
                  <Plus className="size-3.5" />
                  <span>Crear Sesión para Hoy</span>
                </Link>
              </div>
            )}
          </div>

          {/* Quick Actions Grid */}
          <div className="grid grid-cols-2 gap-2.5">
            <Link
              href="/training"
              className="bg-card border border-border hover:border-foreground/20 rounded-lg p-3 flex items-center gap-2.5 transition-colors"
            >
              <div className="p-2 rounded-md bg-secondary text-primary shrink-0">
                <CalendarDays className="size-4" />
              </div>
              <div className="overflow-hidden">
                <span className="block text-xs font-medium text-foreground truncate">Calendario</span>
                <span className="text-[10px] text-muted-foreground block truncate">Microciclo semanal</span>
              </div>
            </Link>

            <Link
              href="/performance/monitoring"
              className="bg-card border border-border hover:border-foreground/20 rounded-lg p-3 flex items-center gap-2.5 transition-colors"
            >
              <div className="p-2 rounded-md bg-secondary text-foreground shrink-0">
                <Activity className="size-4" />
              </div>
              <div className="overflow-hidden">
                <span className="block text-xs font-medium text-foreground truncate">Cargas & RPE</span>
                <span className="text-[10px] text-muted-foreground block truncate">Monitorización RPE</span>
              </div>
            </Link>

            <Link
              href="/players"
              className="bg-card border border-border hover:border-foreground/20 rounded-lg p-3 flex items-center gap-2.5 transition-colors"
            >
              <div className="p-2 rounded-md bg-secondary text-foreground shrink-0">
                <Users className="size-4" />
              </div>
              <div className="overflow-hidden">
                <span className="block text-xs font-medium text-foreground truncate">Plantilla</span>
                <span className="text-[10px] text-muted-foreground block truncate">Fichas de futbolistas</span>
              </div>
            </Link>

            <Link
              href="/injuries"
              className="bg-card border border-border hover:border-foreground/20 rounded-lg p-3 flex items-center gap-2.5 transition-colors"
            >
              <div className="p-2 rounded-md bg-secondary text-amber-400 shrink-0">
                <HeartPulse className="size-4" />
              </div>
              <div className="overflow-hidden">
                <span className="block text-xs font-medium text-foreground truncate">Enfermería</span>
                <span className="text-[10px] text-muted-foreground block truncate">Bajas y readaptación</span>
              </div>
            </Link>
          </div>

          {/* Active Alerts */}
          {alertsList.length > 0 && (
            <div className="bg-card border border-amber-500/25 rounded-lg p-4 space-y-2">
              <div className="flex items-center gap-2 text-amber-400 text-[11px] font-semibold uppercase tracking-wider">
                <AlertTriangle className="size-3.5 shrink-0" />
                <span>Novedades del Día</span>
              </div>
              <div className="divide-y divide-border">
                {alertsList.slice(0, 3).map((a) => (
                  <div key={a.id} className="text-xs text-foreground flex items-center justify-between gap-2 py-2 first:pt-1 last:pb-0">
                    <span>{a.message}</span>
                    <ChevronRight className="size-3 text-muted-foreground shrink-0" />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Week sessions schedule */}
          <div className="bg-card border border-border rounded-lg overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Planificación Semanal
              </span>
              <Link href="/training" className="text-[11px] text-primary font-medium hover:underline">
                Ver todo
              </Link>
            </div>

            <div className="divide-y divide-border">
              {weekSessions.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-4">Sin entrenamientos planificados esta semana.</p>
              ) : (
                weekSessions.map((s) => {
                  const sDate = new Date(s.date + "T00:00:00");
                  const dayName = sDate.toLocaleDateString("es-ES", { weekday: "short" });
                  const dayNum = sDate.getDate();
                  const isToday = s.date === new Date().toISOString().split("T")[0];

                  return (
                    <Link
                      key={s.id}
                      href={`/training/${s.id}`}
                      className={cn(
                        "flex items-center justify-between px-4 py-2.5 text-xs transition-colors",
                        isToday
                          ? "bg-primary/5 text-foreground"
                          : "text-foreground hover:bg-white/[0.03]"
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 text-center shrink-0">
                          <span className="block text-[9px] uppercase font-medium text-muted-foreground">{dayName}</span>
                          <span className={cn("text-xs font-mono font-semibold tabular-nums", isToday ? "text-primary" : "text-foreground")}>{dayNum}</span>
                        </div>
                        <span className="font-medium line-clamp-1">{s.title || "Sesión"}</span>
                      </div>
                      <ChevronRight className="size-3.5 text-muted-foreground shrink-0" />
                    </Link>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── TAB CONTENT 2: CHECKIN (CONTROL DE ASISTENCIA & SALUD) ── */}
      {activeTab === "checkin" && (
        <div className="space-y-3">
          <div className="bg-card border border-border rounded-lg p-4 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Monitoreo Diario</h3>
                <p className="text-[11px] text-muted-foreground">Pre-entreno (Wellness) y Post-entreno (RPE)</p>
              </div>
              <button
                onClick={() => setIsTeamHistoryOpen(true)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 bg-secondary text-foreground border border-border rounded-md text-xs font-medium shrink-0 cursor-pointer hover:bg-secondary/80"
              >
                <History className="size-3.5" />
                <span>Histórico</span>
              </button>
            </div>

            {/* Check-in Wellness Status */}
            <div className="space-y-2 pb-3 border-b border-border">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Check-in Pre-Entreno
                </span>
                <span className="text-xs font-mono tabular-nums text-foreground">
                  {completedCheckinsCount}/{totalPlayers} ({checkinPct}%)
                </span>
              </div>
              <div className="w-full bg-muted rounded-full h-1 overflow-hidden">
                <div className="bg-primary h-full transition-all duration-300" style={{ width: `${checkinPct}%` }} />
              </div>
              <p className="text-[11px] text-muted-foreground">
                {windowInfo.checkinStatus === "open"
                  ? (pendingCheckinCount === 0
                    ? "Todos los jugadores al día con su estado físico."
                    : `${pendingCheckinCount} futbolistas pendientes de enviar el cuestionario.`)
                  : windowInfo.checkinStatus === "not_open"
                  ? `Check-in no abierto aún (Apertura a las ${windowInfo.checkinOpensAtLabel}).`
                  : windowInfo.checkinStatus === "closed"
                  ? `Check-in cerrado (${completedCheckinsCount} registros completados).`
                  : "Sin sesión activa hoy."}
              </p>
            </div>

            {/* Check-out RPE Status */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Check-out Post-Entreno (RPE)
                </span>
                <span className="text-xs font-mono tabular-nums text-foreground">
                  {completedCheckoutsCount}/{totalPlayers} ({checkoutPct}%)
                </span>
              </div>
              <div className="w-full bg-muted rounded-full h-1 overflow-hidden">
                <div className="bg-foreground/70 h-full transition-all duration-300" style={{ width: `${checkoutPct}%` }} />
              </div>
              <p className="text-[11px] text-muted-foreground">
                {windowInfo.checkoutStatus === "open"
                  ? (pendingCheckoutCount === 0
                    ? "Valoración de RPE registrada por toda la plantilla."
                    : `${pendingCheckoutCount} futbolistas faltan por enviar el RPE.`)
                  : windowInfo.checkoutStatus === "not_open"
                  ? "Check-out no disponible aún (se habilitará tras el entrenamiento)."
                  : windowInfo.checkoutStatus === "closed"
                  ? `Check-out cerrado (${completedCheckoutsCount} valoraciones registradas).`
                  : "Sin sesión activa hoy."}
              </p>
            </div>

            {/* Per-player breakdown list */}
            <div className="space-y-2 pt-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">
                Respuestas de hoy
              </span>
              <div className="divide-y divide-border bg-background/50 rounded-md border border-border overflow-hidden">
                {players.map((p: any) => {
                  const w = p.latest_wellness;
                  const r = p.latest_rpe;
                  const hasCheckin = !!w;
                  const hasCheckout = !!r;
                  const jersey = p.membership?.jersey_number ?? p.jersey_number ?? null;
                  const pName = p.sporting_name || `${p.first_name || ""} ${p.last_name || ""}`.trim() || "Jugador";

                    return (
                      <div
                        key={p.id}
                        onClick={() => {
                          const playerSessions = (weekSessions || [])
                            .filter((s: any) => s.session_type !== "rest" && !s.title?.toLowerCase().includes("descanso"))
                            .map((s: any) => {
                              const sAtt = (s.session_attendance || []).find((att: any) => att.player_id === p.id);
                              const sRpe = (s.rpe_entries || []).find((rpe: any) => rpe.player_id === p.id);
                              const sCheckout = sAtt?.rpe != null
                                ? { rpe: sAtt.rpe, notes: sAtt.notes, status: sAtt.status }
                                : sRpe?.rpe != null
                                ? { rpe: sRpe.rpe, notes: sRpe.notes }
                                : null;

                              return {
                                id: s.id,
                                title: s.title || "Sesión de Entrenamiento",
                                date: s.date,
                                session_type: s.session_type,
                                checkin: p.latest_wellness,
                                checkout: sCheckout,
                              };
                            });

                          setSelectedDetailPlayer({
                            id: p.id,
                            name: pName,
                            jerseyNumber: jersey,
                            checkin: w,
                            checkout: r,
                            sessions: playerSessions,
                          });
                        }}
                        className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs cursor-pointer hover:bg-white/[0.03] transition-colors"
                      >
                      <div className="flex items-center gap-2 min-w-0">
                        {jersey != null && (
                          <span className="text-[10px] font-mono tabular-nums text-muted-foreground w-5 shrink-0 text-right">#{jersey}</span>
                        )}
                        <span className={`font-medium truncate ${hasCheckin ? "text-foreground" : "text-muted-foreground"}`}>
                          {pName}
                        </span>
                        {!hasCheckin && (
                          windowInfo.checkinStatus === "open" ? (
                            <span className="text-[9px] font-medium text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20 shrink-0">
                              Pend.
                            </span>
                          ) : windowInfo.checkinStatus === "not_open" ? (
                            <span className="text-[9px] font-medium text-muted-foreground bg-secondary px-1.5 py-0.5 rounded border border-border shrink-0">
                              No abierto
                            </span>
                          ) : (
                            <span className="text-[9px] font-medium text-muted-foreground bg-background px-1.5 py-0.5 rounded border border-border shrink-0">
                              Cerrado
                            </span>
                          )
                        )}
                      </div>

                      {hasCheckin ? (
                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`text-[10px] font-mono tabular-nums ${(w?.fatigue ?? 0) >= 4 ? "text-destructive font-medium" : "text-primary"}`}>
                            F:{w?.fatigue ?? "–"}/5
                          </span>
                          {w?.has_discomfort && (
                            <span className="inline-flex items-center gap-0.5 text-[9px] font-medium text-destructive bg-destructive/10 px-1.5 py-0.5 rounded">
                              <AlertTriangle className="size-2.5" />
                              {w.discomfort_body_part}
                            </span>
                          )}
                          {hasCheckout ? (
                            <span className="text-[9px] font-mono tabular-nums text-foreground bg-secondary px-1.5 py-0.5 rounded border border-border">
                              RPE {r.rpe}
                            </span>
                          ) : (
                            <span className="text-[9px] font-mono text-muted-foreground/60">RPE —</span>
                          )}
                          <ChevronRight className="size-3.5 text-muted-foreground" />
                        </div>
                      ) : (
                        <div className="flex items-center gap-1 shrink-0 text-[10px] text-muted-foreground">
                          <span>Ver</span>
                          <ChevronRight className="size-3.5" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <Link
              href="/performance/monitoring"
              className="w-full flex items-center justify-center gap-2 bg-primary text-primary-foreground py-2 rounded-md text-xs font-medium hover:opacity-90 transition-opacity"
            >
              <Activity className="size-3.5" />
              <span>Ver Gráficas y Cargas Individuales</span>
            </Link>
          </div>
        </div>
      )}

      {/* ── TAB CONTENT 3: SQUAD (PLANTILLA) ── */}
      {activeTab === "squad" && (
        <div className="space-y-3">
          <div className="bg-card border border-border rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">Estado de Disponibilidad</h3>
              <span className="text-xs font-mono tabular-nums text-muted-foreground">{players.length} jugadores</span>
            </div>

            <div className="divide-y divide-border">
              {players.length === 0 ? (
                <p className="text-xs text-muted-foreground py-3 text-center">Cargando futbolistas...</p>
              ) : (
                players.slice(0, 15).map((p: any) => {
                  const isInjured = p.active_injury?.status === "active";
                  const isReadapt = p.active_injury?.status === "readaptation";
                  const isFatigued = p.physical_status === "yellow";

                  return (
                    <div key={p.id} className="py-2.5 flex items-center justify-between text-xs">
                      <div className="space-y-0.5">
                        <span className="font-medium text-foreground block">
                          {p.first_name} {p.last_name}
                        </span>
                        <span className="text-[10px] text-muted-foreground font-mono">
                          {p.position || "Jugador"} {p.number ? `(#${p.number})` : ""}
                        </span>
                      </div>

                      <div>
                        {isInjured ? (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-destructive/10 text-destructive border border-destructive/20">
                            Baja Médica
                          </span>
                        ) : isReadapt ? (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20">
                            Readaptación
                          </span>
                        ) : isFatigued ? (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20">
                            Carga Alta
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-primary/10 text-primary border border-primary/25">
                            Disponible
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <Link
              href="/players"
              className="w-full flex items-center justify-center gap-1.5 bg-secondary text-foreground border border-border py-2 rounded-md text-xs font-medium hover:bg-secondary/80 transition-colors mt-2"
            >
              <span>Ver Plantilla Completa</span>
              <ChevronRight className="size-3.5" />
            </Link>
          </div>
        </div>
      )}

      {/* ── TAB CONTENT 4: MEDICAL (ENFERMERÍA & BAJAS) ── */}
      {activeTab === "medical" && (
        <div className="space-y-3">
          <div className="bg-card border border-border rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-destructive font-semibold text-xs uppercase tracking-wider">
                <HeartPulse className="size-4" />
                <span>Parte Médico Activo</span>
              </div>
              <span className="text-xs font-mono tabular-nums text-muted-foreground">{injuredList.length} lesionados</span>
            </div>

            {injuredList.length === 0 ? (
              <div className="py-6 text-center space-y-2">
                <CheckCircle2 className="size-7 text-primary mx-auto" />
                <p className="text-xs font-medium text-foreground">Plantilla 100% disponible</p>
                <p className="text-[11px] text-muted-foreground">No hay partes de baja ni readaptaciones en curso.</p>
              </div>
            ) : (
              <div className="divide-y divide-border border border-border rounded-md overflow-hidden bg-background/40">
                {injuredList.map((p: any) => (
                  <div
                    key={p.id}
                    className="p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-foreground">
                        {p.first_name} {p.last_name}
                      </span>
                      <span
                        className={cn(
                          "px-2 py-0.5 rounded-md text-[10px] font-medium border",
                          p.active_injury?.status === "readaptation"
                            ? "bg-amber-500/10 text-amber-400 border-amber-500/20"
                            : "bg-destructive/10 text-destructive border-destructive/20"
                        )}
                      >
                        {p.active_injury?.status === "readaptation" ? "Readaptación" : "Baja Médica"}
                      </span>
                    </div>

                    <div className="text-[11px] text-muted-foreground flex items-center justify-between">
                      <span>{p.active_injury?.body_part || "Enfermería"}</span>
                      {p.active_injury?.expected_return && (
                        <span className="font-mono tabular-nums">Alta est.: {p.active_injury.expected_return}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <Link
              href="/injuries"
              className="w-full flex items-center justify-center gap-1.5 bg-primary text-primary-foreground py-2 rounded-md text-xs font-medium hover:opacity-90 transition-opacity"
            >
              <span>Gestión de Enfermería</span>
            </Link>
          </div>
        </div>
      )}

      {/* ── QUICK ATTENDANCE MODAL (PASAR LISTA MÓVIL) ── */}
      {attendanceModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-card border border-border w-full max-w-lg rounded-t-xl sm:rounded-lg p-4 space-y-4 max-h-[85vh] flex flex-col animate-in slide-in-from-bottom duration-200">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Control de Asistencia</h3>
                <p className="text-[11px] text-muted-foreground">Marca la presencia del equipo en 1 toque</p>
              </div>
              <button
                onClick={() => setAttendanceModalOpen(false)}
                className="text-muted-foreground hover:text-foreground px-2 py-1 rounded-md hover:bg-white/[0.04] cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto pr-1 divide-y divide-border">
              {players.map((p: any) => {
                const currentStatus = attendanceState[p.id] || "present";

                return (
                  <div key={p.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-foreground truncate max-w-[140px]">
                      {p.first_name} {p.last_name}
                    </span>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => handleToggleAttendance(p.id, "present")}
                        className={cn(
                          "px-2.5 py-1 rounded-md text-[10px] font-medium transition-colors cursor-pointer",
                          currentStatus === "present"
                            ? "bg-primary text-primary-foreground"
                            : "bg-secondary text-muted-foreground hover:text-foreground"
                        )}
                      >
                        Presente
                      </button>

                      <button
                        onClick={() => handleToggleAttendance(p.id, "absent")}
                        className={cn(
                          "px-2.5 py-1 rounded-md text-[10px] font-medium transition-colors cursor-pointer",
                          currentStatus === "absent"
                            ? "bg-destructive text-destructive-foreground"
                            : "bg-secondary text-muted-foreground hover:text-foreground"
                        )}
                      >
                        Falta
                      </button>

                      <button
                        onClick={() => handleToggleAttendance(p.id, "late")}
                        className={cn(
                          "px-2.5 py-1 rounded-md text-[10px] font-medium transition-colors cursor-pointer",
                          currentStatus === "late"
                            ? "bg-amber-500 text-zinc-950"
                            : "bg-secondary text-muted-foreground hover:text-foreground"
                        )}
                      >
                        Retraso
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {attendanceFeedback && (
              <div className="text-[11px] font-mono text-primary bg-primary/10 border border-primary/25 rounded-md px-3 py-1.5">
                {attendanceFeedback}
              </div>
            )}

            <div className="pt-2 border-t border-border flex items-center gap-2">
              <button
                type="button"
                disabled={savingAttendance || !todaySession?.id}
                onClick={async () => {
                  if (!todaySession?.id) return;
                  setSavingAttendance(true);
                  setAttendanceFeedback(null);
                  try {
                    const attendancePayload = players.map((p: any) => ({
                      player_id: p.id,
                      status: attendanceState[p.id] || "present",
                    }));
                    const res = await fetch(`/api/training/sessions/${todaySession.id}`, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ attendance: attendancePayload }),
                    });
                    if (res.ok) {
                      setAttendanceFeedback("Asistencia guardada");
                      setTimeout(() => {
                        setAttendanceFeedback(null);
                        setAttendanceModalOpen(false);
                      }, 700);
                    } else {
                      setAttendanceFeedback("No se pudo guardar la asistencia");
                    }
                  } catch {
                    setAttendanceFeedback("Error de red al guardar asistencia");
                  } finally {
                    setSavingAttendance(false);
                  }
                }}
                className="w-full bg-primary text-primary-foreground py-2 rounded-md font-medium text-xs hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
              >
                {savingAttendance ? "Guardando..." : "Guardar Registro de Asistencia"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Daily Check-in & Check-out Detail Modal */}
      <PlayerDailyCheckDetailModal
        isOpen={!!selectedDetailPlayer}
        onClose={() => setSelectedDetailPlayer(null)}
        player={selectedDetailPlayer}
      />

      {/* Team Check-in & Check-out History Modal */}
      <TeamCheckinHistoryModal
        isOpen={isTeamHistoryOpen}
        onClose={() => setIsTeamHistoryOpen(false)}
        players={players}
        sessions={weekSessions || []}
        onSelectPlayer={(player, sessId) => {
          setIsTeamHistoryOpen(false);
          const pName = player.sporting_name || `${player.first_name || ""} ${player.last_name || ""}`.trim() || "Jugador";
          const jersey = player.membership?.jersey_number ?? player.jersey_number ?? null;
          const playerSessions = (weekSessions || []).map((s: any) => {
            const sAtt = (s.session_attendance || []).find((att: any) => att.player_id === player.id);
            const sRpe = (s.rpe_entries || []).find((rpe: any) => rpe.player_id === player.id);
            const sWellness = (s.wellness_checkins || []).find((cw: any) => cw.player_id === player.id) || player.latest_wellness;
            const sCheckout = sAtt?.rpe != null
              ? { rpe: sAtt.rpe, notes: sAtt.notes, status: sAtt.status }
              : sRpe?.rpe != null
              ? { rpe: sRpe.rpe, notes: sRpe.notes }
              : null;

            return {
              id: s.id,
              title: s.title || "Sesión de Entrenamiento",
              date: s.date,
              session_type: s.session_type,
              checkin: sWellness,
              checkout: sCheckout,
            };
          });

          setSelectedDetailPlayer({
            id: player.id,
            name: pName,
            jerseyNumber: jersey,
            checkin: player.latest_wellness,
            checkout: player.latest_rpe,
            sessions: playerSessions,
          });
        }}
      />
    </div>
  );
}
