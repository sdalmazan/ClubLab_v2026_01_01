"use client";

import React, { useState, useEffect } from "react";
import { PlayerBottomNav } from "@/components/player/PlayerBottomNav";
import { RecommendationCard } from "@/components/player/RecommendationCard";
import { PlayerRecommendation } from "@/types";
import { ShieldCheck, Check, Dumbbell } from "lucide-react";

export default function PlayerRecommendationsPage() {
  const [filter, setFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [recommendations, setRecommendations] = useState<PlayerRecommendation[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/player/me");
      const data = await res.json();
      if (res.ok && data) {
        setRecommendations(Array.isArray(data.recommendations) ? data.recommendations : []);
        setTasks(Array.isArray(data.tasks) ? data.tasks : []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredRecs = recommendations.filter((r) =>
    filter === "all" ? true : r.category === filter
  );

  const handleToggleTask = async (taskId: string, nextCompleted: boolean) => {
    const res = await fetch("/api/player/recommendations", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "task", id: taskId, completed: nextCompleted }),
    });
    if (res.ok) {
      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId ? { ...t, status: nextCompleted ? "completed" : "assigned" } : t
        )
      );
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground pb-24 px-4 py-6 max-w-lg mx-auto space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <span className="text-[10px] font-mono text-muted-foreground uppercase tracking-wider">
            Cuerpo Técnico y Médico
          </span>
          <h1 className="text-xl font-semibold text-foreground tracking-tight">
            Recomendaciones y Tareas
          </h1>
        </div>
        <div className="p-2.5 bg-card border border-border text-primary rounded-lg">
          <ShieldCheck className="w-5 h-5" />
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {[
          { key: "all", label: "Todas" },
          { key: "prevencion", label: "Prevención" },
          { key: "activacion", label: "Activación" },
          { key: "recuperacion", label: "Recuperación" },
          { key: "fuerza", label: "Fuerza" },
        ].map((item) => (
          <button
            key={item.key}
            onClick={() => setFilter(item.key)}
            className={`py-1.5 px-3 rounded-md font-medium text-xs whitespace-nowrap transition-colors border cursor-pointer ${
              filter === item.key
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-card hover:bg-secondary border-border text-muted-foreground"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Recomendaciones reales */}
      {loading ? (
        <div className="p-6 text-center text-xs text-muted-foreground">
          Cargando rutinas asignadas...
        </div>
      ) : (
        <div className="space-y-4">
          {filteredRecs.length > 0 && (
            <div className="space-y-3">
              {filteredRecs.map((rec) => (
                <RecommendationCard key={rec.id} recommendation={rec} />
              ))}
            </div>
          )}

          {filter === "all" && tasks.length > 0 && (
            <div className="space-y-2.5">
              <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-1">
                Ejercicios individuales asignados
              </h2>
              {tasks.map((task) => {
                const isDone = task.status === "completed";
                return (
                  <div key={task.id} className="rounded-lg border border-border bg-card p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-1.5 text-primary text-[10px] font-mono uppercase">
                          <Dumbbell className="w-3 h-3" />
                          <span>{task.exercise?.category || "Tarea"}</span>
                        </div>
                        <h3 className="text-sm font-semibold text-foreground">
                          {task.exercise?.title || "Ejercicio"}
                        </h3>
                        {task.exercise?.description && (
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            {task.exercise.description}
                          </p>
                        )}
                      </div>
                    </div>
                    {task.staff_comment && (
                      <div className="p-2.5 rounded-md bg-background border border-border text-xs text-muted-foreground">
                        {task.staff_comment}
                      </div>
                    )}
                    <button
                      onClick={() => handleToggleTask(task.id, !isDone)}
                      className={`w-full py-2 px-3 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer border ${
                        isDone
                          ? "bg-primary/10 text-primary border-primary/25"
                          : "bg-secondary hover:bg-secondary/80 text-foreground border-border"
                      }`}
                    >
                      {isDone && <Check className="w-3.5 h-3.5" />}
                      <span>{isDone ? "Completada" : "Marcar como completada"}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {filteredRecs.length === 0 && (filter !== "all" || tasks.length === 0) && (
            <div className="p-8 rounded-lg border border-dashed border-border bg-card text-center space-y-2">
              <ShieldCheck className="size-5 text-muted-foreground mx-auto" />
              <h3 className="text-xs font-medium text-foreground">Sin rutinas asignadas</h3>
              <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                El cuerpo técnico no te ha asignado rutinas ni recomendaciones para esta categoría.
              </p>
            </div>
          )}
        </div>
      )}

      <PlayerBottomNav />
    </div>
  );
}
