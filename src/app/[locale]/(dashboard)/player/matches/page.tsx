"use client";

import React, { useState, useEffect } from "react";
import { PlayerBottomNav } from "@/components/player/PlayerBottomNav";
import { Trophy, Calendar, Shield, CalendarDays } from "lucide-react";

interface PlayerMatchItem {
  id: string;
  date: string;
  opponent: string;
  competition: string;
  isHome: boolean;
  homeScore: number | null;
  awayScore: number | null;
  clubName: string;
  myStat: {
    minutesPlayed: number;
    isStarter: boolean;
    goals: number;
    assists: number;
    yellowCards: number;
    redCards: number;
  } | null;
}

export default function PlayerMatchesPage() {
  const [selectedSeason, setSelectedSeason] = useState("");
  const [availableSeasons, setAvailableSeasons] = useState<Array<{ id: string; name: string; isActive: boolean }>>([]);
  const [matches, setMatches] = useState<PlayerMatchItem[]>([]);
  const [seasonStats, setSeasonStats] = useState({
    matchesPlayed: 0,
    starts: 0,
    totalMinutes: 0,
    totalGoals: 0,
    totalAssists: 0,
    yellowCards: 0,
    redCards: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadMatches() {
      setLoading(true);
      setError(null);
      try {
        const qs = selectedSeason ? `?season=${encodeURIComponent(selectedSeason)}` : "";
        const res = await fetch(`/api/player/matches${qs}`);
        const data = await res.json();
        if (!active) return;
        if (!res.ok || !data.success) {
          setError(data.error || "No se pudieron cargar tus partidos.");
          setMatches([]);
          return;
        }
        setAvailableSeasons(data.availableSeasons || []);
        if (!selectedSeason && data.activeSeason) {
          setSelectedSeason(data.activeSeason);
        }
        setMatches(data.matches || []);
        setSeasonStats(data.seasonStats || {
          matchesPlayed: 0,
          starts: 0,
          totalMinutes: 0,
          totalGoals: 0,
          totalAssists: 0,
          yellowCards: 0,
          redCards: 0,
        });
      } catch {
        if (active) setError("Error de conexión al cargar partidos.");
      } finally {
        if (active) setLoading(false);
      }
    }
    loadMatches();
    return () => {
      active = false;
    };
  }, [selectedSeason]);

  return (
    <div className="min-h-screen bg-background text-foreground pb-24 px-4 py-6 max-w-lg mx-auto space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <span className="text-[10px] font-mono text-muted-foreground uppercase tracking-wider">
            Competición y Estadísticas
          </span>
          <h1 className="text-xl font-semibold text-foreground tracking-tight">
            Mis Partidos
          </h1>
        </div>
        <div className="p-2.5 bg-card border border-border text-primary rounded-lg">
          <Trophy className="w-5 h-5" />
        </div>
      </div>

      {/* Resumen de temporada */}
      <div className="rounded-lg border border-border bg-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <select
            value={selectedSeason}
            onChange={(e) => setSelectedSeason(e.target.value)}
            className="text-xs font-medium text-foreground bg-background border border-border px-2.5 py-1.5 rounded-md focus:outline-none focus:border-primary cursor-pointer"
          >
            {availableSeasons.length === 0 ? (
              <option value="">Temporada actual</option>
            ) : (
              availableSeasons.map((s) => (
                <option key={s.id} value={s.name}>
                  Temporada {s.name}
                </option>
              ))
            )}
          </select>
          <span className="text-[11px] font-mono tabular-nums text-muted-foreground bg-background px-2.5 py-1 rounded-md border border-border">
            {seasonStats.matchesPlayed} jugados · {seasonStats.starts} tit.
          </span>
        </div>

        <div className="grid grid-cols-4 border border-border rounded-md divide-x divide-border text-center bg-background">
          <div className="py-2.5 px-1">
            <span className="text-base font-mono font-semibold tabular-nums text-foreground block">{seasonStats.totalMinutes}&apos;</span>
            <span className="text-[9px] text-muted-foreground font-medium uppercase tracking-wider">Minutos</span>
          </div>
          <div className="py-2.5 px-1">
            <span className="text-base font-mono font-semibold tabular-nums text-primary block">{seasonStats.totalGoals}</span>
            <span className="text-[9px] text-muted-foreground font-medium uppercase tracking-wider">Goles</span>
          </div>
          <div className="py-2.5 px-1">
            <span className="text-base font-mono font-semibold tabular-nums text-foreground block">{seasonStats.totalAssists}</span>
            <span className="text-[9px] text-muted-foreground font-medium uppercase tracking-wider">Asist.</span>
          </div>
          <div className="py-2.5 px-1">
            <span className="text-base font-mono font-semibold tabular-nums text-amber-400 block">
              {seasonStats.yellowCards + seasonStats.redCards}
            </span>
            <span className="text-[9px] text-muted-foreground font-medium uppercase tracking-wider">Tarj.</span>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-md bg-destructive/10 border border-destructive/25 text-destructive text-xs">
          {error}
        </div>
      )}

      {/* Lista de partidos reales */}
      <div className="space-y-2.5">
        {loading ? (
          <div className="p-6 text-center text-xs text-muted-foreground">
            Cargando partidos de la temporada...
          </div>
        ) : matches.length === 0 ? (
          <div className="p-6 rounded-lg border border-border bg-card text-center space-y-2">
            <CalendarDays className="w-6 h-6 text-muted-foreground mx-auto" />
            <h4 className="text-xs font-medium text-foreground">Sin partidos registrados en {selectedSeason || "esta temporada"}</h4>
            <p className="text-[11px] text-muted-foreground">
              Cuando el cuerpo técnico registre actas oficiales o amistosos, tus minutos y estadísticas aparecerán aquí.
            </p>
          </div>
        ) : (
          matches.map((m) => {
            const homeName = m.isHome ? m.clubName : m.opponent;
            const awayName = m.isHome ? m.opponent : m.clubName;
            const hasScore = m.homeScore != null && m.awayScore != null && m.homeScore >= 0 && m.awayScore >= 0;
            const statusLabel = !m.myStat
              ? "Sin ficha"
              : m.myStat.isStarter
                ? `Titular · ${m.myStat.minutesPlayed}'`
                : m.myStat.minutesPlayed > 0
                  ? `Suplente · ${m.myStat.minutesPlayed}'`
                  : "Convocado · 0'";

            return (
              <div key={m.id} className="rounded-lg border border-border bg-card p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
                  <span className="text-[11px] text-muted-foreground flex items-center gap-1.5 font-mono tabular-nums truncate">
                    <Calendar className="w-3 h-3 text-primary shrink-0" />
                    {m.date} · {m.competition}
                  </span>
                  <span className="text-[10px] font-mono font-medium text-foreground bg-secondary px-2 py-0.5 rounded-md border border-border shrink-0">
                    {statusLabel}
                  </span>
                </div>

                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-xs">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Shield className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    <span className={`truncate ${m.isHome ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
                      {homeName}
                    </span>
                  </div>

                  <div className="font-mono font-semibold tabular-nums px-2.5 py-1 bg-background rounded-md border border-border text-foreground">
                    {hasScore ? `${m.homeScore} - ${m.awayScore}` : "—"}
                  </div>

                  <div className="text-right min-w-0">
                    <span className={`truncate block ${!m.isHome ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
                      {awayName}
                    </span>
                  </div>
                </div>

                {m.myStat && (m.myStat.goals > 0 || m.myStat.assists > 0 || m.myStat.yellowCards > 0 || m.myStat.redCards > 0) && (
                  <div className="flex flex-wrap gap-1.5 pt-1 text-[10px] font-mono tabular-nums">
                    {m.myStat.goals > 0 && (
                      <span className="px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/25">
                        {m.myStat.goals} gol(es)
                      </span>
                    )}
                    {m.myStat.assists > 0 && (
                      <span className="px-2 py-0.5 rounded bg-secondary text-foreground border border-border">
                        {m.myStat.assists} asist.
                      </span>
                    )}
                    {m.myStat.yellowCards > 0 && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20">
                        {m.myStat.yellowCards} amarilla
                      </span>
                    )}
                    {m.myStat.redCards > 0 && (
                      <span className="px-2 py-0.5 rounded bg-destructive/10 text-destructive border border-destructive/20">
                        {m.myStat.redCards} roja
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <PlayerBottomNav />
    </div>
  );
}
