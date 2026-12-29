"use client";

import { useEffect, useState } from "react";
import { Loader2, TrendingUp, Home, Plane, Target, ShieldCheck, Flame, Award } from "lucide-react";

interface TeamPerformanceData {
  summary: {
    clubName: string;
    season: string;
    competition: string;
    played: number;
    remaining: number;
    points: number;
    position: number | null;
    totalTeams: number;
    wins: number;
    draws: number;
    losses: number;
    goalsFor: number;
    goalsAgainst: number;
    goalDiff: number;
    cleanSheets: number;
    ppg: number;
    form: Array<"W" | "D" | "L">;
  };
  homeSplit: {
    played: number;
    wins: number;
    draws: number;
    losses: number;
    goalsFor: number;
    goalsAgainst: number;
    points: number;
    ppg: number;
  };
  awaySplit: {
    played: number;
    wins: number;
    draws: number;
    losses: number;
    goalsFor: number;
    goalsAgainst: number;
    points: number;
    ppg: number;
  };
  progression: Array<{
    matchday: number;
    date: string | null;
    opponent: string;
    isHome: boolean;
    goalsFor: number;
    goalsAgainst: number;
    result: "win" | "draw" | "loss";
    cumulativePoints: number;
    position: number | null;
  }>;
  goalIntervals: {
    labels: string[];
    scored: number[];
    conceded: number[];
  };
  topPerformers: {
    scorers: any[];
    minutes: any[];
    impact: any[];
    cards: any[];
  };
  latestSeasonWithData: string | null;
}

interface TeamPerformancePanelProps {
  season: string;
  competition?: string;
  onSelectSeason?: (season: string) => void;
}

export function TeamPerformancePanel({ season, competition, onSelectSeason }: TeamPerformancePanelProps) {
  const [data, setData] = useState<TeamPerformanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const compParam = competition ? `&competition=${encodeURIComponent(competition)}` : "";
        const res = await fetch(
          `/api/scouting/team-performance?season=${encodeURIComponent(season)}${compParam}`
        );
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j?.error || "Error cargando rendimiento");
        }
        const payload = (await res.json()) as TeamPerformanceData;
        if (!cancelled) setData(payload);
      } catch (err: any) {
        if (!cancelled) setError(err?.message || "Error cargando rendimiento");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [season, competition]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-2 rounded-xl border border-white/10 bg-slate-900 text-slate-400">
        <Loader2 className="size-5 animate-spin text-primary" />
        <span className="text-xs font-mono uppercase tracking-wider">
          Calculando rendimiento deportivo {season}...
        </span>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-6 text-xs text-rose-300">
        {error || "No se pudo cargar el panel de rendimiento."}
      </div>
    );
  }

  const { summary, homeSplit, awaySplit, progression, goalIntervals, topPerformers, latestSeasonWithData } = data;

  if (summary.played === 0) {
    return (
      <div className="rounded-xl border border-white/10 bg-slate-900 p-8 text-center space-y-4">
        <TrendingUp className="size-7 text-slate-500 mx-auto" />
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider">
            Sin partidos disputados registrados en {summary.season}
          </h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Hay <span className="font-mono text-white font-bold">{summary.remaining}</span> jornadas programadas en el calendario de {summary.competition}. En cuanto se importen actas oficiales jugadas, los gráficos aparecerán automáticamente aquí.
          </p>
        </div>
        {latestSeasonWithData && latestSeasonWithData !== summary.season && onSelectSeason && (
          <button
            type="button"
            onClick={() => onSelectSeason(latestSeasonWithData)}
            className="inline-flex items-center gap-2 rounded-lg border border-primary/40 bg-primary/10 hover:bg-primary/20 px-4 py-2 text-xs font-mono font-bold uppercase tracking-wider text-primary transition-colors cursor-pointer"
          >
            Ver gráficos de {latestSeasonWithData} →
          </button>
        )}
      </div>
    );
  }

  // SVG chart dimensions for Points Progression
  const chartW = 680;
  const chartH = 220;
  const padL = 36;
  const padR = 20;
  const padT = 18;
  const padB = 30;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;
  const maxPts = Math.max(summary.points, 3);
  const xFor = (i: number) =>
    progression.length <= 1 ? padL + innerW / 2 : padL + (i / (progression.length - 1)) * innerW;
  const yPts = (pts: number) => padT + innerH - (pts / maxPts) * innerH;
  const ptsLine = progression
    .map((p, i) => `${i === 0 ? "M" : "L"} ${xFor(i).toFixed(1)} ${yPts(p.cumulativePoints).toFixed(1)}`)
    .join(" ");

  const maxBucket = Math.max(1, ...goalIntervals.scored, ...goalIntervals.conceded);

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-xl border border-white/10 bg-slate-900 p-4">
          <span className="text-[10px] font-mono uppercase text-slate-400">Posición</span>
          <div className="mt-1 flex items-baseline gap-1 font-mono tabular-nums">
            <span className="text-2xl font-bold text-white">
              {summary.position ? `${summary.position}º` : "—"}
            </span>
            {summary.totalTeams > 0 && (
              <span className="text-xs text-slate-500">/{summary.totalTeams}</span>
            )}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-slate-900 p-4">
          <span className="text-[10px] font-mono uppercase text-slate-400">Puntos</span>
          <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-2xl font-bold text-primary">{summary.points}</span>
            <span className="text-[10px] text-slate-400">{summary.ppg}/p</span>
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-slate-900 p-4">
          <span className="text-[10px] font-mono uppercase text-slate-400">Balance V-E-D</span>
          <div className="mt-1 text-lg font-mono font-bold tabular-nums">
            <span className="text-emerald-400">{summary.wins}</span>
            <span className="text-slate-600">-</span>
            <span className="text-amber-400">{summary.draws}</span>
            <span className="text-slate-600">-</span>
            <span className="text-rose-400">{summary.losses}</span>
          </div>
          <span className="text-[10px] font-mono text-slate-500">{summary.played} jugados</span>
        </div>
        <div className="rounded-xl border border-white/10 bg-slate-900 p-4">
          <span className="text-[10px] font-mono uppercase text-slate-400">Goles (DG)</span>
          <div className="mt-1 font-mono font-bold tabular-nums text-lg text-white">
            {summary.goalsFor}:{summary.goalsAgainst}{" "}
            <span
              className={`text-xs ${
                summary.goalDiff > 0
                  ? "text-emerald-400"
                  : summary.goalDiff < 0
                  ? "text-rose-400"
                  : "text-slate-400"
              }`}
            >
              ({summary.goalDiff > 0 ? `+${summary.goalDiff}` : summary.goalDiff})
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-slate-900 p-4">
          <span className="text-[10px] font-mono uppercase text-slate-400 flex items-center gap-1">
            <ShieldCheck className="size-3 text-emerald-400" /> Porterías a 0
          </span>
          <div className="mt-1 text-2xl font-mono font-bold tabular-nums text-white">
            {summary.cleanSheets}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-slate-900 p-4">
          <span className="text-[10px] font-mono uppercase text-slate-400">Racha (5)</span>
          <div className="mt-2 flex items-center gap-1">
            {summary.form.map((res, idx) => (
              <span
                key={idx}
                className={`inline-flex h-6 w-6 items-center justify-center rounded border text-[10px] font-mono font-bold ${
                  res === "W"
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : res === "D"
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                    : "border-rose-500/40 bg-rose-500/15 text-rose-300"
                }`}
              >
                {res === "W" ? "V" : res === "D" ? "E" : "D"}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Points Progression SVG Chart */}
      <div className="rounded-xl border border-white/10 bg-slate-900 p-5 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-white flex items-center gap-2">
              <TrendingUp className="size-4 text-primary" /> Evolución de Puntos Acumulados
            </h3>
            <p className="text-[11px] text-slate-400">
              {summary.clubName} · {summary.competition} ({summary.season})
            </p>
          </div>
          <div className="flex items-center gap-3 text-[10px] font-mono text-slate-400">
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-400" /> Victoria</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-400" /> Empate</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-rose-400" /> Derrota</span>
          </div>
        </div>
        <div className="w-full overflow-x-auto">
          <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full min-w-[520px] h-auto">
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const y = padT + innerH * (1 - t);
              const label = Math.round(maxPts * t);
              return (
                <g key={t}>
                  <line x1={padL} y1={y} x2={chartW - padR} y2={y} stroke="#1e293b" strokeWidth={1} strokeDasharray={t > 0 ? "3,3" : undefined} />
                  <text x={padL - 8} y={y + 3} textAnchor="end" fill="#64748b" fontSize={10} className="font-mono">
                    {label}
                  </text>
                </g>
              );
            })}
            <path d={ptsLine} fill="none" stroke="var(--primary)" strokeWidth={2.2} strokeLinejoin="round" />
            {progression.map((p, i) => {
              const color =
                p.result === "win" ? "#34d399" : p.result === "draw" ? "#fbbf24" : "#fb7185";
              const showLabel = i === 0 || i === progression.length - 1 || i % 4 === 0;
              return (
                <g key={p.matchday}>
                  <circle cx={xFor(i)} cy={yPts(p.cumulativePoints)} r={3.5} fill="#0b0f17" stroke={color} strokeWidth={2}>
                    <title>{`J${p.matchday} ${p.isHome ? "vs" : "@"} ${p.opponent}: ${p.goalsFor}-${p.goalsAgainst} (${p.cumulativePoints} pts${p.position ? `, ${p.position}º` : ""})`}</title>
                  </circle>
                  {showLabel && (
                    <text x={xFor(i)} y={chartH - 10} textAnchor="middle" fill="#64748b" fontSize={9} className="font-mono">
                      J{p.matchday}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Home vs Away + Goal Timing Intervals */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-white/10 bg-slate-900 p-5 space-y-4">
          <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-white flex items-center gap-2">
            <Target className="size-4 text-primary" /> Rendimiento Casa vs Fuera
          </h3>
          {[
            { label: "Local", icon: Home, split: homeSplit },
            { label: "Visitante", icon: Plane, split: awaySplit },
          ].map(({ label, icon: Icon, split }) => {
            const winPct = split.played > 0 ? Math.round((split.wins / split.played) * 100) : 0;
            const drawPct = split.played > 0 ? Math.round((split.draws / split.played) * 100) : 0;
            const lossPct = split.played > 0 ? Math.max(0, 100 - winPct - drawPct) : 0;
            return (
              <div key={label} className="space-y-2 rounded-lg border border-white/10 bg-slate-950 p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white flex items-center gap-1.5">
                    <Icon className="size-3.5 text-slate-400" /> {label} ({split.played} PJ)
                  </span>
                  <span className="font-mono font-bold text-primary tabular-nums">
                    {split.points} pts · {split.ppg}/p
                  </span>
                </div>
                <div className="flex h-2 w-full overflow-hidden rounded bg-slate-800">
                  <div className="bg-emerald-400" style={{ width: `${winPct}%` }} />
                  <div className="bg-amber-400" style={{ width: `${drawPct}%` }} />
                  <div className="bg-rose-400" style={{ width: `${lossPct}%` }} />
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
                  <span>{split.wins}V · {split.draws}E · {split.losses}D</span>
                  <span>GF {split.goalsFor} / GC {split.goalsAgainst}</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="rounded-xl border border-white/10 bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-white flex items-center gap-2">
              <Flame className="size-4 text-primary" /> Goles por Tramo de 15&apos;
            </h3>
            <div className="flex items-center gap-3 text-[10px] font-mono text-slate-400">
              <span className="flex items-center gap-1"><span className="h-2 w-2 bg-emerald-400 inline-block" /> GF</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 bg-rose-400 inline-block" /> GC</span>
            </div>
          </div>
          <div className="grid grid-cols-6 gap-2 items-end h-36 pt-4">
            {goalIntervals.labels.map((label, i) => {
              const gf = goalIntervals.scored[i] || 0;
              const ga = goalIntervals.conceded[i] || 0;
              return (
                <div key={label} className="flex flex-col items-center gap-1.5 h-full justify-end">
                  <div className="flex items-end gap-1 h-24 w-full justify-center">
                    <div className="w-3 bg-emerald-400/90 rounded-t-sm" style={{ height: `${Math.max(4, (gf / maxBucket) * 100)}%` }} title={`GF: ${gf}`} />
                    <div className="w-3 bg-rose-400/90 rounded-t-sm" style={{ height: `${Math.max(4, (ga / maxBucket) * 100)}%` }} title={`GC: ${ga}`} />
                  </div>
                  <div className="text-[9px] font-mono text-slate-400 tabular-nums">{gf}/{ga}</div>
                  <div className="text-[9px] font-mono text-slate-500">{label}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Top Squad Performers */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { title: "Goleadores", rows: topPerformers.scorers, value: (p: any) => `${p.goals ?? 0} g` },
          { title: "Más Minutos", rows: topPerformers.minutes, value: (p: any) => `${p.minutes ?? 0}'` },
          { title: "Impacto (+/-)", rows: topPerformers.impact, value: (p: any) => `${(p.impact ?? 0) > 0 ? "+" : ""}${p.impact ?? 0}` },
        ].map((card) => (
          <div key={card.title} className="rounded-xl border border-white/10 bg-slate-900 p-4 space-y-3">
            <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5 border-b border-white/10 pb-2">
              <Award className="size-3.5 text-primary" /> {card.title}
            </h4>
            {card.rows.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">Sin registros de plantilla.</p>
            ) : (
              <ul className="bg-slate-950 border border-white/10 rounded-lg divide-y divide-white/5 px-3">
                {card.rows.map((p: any, idx: number) => (
                  <li key={`${card.title}-${p.player_name}-${idx}`} className="flex items-center justify-between text-xs gap-2 py-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[10px] font-mono text-slate-500 tabular-nums w-4 shrink-0">
                        {idx + 1}
                      </span>
                      <span className="text-slate-200 truncate">{p.player_name}</span>
                    </div>
                    <span className="font-mono font-bold text-primary tabular-nums shrink-0">{card.value(p)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
