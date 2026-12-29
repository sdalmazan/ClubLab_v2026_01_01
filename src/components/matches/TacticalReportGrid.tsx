"use client";

import { useState } from "react";
import { Users, UserCheck, Gauge, ShieldAlert } from "lucide-react";

interface TacticalReportGridProps {
  analysis: any;
  title?: string;
}

export function TacticalReportGrid({ analysis, title }: TacticalReportGridProps) {
  const [subTab, setSubTab] = useState<"squad" | "coach" | "dynamics" | "discipline">("squad");

  if (!analysis || !analysis.squad) {
    return null;
  }

  const tabs = [
    { id: "squad" as const, label: "Plantilla y Rotaciones", icon: Users },
    { id: "coach" as const, label: "Banquillo", icon: UserCheck },
    { id: "dynamics" as const, label: "Dinámicas y Tramos", icon: Gauge },
    { id: "discipline" as const, label: "Disciplina y Ataque", icon: ShieldAlert },
  ];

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
