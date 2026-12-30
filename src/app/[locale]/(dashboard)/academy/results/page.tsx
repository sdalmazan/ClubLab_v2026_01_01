"use client";

import { useEffect, useState } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { AcademySubNav } from "@/components/academy/AcademySubNav";
import { Trophy, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface TeamResultRow {
  teamId: string;
  teamName: string;
  category: string | null;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  points: number;
  lastMatchLabel: string | null;
}

export default function AcademyResultsPage() {
  const [rows, setRows] = useState<TeamResultRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function loadResults() {
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user) return;

        const { data: orgRole } = await supabase
          .from("user_organization_roles")
          .select("organization_id")
          .eq("user_id", user.id)
          .limit(1)
          .maybeSingle();

        if (!orgRole?.organization_id) return;

        const { data: teams } = await supabase
          .from("teams")
          .select("id, name, category")
          .eq("organization_id", orgRole.organization_id)
          .order("name", { ascending: true });

        if (!teams || teams.length === 0) return;

        const teamIds = teams.map((t: any) => t.id);
        const { data: matches } = await supabase
          .from("matches")
          .select("team_id, opponent, date, home_score, away_score, is_home")
          .in("team_id", teamIds)
          .order("date", { ascending: false });

        const built: TeamResultRow[] = teams.map((team: any) => {
          const teamMatches = (matches || [])
            .filter((m: any) => m.team_id === team.id && m.home_score !== null && m.away_score !== null)
            .map((m: any) => {
              const goalsFor = m.is_home ? Number(m.home_score) : Number(m.away_score);
              const goalsAgainst = m.is_home ? Number(m.away_score) : Number(m.home_score);
              return { ...m, goals_for: goalsFor, goals_against: goalsAgainst };
            });
          let wins = 0;
          let draws = 0;
          let losses = 0;
          for (const m of teamMatches) {
            if (m.goals_for > m.goals_against) wins++;
            else if (m.goals_for < m.goals_against) losses++;
            else draws++;
          }
          const last = teamMatches[0] || null;
          const lastMatchLabel = last
            ? last.is_home
              ? `${team.name} ${last.goals_for} - ${last.goals_against} ${last.opponent || "Rival"}`
              : `${last.opponent || "Rival"} ${last.goals_against} - ${last.goals_for} ${team.name}`
            : null;

          return {
            teamId: team.id,
            teamName: team.name,
            category: team.category || null,
            played: teamMatches.length,
            wins,
            draws,
            losses,
            points: wins * 3 + draws,
            lastMatchLabel,
          };
        });

        if (!cancelled) {
          setRows(built);
        }
      } catch (err) {
        console.error("Error cargando resultados de cantera:", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadResults();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12 animate-fade-in text-white">
      <PageHeader
        title="Resultados & Clasificaciones de la Cantera"
        description="Resumen unificado de jornadas, marcadores y rendimiento de los equipos del club"
      />
      <AcademySubNav />

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-xs font-mono text-slate-400">
          <Loader2 className="size-4 animate-spin text-primary" />
          Cargando resultados reales...
        </div>
      ) : rows.length === 0 ? (
        <div className="bg-slate-900 border border-white/10 rounded-xl p-10 text-center space-y-2">
          <Trophy className="size-6 text-slate-500 mx-auto" />
          <p className="text-sm font-semibold text-white">Sin equipos ni resultados registrados</p>
          <p className="text-xs text-slate-400">
            Cuando se creen equipos y se registren marcadores oficiales en el club, aparecerán aquí automáticamente.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {rows.map((res) => (
            <div
              key={res.teamId}
              className="bg-slate-900 border border-white/10 rounded-xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase text-slate-200 flex items-center gap-1.5">
                  <Trophy className="size-3.5 text-primary" /> {res.teamName}
                </span>
                {res.category && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/5 text-slate-300 border border-white/10 uppercase">
                    {res.category}
                  </span>
                )}
              </div>

              <div className="p-3 bg-slate-950 rounded-lg border border-white/10 space-y-1">
                <span className="text-[10px] font-mono uppercase text-slate-500 block">
                  Último Resultado:
                </span>
                <span className="text-sm font-semibold text-white block">
                  {res.lastMatchLabel || "Sin partidos disputados"}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs pt-2 border-t border-white/10 font-mono tabular-nums">
                <span className="text-slate-400">
                  PJ {res.played} · {res.wins}G {res.draws}E {res.losses}P
                </span>
                <span className="text-white font-bold">{res.points} pts</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
