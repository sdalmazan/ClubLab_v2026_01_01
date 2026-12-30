"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Loader2, Star, Target, GitCompare, ShieldAlert } from "lucide-react";
import type { ExplorerRow } from "@/features/analysis/types";

interface SquadGap {
  id: string;
  position: "goalkeeper" | "back" | "midfielder" | "striker";
  severity: "high" | "medium";
  title: string;
  summary: string;
  metricLabel: string;
  metricValue: string;
}

interface SuggestedSigning {
  id: string;
  name: string;
  team_name: string;
  competition: string;
  season: string;
  position: "goalkeeper" | "back" | "midfielder" | "striker";
  marketTier: "same_tier" | "promotion" | "opportunity";
  fitScore: number;
  lowSampleWarning: boolean;
  reason: string;
  minutes: number;
  matches: number;
  starts: number;
  goals: number;
  goals90: number;
  impact: number;
  cleanSheetRatio: number;
  goalsConceded90: number;
  revulsiveImpact: number;
  dependency: number;
  yellowCards: number;
  redCards: number;
}

interface SmartRecruitmentPanelProps {
  season: string;
  shortlistedKeys: Set<string>;
  onToggleShortlist: (row: ExplorerRow) => void;
  onCompareCandidate: (candidate: ExplorerRow, starter: ExplorerRow | null) => void;
  onOpenPlayerProfile: (playerName: string) => void;
  onStartersLoaded?: (starters: Record<string, ExplorerRow>) => void;
}

const TIER_LABELS: Record<string, string> = {
  same_tier: "Misma liga",
  promotion: "Promoción",
  opportunity: "Cat. superior",
};

const POS_LABELS: Record<string, string> = {
  goalkeeper: "POR",
  back: "DEF",
  midfielder: "MC",
  striker: "DEL",
};

function candidateToRow(c: SuggestedSigning): ExplorerRow {
  return {
    id: c.id,
    name: c.name,
    entityType: "player",
    details: {
      team_name: c.team_name,
      season: c.season,
      competition: c.competition,
      position: c.position,
    },
    metrics: {
      goals: c.goals,
      goals90: c.goals90,
      minutes: c.minutes,
      starts: c.starts,
      matches: c.matches,
      impact: c.impact,
      cleanSheetRatio: c.cleanSheetRatio,
      goalsConceded90: c.goalsConceded90,
      revulsiveImpact: c.revulsiveImpact,
      dependency: c.dependency,
      yellowCards: c.yellowCards,
      redCards: c.redCards,
    },
  };
}

export function SmartRecruitmentPanel({
  season,
  shortlistedKeys,
  onToggleShortlist,
  onCompareCandidate,
  onOpenPlayerProfile,
  onStartersLoaded,
}: SmartRecruitmentPanelProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<{
    clubName: string;
    competition: string;
    matchesAnalyzed: number;
    totalExternalPlayers: number;
    gaps: SquadGap[];
    suggestionsByGap: Record<string, SuggestedSigning[]>;
    ownStartersByPosition: Record<string, ExplorerRow>;
  } | null>(null);
  const [selectedGapId, setSelectedGapId] = useState<string>("");
  const [tierFilter, setTierFilter] = useState<"all" | "same_tier" | "promotion" | "opportunity">("all");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/scouting/recommendations?season=${encodeURIComponent(season)}`);
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json?.error || "Error cargando sugerencias");
        if (!cancelled) {
          setData(json);
          setSelectedGapId(json.gaps?.[0]?.id || "");
          if (onStartersLoaded && json.ownStartersByPosition) {
            onStartersLoaded(json.ownStartersByPosition);
          }
        }
      } catch (err: any) {
        if (!cancelled) setError(err?.message || "Error cargando sugerencias");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [season]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3 rounded-xl border border-white/10 bg-slate-900 text-slate-400">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
        <span className="text-xs font-mono">
          Analizando carencias de plantilla y explorando 18 competiciones ({season})...
        </span>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-6 text-xs text-rose-300">
        {error || "No se pudieron generar recomendaciones para esta temporada."}
      </div>
    );
  }

  const activeGap = data.gaps.find((g) => g.id === selectedGapId) || data.gaps[0];
  const allCandidates = activeGap ? data.suggestionsByGap[activeGap.id] || [] : [];
  const filteredCandidates =
    tierFilter === "all" ? allCandidates : allCandidates.filter((c) => c.marketTier === tierFilter);
  const starterForGap = activeGap ? data.ownStartersByPosition?.[activeGap.position] || null : null;

  return (
    <div className="space-y-5">
      {/* Header strip */}
      <div className="rounded-xl border border-white/10 bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="text-[10px] font-mono uppercase tracking-wider text-primary block">
            Detección automática · {data.competition}
          </span>
          <h3 className="text-base font-bold text-white tracking-tight mt-0.5">
            Carencias detectadas y fichajes sugeridos
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Basado en {data.matchesAnalyzed} partidos de {data.clubName} y {data.totalExternalPlayers} jugadores activos en {season}.
          </p>
        </div>
        {starterForGap && (
          <div className="bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-right shrink-0">
            <span className="text-[9px] font-mono uppercase text-slate-500 block">
              Referencia titular ({POS_LABELS[activeGap?.position || "midfielder"]})
            </span>
            <span className="text-xs font-semibold text-white block">{starterForGap.name}</span>
            <span className="text-[10px] font-mono text-slate-400 tabular-nums">
              {starterForGap.metrics.minutes}&apos; · {starterForGap.metrics.goals} g · +/-{" "}
              {Number(starterForGap.metrics.impact) > 0 ? "+" : ""}
              {starterForGap.metrics.impact}
            </span>
          </div>
        )}
      </div>

      {/* Gap Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {data.gaps.map((gap) => {
          const active = gap.id === activeGap?.id;
          return (
            <button
              key={gap.id}
              type="button"
              onClick={() => {
                setSelectedGapId(gap.id);
                setTierFilter("all");
              }}
              className={`text-left rounded-xl border p-4 space-y-2 transition-colors cursor-pointer ${
                active
                  ? "bg-slate-900 border-primary/60"
                  : "bg-slate-950 border-white/10 hover:border-white/25"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  {gap.severity === "high" ? (
                    <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
                  ) : (
                    <Target className="h-3.5 w-3.5 text-amber-400" />
                  )}
                  {POS_LABELS[gap.position]} · {gap.severity === "high" ? "Prioridad alta" : "Prioridad media"}
                </span>
                <span
                  className={`font-mono text-xs font-bold tabular-nums px-1.5 py-0.5 rounded border ${
                    gap.severity === "high"
                      ? "border-rose-500/30 bg-rose-500/10 text-rose-300"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-300"
                  }`}
                >
                  {gap.metricValue}
                </span>
              </div>
              <div className="text-xs font-bold text-white">{gap.title}</div>
              <p className="text-[11px] text-slate-400 leading-relaxed">{gap.summary}</p>
            </button>
          );
        })}
      </div>

      {/* Market Tier Filter */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-white/10 rounded-xl p-3">
        <div className="flex flex-wrap gap-1 p-0.5 bg-slate-950 rounded-md border border-white/10">
          {[
            { id: "all" as const, label: `Todos (${allCandidates.length})` },
            { id: "same_tier" as const, label: "Misma liga" },
            { id: "promotion" as const, label: "Promoción (cat. inf.)" },
            { id: "opportunity" as const, label: "Oportunidad (cat. sup.)" },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setTierFilter(opt.id)}
              className={`px-3 py-1 text-[10px] font-mono font-bold uppercase tracking-wider rounded cursor-pointer transition-colors ${
                tierFilter === opt.id
                  ? "bg-primary text-primary-foreground"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <span className="text-[10px] font-mono text-slate-500">
          Fit Score (0–100) ponderado por rendimiento y minutos
        </span>
      </div>

      {/* Candidates Table */}
      {filteredCandidates.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-slate-900 p-10 text-center text-xs text-slate-500">
          No hay candidatos con suficientes minutos para este filtro de mercado en {season}.
        </div>
      ) : (
        <div className="rounded-xl border border-white/10 bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-950 border-b border-white/10 text-[10px] font-mono uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3 text-center w-14">Fit</th>
                  <th className="py-2.5 px-3">Jugador</th>
                  <th className="py-2.5 px-3">Mercado</th>
                  <th className="py-2.5 px-2 text-center">PJ (Tit.)</th>
                  <th className="py-2.5 px-2 text-center">Min</th>
                  <th className="py-2.5 px-3">Por qué encaja</th>
                  <th className="py-2.5 px-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredCandidates.map((c) => {
                  const row = candidateToRow(c);
                  const isShortlisted = shortlistedKeys.has(
                    `${c.name.toLowerCase().trim()}|${c.season}`
                  );
                  return (
                    <tr key={`${activeGap?.id}-${c.id}`} className="hover:bg-white/[0.02] transition-colors">
                      <td className="py-2.5 px-3 text-center">
                        <span className="inline-flex items-center justify-center min-w-[36px] px-1.5 py-0.5 rounded border border-primary/40 bg-primary/10 font-mono text-[11px] font-bold text-primary tabular-nums">
                          {c.fitScore}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 max-w-[200px]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => onOpenPlayerProfile(c.name)}
                            className="font-semibold text-white hover:text-primary truncate cursor-pointer text-left"
                          >
                            {c.name}
                          </button>
                          {c.lowSampleWarning && (
                            <span
                              title={`Muestra reducida (${c.minutes}'): datos por 90' más volátiles`}
                              className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-amber-500/10 border border-amber-500/20 text-[9px] font-mono text-amber-300 shrink-0"
                            >
                              <AlertTriangle className="h-2.5 w-2.5" />
                              <span>&lt;360&apos;</span>
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] font-mono text-slate-500 block truncate">
                          {c.team_name}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 max-w-[180px]">
                        <span className="inline-block text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-950 border border-white/10 text-slate-300">
                          {TIER_LABELS[c.marketTier]}
                        </span>
                        <span className="text-[10px] text-slate-500 block truncate mt-0.5">
                          {c.competition}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono text-slate-300 tabular-nums whitespace-nowrap">
                        {c.matches} ({c.starts})
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono text-slate-400 tabular-nums">
                        {c.minutes}&apos;
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-300 max-w-[240px]">
                        {c.reason}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onCompareCandidate(row, starterForGap)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-primary/30 bg-primary/10 hover:bg-primary/20 text-[10px] font-mono font-bold uppercase text-primary transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <GitCompare className="h-3 w-3" />
                            vs Titular
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleShortlist(row)}
                            className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                              isShortlisted
                                ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                                : "border-white/10 bg-slate-950 text-slate-500 hover:text-amber-300"
                            }`}
                            title={isShortlisted ? "Quitar de cartera" : "Añadir a cartera"}
                          >
                            <Star className={`h-3.5 w-3.5 ${isShortlisted ? "fill-current" : ""}`} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
