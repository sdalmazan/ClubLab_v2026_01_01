"use client";

import React from "react";
import { TrendingUp, Calendar } from "lucide-react";

interface WellnessEntry {
  date: string;
  sleep_quality?: number | null;
  fatigue?: number | null;
  mood?: number | null;
  muscle_soreness?: number | null;
  stress?: number | null;
}

interface PlayerTimelineProps {
  wellnessHistory?: WellnessEntry[];
  weeklyLoadAu?: number | null;
  weeklyLoadChangePercent?: number | null;
  isAvailable?: boolean;
  completedTasksCount?: number;
}

function computeReadinessScore(entry?: WellnessEntry | null): number | null {
  if (!entry) return null;
  const sleep = entry.sleep_quality ?? null;
  const mood = entry.mood ?? null;
  const fatigue = entry.fatigue ?? null;
  const soreness = entry.muscle_soreness ?? null;
  const parts: number[] = [];
  if (sleep != null) parts.push(sleep / 5);
  if (mood != null) parts.push(mood / 5);
  if (fatigue != null) parts.push((6 - fatigue) / 5);
  if (soreness != null) parts.push((6 - soreness) / 5);
  if (parts.length === 0) return null;
  return Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 100);
}

export function PlayerTimeline({
  wellnessHistory = [],
  weeklyLoadAu = null,
  weeklyLoadChangePercent = null,
  isAvailable = true,
  completedTasksCount = 0,
}: PlayerTimelineProps) {
  const todayMadrid = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date());
  const [y, m, d] = todayMadrid.split("-").map(Number);

  const last7Days = Array.from({ length: 7 }, (_, idx) => {
    const dt = new Date(Date.UTC(y, m - 1, d - (6 - idx)));
    const dateStr = dt.toISOString().split("T")[0];
    const dayLabel = idx === 6
      ? "Hoy"
      : dt.toLocaleDateString("es-ES", { weekday: "short", timeZone: "UTC" }).replace(".", "");
    const entry = wellnessHistory.find((w) => w.date === dateStr) || null;
    const score = computeReadinessScore(entry);
    return { dateStr, dayLabel, score };
  });

  const validScores = last7Days.map((x) => x.score).filter((s): s is number => s != null);
  const avgScore = validScores.length > 0
    ? Math.round(validScores.reduce((a, b) => a + b, 0) / validScores.length)
    : null;

  return (
    <div className="space-y-3">
      {/* Evolución 7 días reales */}
      <div className="rounded-lg border border-border bg-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-primary" />
            <h3 className="text-xs font-semibold text-foreground uppercase tracking-wider">
              Bienestar (Últimos 7 días)
            </h3>
          </div>
          {avgScore != null ? (
            <span className="text-[11px] font-mono tabular-nums text-primary bg-primary/10 px-2 py-0.5 rounded-md border border-primary/25">
              Media {avgScore}%
            </span>
          ) : (
            <span className="text-[10px] font-mono text-muted-foreground">Sin registros</span>
          )}
        </div>

        <div className="grid grid-cols-7 gap-2 pt-1 items-end h-28">
          {last7Days.map((day, i) => (
            <div key={day.dateStr} className="flex flex-col items-center gap-1.5 h-full justify-end">
              <span className="text-[10px] font-mono tabular-nums text-muted-foreground">
                {day.score != null ? `${day.score}%` : "—"}
              </span>
              <div className="w-full bg-background border border-border rounded-t-md h-20 flex items-end p-0.5">
                {day.score != null && (
                  <div
                    className={`w-full rounded-t-sm transition-all duration-300 ${
                      day.score >= 70 ? "bg-primary" : day.score >= 50 ? "bg-amber-400" : "bg-destructive"
                    }`}
                    style={{ height: `${Math.max(8, day.score)}%` }}
                  />
                )}
              </div>
              <span className={`text-[10px] capitalize ${i === 6 ? "text-foreground font-semibold" : "text-muted-foreground"}`}>
                {day.dayLabel}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Resumen de métricas reales */}
      <div className="rounded-lg border border-border bg-card p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-primary" />
          <h3 className="text-xs font-semibold text-foreground uppercase tracking-wider">
            Resumen Semanal
          </h3>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="p-3 rounded-md bg-background border border-border">
            <span className="text-[10px] text-muted-foreground uppercase tracking-wider block">Recuperación</span>
            <span className="text-sm font-mono font-semibold tabular-nums text-foreground mt-0.5 block">
              {avgScore != null ? `${avgScore}%` : "Sin datos"}
            </span>
          </div>

          <div className="p-3 rounded-md bg-background border border-border">
            <span className="text-[10px] text-muted-foreground uppercase tracking-wider block">Carga semanal</span>
            <span className="text-sm font-mono font-semibold tabular-nums text-foreground mt-0.5 block">
              {weeklyLoadAu != null ? `${weeklyLoadAu} AU` : "Sin datos"}
              {weeklyLoadChangePercent != null && (
                <span className="text-[10px] text-muted-foreground ml-1">
                  ({weeklyLoadChangePercent >= 0 ? `+${weeklyLoadChangePercent}` : weeklyLoadChangePercent}%)
                </span>
              )}
            </span>
          </div>

          <div className="p-3 rounded-md bg-background border border-border">
            <span className="text-[10px] text-muted-foreground uppercase tracking-wider block">Disponibilidad</span>
            <span className={`text-sm font-medium mt-0.5 block ${isAvailable ? "text-primary" : "text-amber-400"}`}>
              {isAvailable ? "Apto" : "Seguimiento médico"}
            </span>
          </div>

          <div className="p-3 rounded-md bg-background border border-border">
            <span className="text-[10px] text-muted-foreground uppercase tracking-wider block">Rutinas hechas</span>
            <span className="text-sm font-mono font-semibold tabular-nums text-foreground mt-0.5 block">
              {completedTasksCount}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
