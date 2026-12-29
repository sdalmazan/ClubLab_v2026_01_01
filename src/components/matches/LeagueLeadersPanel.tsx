"use client";

import { useState } from "react";
import { Award, Clock, TrendingUp, AlertTriangle, Loader2 } from "lucide-react";
import { isSameClubName } from "@/lib/scouting/teamUtils";

interface LeagueLeaderRow {
  player_name: string;
  team_name: string;
  matches_played: number;
  starts: number;
  minutes: number;
  goals: number;
  penalties: number;
  goals_per_90: number;
  yellow_cards: number;
  red_cards: number;
  net_impact: number;
}

interface LeagueLeadersData {
  season: string;
  competition: string;
  matchesPlayed: number;
  totalPlayers: number;
  minMinutes: number;
  topScorers: LeagueLeaderRow[];
  topGoalsPer90: LeagueLeaderRow[];
  topMinutes: LeagueLeaderRow[];
  topImpact: LeagueLeaderRow[];
  topCards: LeagueLeaderRow[];
}

interface LeagueLeadersPanelProps {
  data: LeagueLeadersData | null;
  loading: boolean;
  clubName: string;
}

export function LeagueLeadersPanel({ data, loading, clubName }: LeagueLeadersPanelProps) {
  const [tab, setTab] = useState<"scorers" | "minutes" | "impact" | "cards">("scorers");

  const tabs = [
    { id: "scorers" as const, label: "Goleadores", icon: Award },
    { id: "minutes" as const, label: "Minutos", icon: Clock },
    { id: "impact" as const, label: "Impacto +/-", icon: TrendingUp },
    { id: "cards" as const, label: "Disciplina", icon: AlertTriangle },
  ];

  const rows: LeagueLeaderRow[] = (() => {
    if (!data) return [];
    if (tab === "scorers") return data.topScorers || [];
    if (tab === "minutes") return data.topMinutes || [];
    if (tab === "impact") return data.topImpact || [];
    return data.topCards || [];
  })();

  return (
    <div className="bg-slate-900 border border-white/10 rounded-xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div>
          <h3 className="text-sm font-bold text-white tracking-tight">
            Líderes de la Liga
          </h3>
          <p className="text-[11px] text-slate-400">
            {data
              ? `${data.totalPlayers} jugadores analizados en ${data.matchesPlayed} partidos oficiales (${data.season})`
              : "Rendimiento individual acumulado en la competición"}
          </p>
        </div>

        <div className="flex flex-wrap gap-1 p-1 bg-slate-950 rounded-lg border border-white/10">
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[10px] font-mono font-bold uppercase tracking-wider cursor-pointer transition-colors ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-slate-400 hover:text-white hover:bg-white/5"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 gap-2 text-slate-400 text-xs font-mono">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          <span>Calculando líderes de la competición...</span>
        </div>
      ) : rows.length === 0 ? (
        <div className="text-center py-10 text-xs text-slate-500">
          No hay datos suficientes en esta categoría para la temporada seleccionada.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/10 text-[10px] font-mono uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-2 text-center w-10">#</th>
                <th className="py-2.5 px-3">Jugador</th>
                <th className="py-2.5 px-3">Equipo</th>
                <th className="py-2.5 px-2 text-center">PJ (Tit.)</th>
                <th className="py-2.5 px-2 text-center">Min</th>
                {tab === "scorers" && (
                  <>
                    <th className="py-2.5 px-2 text-center text-white">Goles</th>
                    <th className="py-2.5 px-2 text-center">Pen.</th>
                    <th className="py-2.5 px-2 text-center">G/90</th>
                  </>
                )}
                {tab === "impact" && (
                  <th className="py-2.5 px-2 text-center text-white">+/-</th>
                )}
                {tab === "cards" && (
                  <>
                    <th className="py-2.5 px-2 text-center">Amarillas</th>
                    <th className="py-2.5 px-2 text-center">Rojas</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {rows.map((p, idx) => {
                const isOwn = Boolean(clubName) && isSameClubName(p.team_name, clubName);
                return (
                  <tr
                    key={`${tab}-${p.player_name}-${p.team_name}`}
                    className={`transition-colors ${
                      isOwn
                        ? "bg-primary/5 border-l-2 border-l-primary"
                        : "hover:bg-white/[0.02]"
                    }`}
                  >
                    <td className="py-2.5 px-2 text-center font-mono text-slate-500 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-white truncate max-w-[200px]">
                      {p.player_name}
                    </td>
                    <td
                      className={`py-2.5 px-3 truncate max-w-[180px] ${
                        isOwn ? "text-primary font-semibold" : "text-slate-400"
                      }`}
                    >
                      {p.team_name}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-slate-300 tabular-nums">
                      {p.matches_played} ({p.starts})
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-slate-400 tabular-nums">
                      {p.minutes}&apos;
                    </td>
                    {tab === "scorers" && (
                      <>
                        <td className="py-2.5 px-2 text-center font-mono font-bold text-white tabular-nums">
                          {p.goals}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono text-slate-400 tabular-nums">
                          {p.penalties}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono text-slate-300 tabular-nums">
                          {p.goals_per_90.toFixed(2)}
                        </td>
                      </>
                    )}
                    {tab === "impact" && (
                      <td
                        className={`py-2.5 px-2 text-center font-mono font-bold tabular-nums ${
                          p.net_impact > 0
                            ? "text-emerald-400"
                            : p.net_impact < 0
                            ? "text-rose-400"
                            : "text-slate-400"
                        }`}
                      >
                        {p.net_impact > 0 ? `+${p.net_impact}` : p.net_impact}
                      </td>
                    )}
                    {tab === "cards" && (
                      <>
                        <td className="py-2.5 px-2 text-center font-mono text-amber-400 font-bold tabular-nums">
                          {p.yellow_cards}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono text-rose-400 font-bold tabular-nums">
                          {p.red_cards}
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {(tab === "impact") && data && (
            <p className="text-[10px] font-mono text-slate-500 mt-3">
              Filtro mínimo aplicado: {data.minMinutes} minutos disputados.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
