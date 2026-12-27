"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { PlayerBottomNav } from "@/components/player/PlayerBottomNav";
import { PlayerTimeline } from "@/components/player/PlayerTimeline";
import { ConfidentialInjuryModal } from "@/components/player/ConfidentialInjuryModal";
import { Activity, ShieldCheck, HeartPulse, Sparkles, Plus, Lock, Clock, Check } from "lucide-react";

export default function PlayerStatusPage() {
  const [loading, setLoading] = useState(true);
  const [injuryModalOpen, setInjuryModalOpen] = useState(false);
  const [activeSlot, setActiveSlot] = useState<any | null>(null);
  const [meData, setMeData] = useState<any | null>(null);

  const [weightInput, setWeightInput] = useState("");
  const [savingWeight, setSavingWeight] = useState(false);
  const [weightFeedback, setWeightFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [meRes, slotsRes] = await Promise.all([
        fetch("/api/player/me"),
        fetch("/api/physio/slots"),
      ]);
      const me = await meRes.json().catch(() => null);
      const slots = await slotsRes.json().catch(() => null);
      if (meRes.ok && me) {
        setMeData(me);
        if (me.player?.weight_kg != null && !weightInput) {
          setWeightInput(String(me.player.weight_kg));
        }
      }
      if (slots?.slots && Array.isArray(slots.slots) && slots.slots.length > 0) {
        setActiveSlot(slots.slots[0]);
      } else {
        setActiveSlot(null);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    setWeightFeedback(null);
    const numWeight = Number(weightInput);
    if (!Number.isFinite(numWeight) || numWeight <= 30 || numWeight >= 200) {
      setWeightFeedback({ type: "error", text: "Introduce un peso válido entre 30 y 200 kg." });
      return;
    }

    setSavingWeight(true);
    try {
      const res = await fetch("/api/player/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weightKg: numWeight,
          sessionId: meData?.todaySession?.is_match ? null : (meData?.todaySession?.id || null),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setWeightFeedback({ type: "error", text: data.error || "No se pudo guardar el peso." });
        return;
      }
      setWeightFeedback({
        type: "ok",
        text: `Peso registrado (${numWeight} kg) y asistencia confirmada.`,
      });
      loadData();
    } catch {
      setWeightFeedback({ type: "error", text: "Error de conexión al guardar el peso." });
    } finally {
      setSavingWeight(false);
    }
  };

  const injuries: any[] = meData?.injuries || [];
  const activeInjuries = injuries.filter((i) => i.status === "active" || i.status === "readaptation");
  const isAvailable = activeInjuries.length === 0;
  const loads = meData?.loads || {};
  const gpsSummary = meData?.gpsSummary || null;
  const latestTest = meData?.latestTest || null;
  const completedTasksCount = (meData?.tasks || []).filter((t: any) => t.status === "completed").length +
    (meData?.recommendations || []).filter((r: any) => r.is_completed).length;

  return (
    <div className="min-h-screen bg-background text-foreground pb-24 px-4 py-6 max-w-lg mx-auto space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <span className="text-[10px] font-mono text-muted-foreground uppercase tracking-wider">
            Cargas, Métricas y Salud
          </span>
          <h1 className="text-xl font-semibold text-foreground tracking-tight">
            Estado Físico
          </h1>
        </div>
        <div className="p-2.5 bg-card border border-border text-primary rounded-lg">
          <Activity className="w-5 h-5" />
        </div>
      </div>

      {/* Consulta de fisio abierta */}
      {activeSlot && (
        <div className="p-4 rounded-lg bg-card border border-primary/30 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-primary">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" />
              <span className="text-xs font-semibold uppercase tracking-wider">Consulta de Fisio Abierta</span>
            </div>
            <span className="text-[10px] font-mono tabular-nums text-foreground bg-secondary px-2 py-0.5 rounded-md border border-border">
              {activeSlot.startTime}h
            </span>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Hay turnos disponibles ({activeSlot.startTime}–{activeSlot.endTime}h). Solicita tu franja desde tu pantalla de inicio.
          </p>
          <Link
            href="/player"
            className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-md bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-xs transition-colors"
          >
            <HeartPulse className="w-3.5 h-3.5" />
            <span>Ir a solicitar turno de fisio</span>
          </Link>
        </div>
      )}

      {/* Registro de peso y asistencia real */}
      <div className="p-4 rounded-lg bg-card border border-border space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-foreground">
            <Clock className="w-4 h-4 text-primary" />
            <span className="text-xs font-semibold uppercase tracking-wider">Confirmación de Asistencia y Pesaje</span>
          </div>
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed">
          Introduce tu peso actual para actualizar tu ficha y confirmar tu asistencia de hoy.
        </p>

        <form onSubmit={handleSaveWeight} className="flex items-center gap-2">
          <div className="relative flex-1">
            <input
              type="number"
              step="0.1"
              min="30"
              max="200"
              required
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              placeholder="Ej. 74.5"
              className="w-full text-xs rounded-md bg-background border border-border px-3 py-2 text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary font-mono tabular-nums pr-9"
            />
            <span className="absolute right-3 top-2 text-xs text-muted-foreground font-mono">kg</span>
          </div>
          <button
            type="submit"
            disabled={savingWeight}
            className="px-4 py-2 rounded-md bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-xs transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            {savingWeight ? "Guardando..." : "Confirmar"}
          </button>
        </form>

        {weightFeedback && (
          <div
            className={`p-2.5 rounded-md text-xs flex items-center gap-1.5 border ${
              weightFeedback.type === "ok"
                ? "bg-primary/10 border-primary/25 text-primary"
                : "bg-destructive/10 border-destructive/25 text-destructive"
            }`}
          >
            {weightFeedback.type === "ok" && <Check className="w-3.5 h-3.5 shrink-0" />}
            <span>{weightFeedback.text}</span>
          </div>
        )}
      </div>

      {/* Grid de indicadores reales */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="p-3.5 rounded-lg bg-card border border-border space-y-1">
          <div className="flex items-center gap-1.5 text-muted-foreground">
            <HeartPulse className="w-3.5 h-3.5 text-primary" />
            <span className="text-[10px] font-medium uppercase tracking-wider">Carga ACWR</span>
          </div>
          <p className="text-base font-mono font-semibold tabular-nums text-foreground">
            {loading ? "—" : loads.latestAcwr != null ? loads.latestAcwr.toFixed(2) : "Sin datos"}
          </p>
          <span className="text-[11px] text-muted-foreground">
            {loads.latestAcwr != null
              ? loads.latestAcwr >= 0.8 && loads.latestAcwr <= 1.3
                ? "Rango óptimo"
                : "Vigilar carga"
              : "Requiere sesiones registradas"}
          </span>
        </div>

        {gpsSummary ? (
          <div className="p-3.5 rounded-lg bg-card border border-border space-y-1">
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <Activity className="w-3.5 h-3.5 text-primary" />
              <span className="text-[10px] font-medium uppercase tracking-wider">Distancia GPS</span>
            </div>
            <p className="text-base font-mono font-semibold tabular-nums text-foreground">
              {gpsSummary.avgDistanceKm} km
            </p>
            <span className="text-[11px] text-muted-foreground font-mono tabular-nums">
              {gpsSummary.sessionCount} sesiones · máx {gpsSummary.maxSpeedKmh} km/h
            </span>
          </div>
        ) : (
          <div className="p-3.5 rounded-lg bg-card border border-border space-y-1">
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <Clock className="w-3.5 h-3.5 text-primary" />
              <span className="text-[10px] font-medium uppercase tracking-wider">Horas (30d)</span>
            </div>
            <p className="text-base font-mono font-semibold tabular-nums text-foreground">
              {loading ? "—" : `${loads.monthlySessionHours ?? 0} h`}
            </p>
            <span className="text-[11px] text-muted-foreground font-mono tabular-nums">
              {loads.monthlySessionCount ?? 0} sesiones con RPE
            </span>
          </div>
        )}

        <div className="p-3.5 rounded-lg bg-card border border-border space-y-1">
          <div className="flex items-center gap-1.5 text-muted-foreground">
            <Sparkles className="w-3.5 h-3.5 text-primary" />
            <span className="text-[10px] font-medium uppercase tracking-wider">Último Test</span>
          </div>
          <p className="text-base font-mono font-semibold tabular-nums text-foreground">
            {loading
              ? "—"
              : latestTest
                ? `${latestTest.value} ${latestTest.physical_tests?.unit || ""}`.trim()
                : "Sin datos"}
          </p>
          <span className="text-[11px] text-muted-foreground truncate block">
            {latestTest?.physical_tests?.name || "Sin tests registrados"}
          </span>
        </div>

        <div className="p-3.5 rounded-lg bg-card border border-border space-y-1">
          <div className="flex items-center gap-1.5 text-muted-foreground">
            <ShieldCheck className="w-3.5 h-3.5 text-primary" />
            <span className="text-[10px] font-medium uppercase tracking-wider">Disponibilidad</span>
          </div>
          <p className={`text-base font-semibold ${isAvailable ? "text-primary" : "text-amber-400"}`}>
            {loading ? "—" : isAvailable ? "Apto" : "Baja / Readapt."}
          </p>
          <span className="text-[11px] text-muted-foreground">
            {isAvailable ? "Sin lesiones activas" : `${activeInjuries.length} registro(s) activo(s)`}
          </span>
        </div>
      </div>

      {/* Evolución semanal real */}
      <PlayerTimeline
        wellnessHistory={meData?.wellnessHistory || []}
        weeklyLoadAu={loads.weeklyLoadAu ?? null}
        weeklyLoadChangePercent={loads.weeklyLoadChangePercent ?? null}
        isAvailable={isAvailable}
        completedTasksCount={completedTasksCount}
      />

      {/* Histórico real de lesiones */}
      <div className="rounded-lg border border-border bg-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HeartPulse className="w-4 h-4 text-primary" />
            <h3 className="text-xs font-semibold text-foreground uppercase tracking-wider">
              Histórico de Lesiones
            </h3>
          </div>
          <button
            onClick={() => setInjuryModalOpen(true)}
            className="py-1.5 px-2.5 bg-secondary hover:bg-secondary/80 text-foreground border border-border font-medium text-xs rounded-md flex items-center gap-1 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Añadir</span>
          </button>
        </div>

        {injuries.length === 0 ? (
          <p className="text-xs text-muted-foreground py-3 text-center">
            No tienes lesiones ni molestias registradas.
          </p>
        ) : (
          <div className="divide-y divide-border">
            {injuries.map((inj) => (
              <div key={inj.id} className="py-2.5 space-y-1 text-xs first:pt-1 last:pb-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-foreground">{inj.injury_type}</span>
                  {inj.is_confidential && (
                    <span className="text-[10px] font-medium text-muted-foreground bg-secondary px-2 py-0.5 rounded-md flex items-center gap-1 border border-border shrink-0">
                      <Lock className="w-2.5 h-2.5" />
                      Confidencial
                    </span>
                  )}
                </div>
                <div className="flex justify-between text-[11px] text-muted-foreground">
                  <span>{inj.body_part} · {inj.occurred_date}</span>
                  <span className={inj.status === "healed" ? "text-primary" : "text-amber-400"}>
                    {inj.status === "healed"
                      ? "Alta"
                      : inj.status === "readaptation"
                        ? "Readaptación"
                        : "Activa"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfidentialInjuryModal
        isOpen={injuryModalOpen}
        onClose={() => setInjuryModalOpen(false)}
        onSubmitSuccess={() => {
          setInjuryModalOpen(false);
          loadData();
        }}
      />

      <PlayerBottomNav />
    </div>
  );
}
