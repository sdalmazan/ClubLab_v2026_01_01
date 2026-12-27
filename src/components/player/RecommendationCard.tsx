"use client";

import React, { useState } from "react";
import { ShieldCheck, Dumbbell, Zap, RefreshCw, Activity, ArrowRight, Check, Clock } from "lucide-react";
import { PlayerRecommendation } from "@/types";

interface RecommendationCardProps {
  recommendation: PlayerRecommendation;
  onComplete?: () => Promise<void> | void;
}

export function RecommendationCard({
  recommendation,
  onComplete,
}: RecommendationCardProps) {
  const [completed, setCompleted] = useState(Boolean(recommendation.is_completed));
  const [saving, setSaving] = useState(false);

  const categoryConfig = {
    fuerza: { label: "Fuerza", icon: Dumbbell, color: "text-foreground bg-secondary border-border" },
    prevencion: { label: "Prevención", icon: ShieldCheck, color: "text-primary bg-primary/10 border-primary/25" },
    activacion: { label: "Activación", icon: Zap, color: "text-amber-400 bg-amber-500/10 border-amber-500/20" },
    movilidad: { label: "Movilidad", icon: Activity, color: "text-foreground bg-secondary border-border" },
    recuperacion: { label: "Recuperación", icon: RefreshCw, color: "text-foreground bg-secondary border-border" },
  };

  const cat = categoryConfig[recommendation.category] || categoryConfig.prevencion;
  const Icon = cat.icon;

  const handleStart = async () => {
    setSaving(true);
    try {
      if (onComplete) {
        await onComplete();
      } else {
        await fetch("/api/player/recommendations", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: "recommendation", id: recommendation.id, completed: true }),
        });
      }
      setCompleted(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-lg border border-border bg-card p-4 relative overflow-hidden flex flex-col justify-between transition-colors hover:border-foreground/20">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className={`flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-[11px] font-medium ${cat.color}`}>
            <Icon className="w-3 h-3" />
            <span>{cat.label}</span>
          </div>

          {recommendation.estimated_minutes && (
            <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-muted-foreground bg-background px-2 py-0.5 rounded-md border border-border">
              <Clock className="w-3 h-3" />
              {recommendation.estimated_minutes} min
            </span>
          )}
        </div>

        <h3 className="text-sm font-semibold text-foreground leading-snug">
          {recommendation.title}
        </h3>

        <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
          {recommendation.description}
        </p>

        {recommendation.reason_context && (
          <div className="mt-3 p-3 rounded-md bg-background border border-border text-xs text-muted-foreground">
            <span className="font-medium text-foreground block mb-0.5">Contexto</span>
            <span>{recommendation.reason_context}</span>
          </div>
        )}
      </div>

      <div className="mt-4 pt-3 border-t border-border">
        {completed ? (
          <div className="py-2 px-3 bg-primary/10 text-primary font-medium text-xs rounded-md flex items-center justify-center gap-1.5 border border-primary/25">
            <Check className="w-3.5 h-3.5" />
            <span>Rutina completada</span>
          </div>
        ) : (
          <button
            onClick={handleStart}
            disabled={saving}
            className="w-full py-2 px-3 bg-primary text-primary-foreground font-medium text-xs rounded-md flex items-center justify-center gap-1.5 hover:bg-primary/90 transition-colors cursor-pointer disabled:opacity-50"
          >
            <span>{saving ? "Guardando..." : "Marcar completada"}</span>
            {!saving && <ArrowRight className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>
    </div>
  );
}
