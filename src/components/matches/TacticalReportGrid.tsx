"use client";

import { useState, useMemo } from "react";
import { Users, UserCheck, Gauge, ShieldAlert, TrendingUp, Shield, Trophy, Zap } from "lucide-react";

interface TacticalReportGridProps {
  analysis: any;
  title?: string;
  defaultTab?: "impact" | "squad" | "coach" | "dynamics" | "discipline";
}

type ImpactSort = "net" | "offensive" | "defensive" | "result" | "revulsive";

export function TacticalReportGrid({
  analysis,
  title,
  defaultTab = "impact",
}: TacticalReportGridProps) {
  const [subTab, setSubTab] = useState<"impact" | "squad" | "coach" | "dynamics" | "discipline">(
    defaultTab
  );
  const [impactSort, setImpactSort] = useState<ImpactSort>("net");

  const sortedImpactPlayers = useMemo(() => {
    const list: any[] = analysis?.playerImpact?.players || [];
    if (impactSort === "revulsive") {
      return [...list]
        .filter((p) => p.subAppearances > 0)
        .sort(
          (a, b) =>
            b.subNetDiff * 2 + b.subGoals * 3 + b.subPointsSwing -
              (a.subNetDiff * 2 + a.subGoals * 3 + a.subPointsSwing) ||
            b.subMinutes - a.subMinutes
        );
    }
    if (impactSort === "offensive") {
      return [...list].sort(
        (a, b) =>
          (b.offensiveDelta ?? -999) - (a.offensiveDelta ?? -999) ||
          b.gfPer90On - a.gfPer90On ||
          b.goals - a.goals
      );
    }
    if (impactSort === "defensive") {
      return [...list].sort(
        (a, b) =>
          (b.defensiveDelta ?? -999) - (a.defensiveDelta ?? -999) ||
          a.gaPer90On - b.gaPer90On
      );
    }
    if (impactSort === "result") {
      return [...list].sort(
        (a, b) =>
          (b.ppgDelta ?? -999) - (a.ppgDelta ?? -999) ||
          b.starterRecord.ppg - a.starterRecord.ppg
      );
    }
    return [...list].sort(
      (a, b) =>
        (b.netDelta ?? -999) - (a.netDelta ?? -999) ||
        b.netDiffOn - a.netDiffOn ||
        b.minutesOn - a.minutesOn
    );
  }, [analysis?.playerImpact?.players, impactSort]);

  if (!analysis || !analysis.squad) {
    return null;
  }

  const tabs = [
    { id: "impact" as const, label: "Impacto Jugadores", icon: TrendingUp },
    { id: "squad" as const, label: "Plantilla y Rotaciones", icon: Users },
    { id: "coach" as const, label: "Banquillo", icon: UserCheck },
    { id: "dynamics" as const, label: "Dinámicas y Tramos", icon: Gauge },
    { id: "discipline" as const, label: "Disciplina y Ataque", icon: ShieldAlert },
  ];

  const impact = analysis.playerImpact;
  const spotlights = impact?.spotlights;
  const fmtSigned = (v: number | null | undefined, decimals = 2) => {
    if (v === null || v === undefined || Number.isNaN(v)) return "—";
    return `${v > 0 ? "+" : ""}${v.toFixed(decimals)}`;
  };
  const fmtDeltaClass = (v: number | null | undefined) => {
    if (v === null || v === undefined || v === 0) return "text-slate-500";
    return v > 0 ? "text-emerald-400" : "text-rose-400";
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {title && (
          <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-300">
            {title}
          </h3>
        )}
        <div className="flex flex-wrap gap-1 p-1 bg-slate-950 rounded-lg border border-white/10">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-mono font-bold uppercase tracking-wider rounded-md cursor-pointer transition-colors ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-slate-400 hover:text-white hover:bg-white/5"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="bg-slate-900 border border-white/10 rounded-xl p-5">
        {subTab === "impact" && (
          <div className="space-y-5">
            {!impact || !impact.players || impact.players.length === 0 ? (
              <div className="text-center py-10 text-xs text-slate-500">
                No hay datos suficientes de minutos e influencia por jugador para esta selección.
              </div>
            ) : (
              <>
                {/* 4 Editorial Spotlight Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {/* Offensive Catalyst */}
                  <div className="bg-slate-950 border border-white/10 rounded-lg p-3.5 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-slate-500">
                      <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Catalizador ofensivo</span>
                    </div>
                    {spotlights?.offensiveCatalyst ? (
                      <>
                        <div className="text-xs font-semibold text-white truncate" title={spotlights.offensiveCatalyst.name}>
                          {spotlights.offensiveCatalyst.name}
                        </div>
                        <div className={`text-lg font-mono font-bold tabular-nums ${fmtDeltaClass(spotlights.offensiveCatalyst.offensiveDelta)}`}>
                          {fmtSigned(spotlights.offensiveCatalyst.offensiveDelta)} <span className="text-[10px] font-normal text-slate-400">GF/90</span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                          {spotlights.offensiveCatalyst.gfPer90On.toFixed(2)} con él · {spotlights.offensiveCatalyst.gfPer90Off?.toFixed(2) ?? "—"} sin él
                        </div>
                      </>
                    ) : (
                      <div className="text-xs text-slate-500 pt-1">Muestra insuficiente</div>
                    )}
                  </div>

                  {/* Defensive Anchor */}
                  <div className="bg-slate-950 border border-white/10 rounded-lg p-3.5 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-slate-500">
                      <Shield className="h-3.5 w-3.5 text-sky-400" />
                      <span>Ancla defensiva</span>
                    </div>
                    {spotlights?.defensiveAnchor ? (
                      <>
                        <div className="text-xs font-semibold text-white truncate" title={spotlights.defensiveAnchor.name}>
                          {spotlights.defensiveAnchor.name}
                        </div>
                        <div className={`text-lg font-mono font-bold tabular-nums ${fmtDeltaClass(spotlights.defensiveAnchor.defensiveDelta)}`}>
                          {spotlights.defensiveAnchor.defensiveDelta !== null
                            ? `${spotlights.defensiveAnchor.defensiveDelta > 0 ? "-" : "+"}${Math.abs(spotlights.defensiveAnchor.defensiveDelta).toFixed(2)}`
                            : "—"}{" "}
                          <span className="text-[10px] font-normal text-slate-400">GC/90</span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                          {spotlights.defensiveAnchor.gaPer90On.toFixed(2)} con él · {spotlights.defensiveAnchor.gaPer90Off?.toFixed(2) ?? "—"} sin él
                        </div>
                      </>
                    ) : (
                      <div className="text-xs text-slate-500 pt-1">Muestra insuficiente</div>
                    )}
                  </div>

                  {/* Result Driver */}
                  <div className="bg-slate-950 border border-white/10 rounded-lg p-3.5 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-slate-500">
                      <Trophy className="h-3.5 w-3.5 text-primary" />
                      <span>Factor resultado</span>
                    </div>
                    {spotlights?.resultDriver ? (
                      <>
                        <div className="text-xs font-semibold text-white truncate" title={spotlights.resultDriver.name}>
                          {spotlights.resultDriver.name}
                        </div>
                        <div className={`text-lg font-mono font-bold tabular-nums ${fmtDeltaClass(spotlights.resultDriver.ppgDelta)}`}>
                          {fmtSigned(spotlights.resultDriver.ppgDelta)} <span className="text-[10px] font-normal text-slate-400">pts/p</span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                          Tit. {spotlights.resultDriver.starterRecord.ppg.toFixed(2)} ({spotlights.resultDriver.starterRecord.w}-{spotlights.resultDriver.starterRecord.d}-{spotlights.resultDriver.starterRecord.l}) · Sin {spotlights.resultDriver.nonStarterRecord?.ppg.toFixed(2) ?? "—"}
                        </div>
                      </>
                    ) : (
                      <div className="text-xs text-slate-500 pt-1">Muestra insuficiente</div>
                    )}
                  </div>

                  {/* Best Revulsive */}
                  <div className="bg-slate-950 border border-white/10 rounded-lg p-3.5 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-slate-500">
                      <Zap className="h-3.5 w-3.5 text-amber-400" />
                      <span>Mejor revulsivo</span>
                    </div>
                    {spotlights?.bestRevulsive ? (
                      <>
                        <div className="text-xs font-semibold text-white truncate" title={spotlights.bestRevulsive.name}>
                          {spotlights.bestRevulsive.name}
                        </div>
                        <div className={`text-lg font-mono font-bold tabular-nums ${spotlights.bestRevulsive.subNetDiff > 0 ? "text-emerald-400" : spotlights.bestRevulsive.subNetDiff < 0 ? "text-rose-400" : "text-white"}`}>
                          {spotlights.bestRevulsive.subNetDiff > 0 ? `+${spotlights.bestRevulsive.subNetDiff}` : spotlights.bestRevulsive.subNetDiff}{" "}
                          <span className="text-[10px] font-normal text-slate-400">bal. supl.</span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                          {spotlights.bestRevulsive.subAppearances} ent. ({spotlights.bestRevulsive.subMinutes}&apos;) · {spotlights.bestRevulsive.subGoals} g · {spotlights.bestRevulsive.subPointsSwing > 0 ? `+${spotlights.bestRevulsive.subPointsSwing}` : spotlights.bestRevulsive.subPointsSwing} pts
                        </div>
                      </>
                    ) : (
                      <div className="text-xs text-slate-500 pt-1">Sin revulsivo claro</div>
                    )}
                  </div>
                </div>

                {/* Sort Pill Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap gap-1 p-0.5 bg-slate-950 rounded-md border border-white/10">
                    {[
                      { id: "net" as const, label: "Impacto neto" },
                      { id: "offensive" as const, label: "Ofensivo" },
                      { id: "defensive" as const, label: "Defensivo" },
                      { id: "result" as const, label: "Resultado (Pts)" },
                      { id: "revulsive" as const, label: "Revulsivos" },
                    ].map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setImpactSort(s.id)}
                        className={`px-2.5 py-1 text-[10px] font-mono font-bold uppercase tracking-wider rounded cursor-pointer transition-colors ${
                          impactSort === s.id
                            ? "bg-primary text-primary-foreground"
                            : "text-slate-400 hover:text-white"
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                  <span className="text-[10px] font-mono text-slate-500">
                    Umbral ON/OFF: ≥{impact.minSampleMinutes}&apos; con y sin el jugador
                  </span>
                </div>

                {/* Interactive Impact Matrix */}
                <div className="overflow-x-auto border border-white/10 rounded-lg bg-slate-950">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-white/10 text-[9px] font-mono uppercase tracking-wider text-slate-500">
                        <th className="py-2.5 px-3">Jugador</th>
                        <th className="py-2.5 px-2 text-center">PJ (Tit.)</th>
                        <th className="py-2.5 px-2 text-center">Min</th>
                        {impactSort === "revulsive" ? (
                          <>
                            <th className="py-2.5 px-2 text-center">Entradas</th>
                            <th className="py-2.5 px-2 text-center">Min supl.</th>
                            <th className="py-2.5 px-2 text-center">Goles supl.</th>
                            <th className="py-2.5 px-2 text-center">Dif. +/-</th>
                            <th className="py-2.5 px-2 text-center">Swing pts</th>
                          </>
                        ) : (
                          <>
                            <th className="py-2.5 px-2 text-center">GF/90 (Con/Sin)</th>
                            <th className="py-2.5 px-2 text-center">GC/90 (Con/Sin)</th>
                            <th className="py-2.5 px-2 text-center">Neto +/-</th>
                            <th className="py-2.5 px-2 text-center">Pts/P (Tit./Sin)</th>
                            <th className="py-2.5 px-2 text-center">G (Dec.)</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {sortedImpactPlayers.map((p: any) => (
                        <tr key={p.name} className="hover:bg-white/[0.02] transition-colors">
                          <td className="py-2 px-3 font-medium text-white truncate max-w-[180px]" title={p.name}>
                            {p.name}
                          </td>
                          <td className="py-2 px-2 text-center font-mono text-slate-300 tabular-nums whitespace-nowrap">
                            {p.matchesPlayed} ({p.starts})
                          </td>
                          <td className="py-2 px-2 text-center font-mono text-slate-400 tabular-nums">
                            {p.minutesOn}&apos;
                          </td>
                          {impactSort === "revulsive" ? (
                            <>
                              <td className="py-2 px-2 text-center font-mono text-slate-300 tabular-nums">
                                {p.subAppearances}
                              </td>
                              <td className="py-2 px-2 text-center font-mono text-slate-400 tabular-nums">
                                {p.subMinutes}&apos;
                              </td>
                              <td className="py-2 px-2 text-center font-mono text-white tabular-nums">
                                {p.subGoals}
                              </td>
                              <td className={`py-2 px-2 text-center font-mono font-bold tabular-nums ${fmtDeltaClass(p.subNetDiff)}`}>
                                {p.subNetDiff > 0 ? `+${p.subNetDiff}` : p.subNetDiff}
                              </td>
                              <td className={`py-2 px-2 text-center font-mono font-bold tabular-nums ${fmtDeltaClass(p.subPointsSwing)}`}>
                                {p.subPointsSwing > 0 ? `+${p.subPointsSwing}` : p.subPointsSwing}
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="py-2 px-2 text-center font-mono tabular-nums whitespace-nowrap">
                                <span className="text-slate-200">{p.gfPer90On.toFixed(2)}</span>
                                <span className="text-slate-600 mx-1">/</span>
                                <span className="text-slate-400">
                                  {p.gfPer90Off !== null ? p.gfPer90Off.toFixed(2) : "—"}
                                </span>
                                {p.offensiveDelta !== null && (
                                  <span className={`ml-1 text-[10px] font-bold ${fmtDeltaClass(p.offensiveDelta)}`}>
                                    ({fmtSigned(p.offensiveDelta)})
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-2 text-center font-mono tabular-nums whitespace-nowrap">
                                <span className="text-slate-200">{p.gaPer90On.toFixed(2)}</span>
                                <span className="text-slate-600 mx-1">/</span>
                                <span className="text-slate-400">
                                  {p.gaPer90Off !== null ? p.gaPer90Off.toFixed(2) : "—"}
                                </span>
                                {p.defensiveDelta !== null && (
                                  <span className={`ml-1 text-[10px] font-bold ${fmtDeltaClass(p.defensiveDelta)}`}>
                                    ({p.defensiveDelta > 0 ? `-${p.defensiveDelta.toFixed(2)}` : `+${Math.abs(p.defensiveDelta).toFixed(2)}`})
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-2 text-center font-mono tabular-nums whitespace-nowrap">
                                <span className={`font-bold ${fmtDeltaClass(p.netDiffOn)}`}>
                                  {p.netDiffOn > 0 ? `+${p.netDiffOn}` : p.netDiffOn}
                                </span>
                                {p.netDelta !== null && (
                                  <span className={`ml-1 text-[10px] ${fmtDeltaClass(p.netDelta)}`}>
                                    ({fmtSigned(p.netDelta)}/90)
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-2 text-center font-mono tabular-nums whitespace-nowrap">
                                <span className="text-slate-200">{p.starterRecord.ppg.toFixed(2)}</span>
                                <span className="text-slate-600 mx-1">/</span>
                                <span className="text-slate-400">
                                  {p.nonStarterRecord ? p.nonStarterRecord.ppg.toFixed(2) : "siempre tit."}
                                </span>
                                {p.ppgDelta !== null && (
                                  <span className={`ml-1 text-[10px] font-bold ${fmtDeltaClass(p.ppgDelta)}`}>
                                    ({fmtSigned(p.ppgDelta)})
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-2 text-center font-mono tabular-nums whitespace-nowrap">
                                <span className="text-white font-semibold">{p.goals}</span>
                                {p.decisiveGoals > 0 && (
                                  <span className="ml-1 text-[9px] text-primary" title="Goles que empatan o adelantan al equipo">
                                    ({p.decisiveGoals})
                                  </span>
                                )}
                              </td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[10px] text-slate-500">
                  <strong>GF/90</strong> = goles a favor por 90&apos;. <strong>GC/90</strong> = goles encajados por 90&apos; (en verde negativo = encaja menos con ese jugador). <strong>G (Dec.)</strong> = goles totales y decisivos (empatan o adelantan al equipo). <strong>Swing pts</strong> = diferencia de puntos entre el marcador al entrar y al finalizar.
                </p>
              </>
            )}
          </div>
        )}

        {subTab === "squad" && (
          <div className="space-y-6">
            {/* Core metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-slate-950 border border-white/10 p-4 rounded-lg">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 block">
                  IRC · Rotación
                </span>
                <div className="text-2xl font-mono font-bold text-white tabular-nums mt-1">
                  {analysis.squad.irc}
                </div>
                <span className="text-[11px] text-slate-400 block mt-0.5">
                  cambios medios en el once
                </span>
              </div>
              <div className="bg-slate-950 border border-white/10 p-4 rounded-lg">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 block">
                  IJI · Jerarquía
                </span>
                <div className="text-2xl font-mono font-bold text-white tabular-nums mt-1">
                  {analysis.squad.iji}%
                </div>
                <span className="text-[11px] text-slate-400 block mt-0.5">
                  minutos en el top 11
                </span>
              </div>
              <div className="bg-slate-950 border border-white/10 p-4 rounded-lg">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 block">
                  RFO · Once base
                </span>
                <div className="text-2xl font-mono font-bold text-white tabular-nums mt-1">
                  {analysis.squad.rfo}%
                </div>
                <span className="text-[11px] text-slate-400 block mt-0.5">
                  repetición del once habitual
                </span>
              </div>
            </div>

            {/* Stable Pairs */}
            <div className="space-y-2.5">
              <h4 className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                Estructura y parejas habituales
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { label: "Centrales", pair: analysis.squad.stablePairs?.centrales },
                  { label: "Mediocampo", pair: analysis.squad.stablePairs?.pivotes },
                  { label: "Delanteros", pair: analysis.squad.stablePairs?.delanteros },
                ].map(({ label, pair }) => (
                  <div
                    key={label}
                    className="bg-slate-950 border border-white/10 p-3.5 rounded-lg space-y-1"
                  >
                    <span className="text-[10px] font-mono uppercase text-slate-500 block">
                      {label}
                    </span>
                    {pair ? (
                      <>
                        <div className="text-xs font-semibold text-white truncate">
                          {pair.players.join(" · ")}
                        </div>
                        <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                          {pair.startsTogether} partidos ({pair.percentage}%)
                        </span>
                      </>
                    ) : (
                      <span className="text-xs text-slate-500">Sin pareja consolidada</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Intocables */}
            <div className="space-y-2.5">
              <h4 className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                Jugadores con mayor carga de minutos
              </h4>
              {!analysis.squad.intocables || analysis.squad.intocables.length === 0 ? (
                <div className="text-xs text-slate-500">
                  Ningún jugador supera aún el 80% de minutos acumulados.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[220px] overflow-y-auto pr-1">
                  {analysis.squad.intocables.map((p: any, idx: number) => (
                    <div key={idx} className="space-y-1">
                      <div className="flex justify-between text-xs gap-2">
                        <span className="text-slate-200 font-medium truncate">{p.name}</span>
                        <span className="font-mono text-slate-300 tabular-nums shrink-0">
                          {p.minutes}&apos; · {p.percentage}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-primary rounded-full"
                          style={{ width: `${Math.min(100, p.percentage)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {subTab === "coach" && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-slate-950 border border-white/10 p-4 rounded-lg">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 block">
                  Ventana de reacción
                </span>
                <div className="text-2xl font-mono font-bold text-white tabular-nums mt-1">
                  {analysis.coach?.reactionWindow ?? "—"}&apos;
                </div>
                <span className="text-[11px] text-slate-400 block mt-0.5">
                  minuto medio del primer cambio
                </span>
              </div>
              <div className="bg-slate-950 border border-white/10 p-4 rounded-lg">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 block">
                  Uso del banquillo
                </span>
                <div className="text-2xl font-mono font-bold text-white tabular-nums mt-1">
                  {analysis.coach?.benchUsage ?? 0}{" "}
                  <span className="text-sm text-slate-500 font-normal">/ 5</span>
                </div>
                <span className="text-[11px] text-slate-400 block mt-0.5">
                  sustituciones por partido
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <h4 className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                  Cuerpo técnico registrado
                </h4>
                {analysis.coach?.staff ? (
                  <div className="bg-slate-950 border border-white/10 p-4 rounded-lg divide-y divide-white/5 text-xs">
                    {[
                      { label: "Entrenador", value: analysis.coach.staff.coach },
                      { label: "2º Entrenador", value: analysis.coach.staff.assistant },
                      { label: "Preparador físico", value: analysis.coach.staff.fitness_coach },
                      { label: "Fisioterapeuta", value: analysis.coach.staff.physio },
                    ].map((row) => (
                      <div key={row.label} className="flex justify-between py-2 first:pt-0 last:pb-0 gap-3">
                        <span className="text-slate-500">{row.label}</span>
                        <span className="text-slate-200 font-medium text-right truncate">
                          {row.value || "—"}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-slate-500 bg-slate-950 border border-white/10 p-4 rounded-lg">
                    Sin cuerpo técnico registrado en las actas.
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h4 className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                  Revulsivos habituales
                </h4>
                {!analysis.coach?.frequentSubs || analysis.coach.frequentSubs.length === 0 ? (
                  <div className="text-xs text-slate-500 bg-slate-950 border border-white/10 p-4 rounded-lg">
                    Sin suplentes frecuentes registrados.
                  </div>
                ) : (
                  <div className="bg-slate-950 border border-white/10 p-4 rounded-lg divide-y divide-white/5 text-xs">
                    {analysis.coach.frequentSubs.map((s: any, idx: number) => (
                      <div key={idx} className="flex justify-between items-center py-2 first:pt-0 last:pb-0 gap-2">
                        <span className="text-slate-200 font-medium truncate">{s.name}</span>
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                          {s.count} partidos
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {subTab === "dynamics" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-slate-950 border border-white/10 p-4 rounded-lg">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 block">
                  Resiliencia
                </span>
                <div className="text-2xl font-mono font-bold text-emerald-400 tabular-nums mt-1">
                  {analysis.dynamics?.resilienceIndex ?? 0}%
                </div>
                <span className="text-[11px] text-slate-400 block mt-0.5">
                  puntos tras encajar primero
                </span>
              </div>
              <div className="bg-slate-950 border border-white/10 p-4 rounded-lg">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 block">
                  Remontadas
                </span>
                <div className="text-2xl font-mono font-bold text-white tabular-nums mt-1">
                  {analysis.dynamics?.comebacks ?? 0}
                </div>
                <span className="text-[11px] text-slate-400 block mt-0.5">
                  de ir perdiendo a ganar
                </span>
              </div>
              <div className="bg-slate-950 border border-white/10 p-4 rounded-lg">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 block">
                  Tramo crítico
                </span>
                <div className="text-2xl font-mono font-bold text-rose-400 tabular-nums mt-1">
                  {analysis.dynamics?.chaosMinutes || "—"}
                </div>
                <span className="text-[11px] text-slate-400 block mt-0.5">
                  pico de incidencias
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-400">
                <span>Distribución de minutos según marcador</span>
                <div className="flex items-center gap-3">
                  <span className="text-emerald-400">Ganando {analysis.dynamics?.timeLeading?.winning ?? 0}%</span>
                  <span className="text-slate-400">Empate {analysis.dynamics?.timeLeading?.drawing ?? 0}%</span>
                  <span className="text-rose-400">Perdiendo {analysis.dynamics?.timeLeading?.losing ?? 0}%</span>
                </div>
              </div>
              <div className="w-full h-3 bg-slate-800 rounded overflow-hidden flex">
                {(analysis.dynamics?.timeLeading?.winning ?? 0) > 0 && (
                  <div
                    className="bg-emerald-500"
                    style={{ width: `${analysis.dynamics.timeLeading.winning}%` }}
                  />
                )}
                {(analysis.dynamics?.timeLeading?.drawing ?? 0) > 0 && (
                  <div
                    className="bg-slate-500"
                    style={{ width: `${analysis.dynamics.timeLeading.drawing}%` }}
                  />
                )}
                {(analysis.dynamics?.timeLeading?.losing ?? 0) > 0 && (
                  <div
                    className="bg-rose-500"
                    style={{ width: `${analysis.dynamics.timeLeading.losing}%` }}
                  />
                )}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                  Goles por tramo de 15 minutos
                </h4>
                <div className="flex items-center gap-3 text-[10px] font-mono text-slate-400">
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-xs bg-emerald-400 inline-block" /> Favor
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-xs bg-rose-400 inline-block" /> Contra
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {["0-15'", "16-30'", "31-45'", "46-60'", "61-75'", "76-90+'"].map((label, idx) => {
                  const gf = analysis.dynamics?.goalClusters?.scored?.[idx] || 0;
                  const gc = analysis.dynamics?.goalClusters?.conceded?.[idx] || 0;
                  const maxVal = Math.max(
                    1,
                    ...(analysis.dynamics?.goalClusters?.scored || [0]),
                    ...(analysis.dynamics?.goalClusters?.conceded || [0])
                  );
                  return (
                    <div
                      key={label}
                      className="bg-slate-950 border border-white/10 p-2.5 rounded-lg flex flex-col items-center gap-2"
                    >
                      <span className="text-[10px] font-mono text-slate-500">{label}</span>
                      <div className="flex items-end gap-1.5 h-16">
                        <div
                          className="w-3 bg-emerald-400/90 rounded-t-xs"
                          style={{ height: `${Math.max(gf > 0 ? 12 : 4, (gf / maxVal) * 100)}%` }}
                          title={`GF: ${gf}`}
                        />
                        <div
                          className="w-3 bg-rose-400/90 rounded-t-xs"
                          style={{ height: `${Math.max(gc > 0 ? 12 : 4, (gc / maxVal) * 100)}%` }}
                          title={`GC: ${gc}`}
                        />
                      </div>
                      <span className="text-xs font-mono font-bold tabular-nums">
                        <span className="text-emerald-400">{gf}</span>
                        <span className="text-slate-600 mx-1">:</span>
                        <span className="text-rose-400">{gc}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {subTab === "discipline" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-slate-950 border border-white/10 p-4 rounded-lg space-y-3">
              <h4 className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider border-b border-white/5 pb-2">
                Disciplina y comportamiento
              </h4>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 block text-[10px] font-mono uppercase">Tarjetas 1ª parte</span>
                  <span className="text-lg font-mono font-bold text-white tabular-nums">
                    {analysis.discipline?.cardsFirstHalf ?? 0}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px] font-mono uppercase">Tarjetas 2ª parte</span>
                  <span className="text-lg font-mono font-bold text-white tabular-nums">
                    {analysis.discipline?.cardsSecondHalf ?? 0}
                  </span>
                </div>
              </div>
              <div className="space-y-2.5 pt-2 border-t border-white/5">
                {[
                  { label: "Protestas", value: analysis.discipline?.protestRatio ?? 0, color: "bg-amber-400" },
                  { label: "Conducta violenta", value: analysis.discipline?.violenceRatio ?? 0, color: "bg-rose-500" },
                  { label: "Lances de juego", value: analysis.discipline?.lanceRatio ?? 0, color: "bg-slate-400" },
                ].map((bar) => (
                  <div key={bar.label} className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono">
                      <span className="text-slate-400">{bar.label}</span>
                      <span className="text-slate-200 tabular-nums">{bar.value}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div className={`h-full ${bar.color} rounded-full`} style={{ width: `${bar.value}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-slate-950 border border-white/10 p-4 rounded-lg space-y-3">
              <h4 className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider border-b border-white/5 pb-2">
                Línea ofensiva y dependencia goleadora
              </h4>
              <div className="space-y-2 text-xs">
                <span className="text-[10px] font-mono text-slate-500 uppercase block">
                  Goles por línea
                </span>
                {[
                  { label: "Delanteros", val: analysis.attack?.goalscorerDistribution?.forwards ?? 0 },
                  { label: "Mediocampistas", val: analysis.attack?.goalscorerDistribution?.midfielders ?? 0 },
                  { label: "Defensores", val: analysis.attack?.goalscorerDistribution?.defenders ?? 0 },
                ].map((row) => (
                  <div key={row.label} className="flex justify-between items-center">
                    <span className="text-slate-300">{row.label}</span>
                    <span className="font-mono font-bold text-emerald-400 tabular-nums">{row.val}</span>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-white/5 space-y-2 text-xs">
                <span className="text-[10px] font-mono text-slate-500 uppercase block">
                  Dependencia de goleadores
                </span>
                {analysis.attack?.goalDependency?.top1 ? (
                  <div className="space-y-1.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-200 truncate">
                        {analysis.attack.goalDependency.top1.name}
                      </span>
                      <span className="font-mono font-bold text-white tabular-nums shrink-0">
                        {analysis.attack.goalDependency.top1.goals} ({analysis.attack.goalDependency.top1.percentage}%)
                      </span>
                    </div>
                    {analysis.attack.goalDependency.top2 && (
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Top 2 combinados</span>
                        <span className="font-mono font-bold text-slate-200 tabular-nums shrink-0">
                          {analysis.attack.goalDependency.top2.percentage}%
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <span className="text-xs text-slate-500">Sin goles registrados.</span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
