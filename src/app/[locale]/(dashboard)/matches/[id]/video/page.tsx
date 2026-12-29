import type { Metadata } from "next";
import { getSquadPlayers } from "@/services/players";
import { createClient } from "@/lib/supabase/server";
import { statsAdmin } from "@/lib/supabase/stats-admin";
import { cookies } from "next/headers";
import { Link } from "@/i18n/routing";
import { ArrowLeft, Video, Film, Trash2, Calendar, MapPin, Award } from "lucide-react";
import { MatchVideoClient } from "./MatchVideoClient";

export const metadata: Metadata = {
  title: "Análisis de Vídeo — ClubLab",
  description: "Herramienta de videoanálisis táctico y cortes de partido",
};

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export default async function MatchVideoPage({ params }: Props) {
  const { id: matchId } = await params;
  const supabase = await createClient();
  
  // 1. Fetch match info from the statistics database
  const { data: match, error: matchErr } = await statsAdmin
    .from("stat_matches")
    .select("*")
    .eq("id", matchId)
    .single();

  if (matchErr || !match) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center bg-slate-900 border border-white/5 rounded-3xl text-slate-400 max-w-md mx-auto mt-12 space-y-4 shadow-2xl">
        <div className="text-rose-500 text-3xl">⚠️</div>
        <h2 className="text-sm font-semibold text-white">El partido solicitado no existe o no ha sido encontrado en el registro.</h2>
        <p className="text-xs text-slate-500">Asegúrate de que el identificador del partido es correcto.</p>
        <Link
          href="/matches"
          className="inline-flex items-center justify-center rounded-xl bg-white/5 border border-white/10 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-300 hover:text-white hover:bg-white/10 transition-colors mt-2"
        >
          Volver a la Lista de Partidos
        </Link>
      </div>
    );
  }

  // 2. Fetch matches scoped strictly to the same season & competition (lightweight columns)
  // + match events + official lineups (for dorsal <-> trackId mapping) in parallel
  const [{ data: allMatches }, { data: matchEvents }, { data: matchLineups }] = await Promise.all([
    statsAdmin
      .from("stat_matches")
      .select(
        "id, matchday, match_date, home_team, away_team, home_score, away_score, venue, season, competition"
      )
      .eq("season", match.season)
      .eq("competition", match.competition)
      .order("match_date", { ascending: false }),
    statsAdmin
      .from("stat_events")
      .select("*")
      .eq("match_id", matchId)
      .order("minute", { ascending: true })
      .order("extra_time", { ascending: true }),
    statsAdmin
      .from("stat_lineups")
      .select("team_name, shirt_number, player_name, is_starter, substituted_in_min, substituted_out_min")
      .eq("match_id", matchId)
      .order("team_name", { ascending: true })
      .order("is_starter", { ascending: false })
      .order("shirt_number", { ascending: true }),
  ]);

  // 3. Retrieve active team context and players
  const { data: { user } } = await supabase.auth.getUser();
  const { data: orgRole } = await supabase
    .from("user_organization_roles")
    .select("team_id")
    .eq("user_id", user?.id)
    .single();

  const cookieStore = await cookies();
  const globalTeamId = cookieStore.get("cl_active_team_id")?.value;
  const resolvedTeamId = globalTeamId || orgRole?.team_id || "";

  // Fetch squad players to allow tagging
  const players = await getSquadPlayers(resolvedTeamId || undefined);

  // Format match title and categories
  const homeName = match.home_team || "Equipo Local";
  const awayName = match.away_team || "Equipo Visitante";
  const hasScore =
    match.home_score !== null &&
    match.away_score !== null &&
    Number(match.home_score) >= 0 &&
    Number(match.away_score) >= 0;

  return (
    <div className="animate-fade-in space-y-6 pb-12 text-slate-100">
      {/* HEADER RAIL */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/5 pb-5">
        <div className="flex items-center gap-3">
          <Link
            href="/matches"
            className="h-9 px-3 bg-slate-900 border border-white/10 hover:bg-white/10 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-white transition-colors shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Volver a Partidos</span>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="bg-primary/20 text-primary border border-primary/30 text-[9px] font-black uppercase px-2 py-0.5 rounded-full">
                {match.competition || "Tercera Federación"}
              </span>
              <span className="text-slate-500 text-[10px]">•</span>
              <span className="text-slate-400 text-xs font-semibold">Jornada {match.matchday}</span>
            </div>
            <h1 className="text-xl font-extrabold text-white tracking-tight flex items-center gap-2 mt-0.5">
              <span>{homeName}</span>
              <span className="text-primary font-black px-1.5 py-0.5 rounded bg-slate-900/80 text-sm font-mono tabular-nums">
                {hasScore ? `${match.home_score} - ${match.away_score}` : "vs"}
              </span>
              <span>{awayName}</span>
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-3.5 text-xs text-slate-400 bg-slate-900/60 border border-white/5 px-4 py-2.5 rounded-2xl">
          <div className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-primary" />
            <span>
              {(() => {
                const matchDateRaw = match.match_date || match.date || match.created_at;
                if (matchDateRaw && !isNaN(new Date(matchDateRaw).getTime()) && new Date(matchDateRaw).getFullYear() > 1970) {
                  return new Date(matchDateRaw).toLocaleDateString("es-ES");
                }
                return typeof matchDateRaw === "string" && matchDateRaw ? matchDateRaw : `Jornada ${match.matchday ?? "-"}`;
              })()}
            </span>
          </div>
          <div className="h-3 w-px bg-white/10" />
          <div className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-slate-500" />
            <span className="truncate max-w-[160px]">{match.venue || "Campo por confirmar"}</span>
          </div>
        </div>
      </div>

      {/* VIDEO CLIENT */}
      <MatchVideoClient
        match={match}
        players={players}
        allMatches={allMatches || []}
        matchEvents={matchEvents || []}
        matchLineups={matchLineups || []}
      />
    </div>
  );
}
