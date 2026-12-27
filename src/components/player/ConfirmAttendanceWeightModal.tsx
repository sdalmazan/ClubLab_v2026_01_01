"use client";

import React, { useState } from "react";
import { X, Check, Scale, CalendarCheck } from "lucide-react";

interface ConfirmAttendanceWeightModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (weight: number) => void;
  initialWeight?: number | "";
  sessionId?: string | null;
}

export function ConfirmAttendanceWeightModal({
  isOpen,
  onClose,
  onSuccess,
  initialWeight = "",
  sessionId,
}: ConfirmAttendanceWeightModalProps) {
  const [weightKg, setWeightKg] = useState<number | "">(initialWeight || 75.0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!weightKg || Number(weightKg) <= 30 || Number(weightKg) >= 200) {
      setError("Por favor, introduce un peso válido (ej. 76.4 kg).");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const numWeight = Number(weightKg);
      const res = await fetch("/api/player/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weightKg: numWeight,
          sessionId: sessionId || null,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || "Error al registrar la asistencia y peso.");
        return;
      }

      const todayStr = data.date || new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date());
      localStorage.setItem(`cl_player_attendance_confirmed_${todayStr}`, JSON.stringify({
        weight: numWeight,
        confirmedAt: new Date().toISOString(),
      }));

      onSuccess(numWeight);
      onClose();
    } catch (err: any) {
      setError(err.message || "Error al registrar la asistencia");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-card w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-border shadow-2xl overflow-hidden p-5 space-y-4 mb-16 sm:mb-0 animate-in slide-in-from-bottom duration-200">
        <div className="flex items-center justify-between border-b border-border/50 pb-3">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-emerald-600 text-white font-bold text-xs">
              <CalendarCheck className="w-4 h-4" />
            </span>
            <div>
              <span className="text-[10px] font-extrabold text-emerald-500 uppercase tracking-wider block">
                Confirmar Asistencia
              </span>
              <h3 className="text-sm font-bold text-foreground">Registro de Peso Diario (kg)</h3>
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-muted-foreground hover:text-foreground">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="p-4 rounded-2xl bg-accent/40 border border-border/40 space-y-2">
            <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
              <Scale className="w-4 h-4 text-emerald-500" />
              Introduce tu Peso de Hoy (kg)
            </label>
            <div className="relative">
              <input
                type="number"
                step="0.1"
                min="40"
                max="160"
                required
                autoFocus
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value === "" ? "" : Number(e.target.value))}
                className="w-full p-3.5 rounded-xl bg-card border border-border text-base font-extrabold text-foreground focus:outline-none focus:border-emerald-500 pr-12"
                placeholder="Ej. 76.4"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">
                kg
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Confirmarás tu presencia en la plantilla para la sesión de hoy guardando tu pesaje diario.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-semibold">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-2xl shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {saving ? (
              <span>Guardando peso...</span>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>Confirmar Asistencia ({weightKg ? `${weightKg} kg` : ""})</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
