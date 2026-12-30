"use client";

import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  Trophy,
  Calendar,
  MapPin,
  Search,
  ChevronRight,
  ChevronLeft,
  X,
  ShieldAlert,
  TrendingUp,
  Users,
  Gauge,
  Clock,
  Flame,
  CheckCircle2,
  AlertCircle,
  Save,
  ShieldCheck,
  UserCheck,
  AlertTriangle,
  RefreshCw,
  ArrowLeftRight,
  CircleDot,
  Award,
  FileText,
} from "lucide-react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
const ClipExplorer = dynamic(() => import("./ClipExplorer").then((m) => m.ClipExplorer), { ssr: false });
const TeamPerformancePanel = dynamic(() => import("@/components/matches/TeamPerformancePanel").then((m) => m.TeamPerformancePanel), { ssr: false });
const TacticalReportGrid = dynamic(() => import("@/components/matches/TacticalReportGrid").then((m) => m.TacticalReportGrid), { ssr: false });
const LeagueLeadersPanel = dynamic(() => import("@/components/matches/LeagueLeadersPanel").then((m) => m.LeagueLeadersPanel), { ssr: false });
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { createClient } from "@/lib/supabase/client";
import { formatToDDMMAAAA } from "@/lib/utils";
import { isPlayedMatch, isSameClubName } from "@/lib/scouting/teamUtils";

interface Match {
  id: string;
  season: string;
  competition: string;
  matchday: number;
  match_date: string | null;
  home_team: string;
  away_team: string;
  home_score: number | null;
  away_score: number | null;
  venue: string | null;
  status: string;
  federation_id: string;
}

function renderFormattedInline(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="text-white font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return (
        <em key={i} className="text-amber-300/90 not-italic font-mono text-[10px]">
          {part.slice(1, -1)}
        </em>
      );
    }
    return part;
  });
}

export default function MatchesPage() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (typeof document !== "undefined") {
      const match = document.cookie.match(/cl_role_override=([^;]+)/);
      if (match && match[1] === "player") {
        router.replace("/player/matches");
      }
    }
  }, [router]);
  const [supabase] = useState(() => createClient());
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [season, setSeason] = useState("2026/2027");
  const [availableSeasons, setAvailableSeasons] = useState<string[]>(["2026/2027", "2025/2026", "2024/2025"]);
  const [search, setSearch] = useState("");
  const [matchdayFilter, setMatchdayFilter] = useState("all");

  // Tab control: "squad" (Partidos propios) vs "performance" (Rendimiento) vs "stats" (Ranking Plantilla) vs "rival" (Análisis de rival) vs "standings" (Calendario y Clasificación) vs "clips" (Cortes)
  const [activeTab, setActiveTab] = useState<"squad" | "performance" | "stats" | "rival" | "standings" | "clips">("squad");
  const [syncingCalendar, setSyncingCalendar] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [selectedRival, setSelectedRival] = useState("");

  // Standings and matchday navigation state
  const [standingsData, setStandingsData] = useState<any>(null);
  const [standingsLoading, setStandingsLoading] = useState(false);
  const [navMatchday, setNavMatchday] = useState<number>(1);
  const [leagueLeaders, setLeagueLeaders] = useState<any>(null);
  const [leagueLeadersLoading, setLeagueLeadersLoading] = useState(false);

  // Own-team tactical analysis state (for Ranking Plantilla tab)
  const [ownTeamAnalysis, setOwnTeamAnalysis] = useState<any>(null);
  const [ownTeamAnalysisLoading, setOwnTeamAnalysisLoading] = useState(false);
  const [showOwnTeamReport, setShowOwnTeamReport] = useState(false);

  // Match detail modal states
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [matchDetail, setMatchDetail] = useState<any>(null);
  const [matchDetailLoading, setMatchDetailLoading] = useState(false);
  const [matchEventFilter, setMatchEventFilter] = useState<"all" | "goals" | "cards" | "subs">("all");
  const [modalTab, setModalTab] = useState<"details" | "overrides">("details");

  // Overrides local editing state in modal
  const [overrideQuality, setOverrideQuality] = useState<"good" | "bad">("good");
  const [overrideLocalStaff, setOverrideLocalStaff] = useState({
    coach: "",
    assistant: "",
    physio: "",
    fitness_coach: "",
  });
  const [overrideVisitorStaff, setOverrideVisitorStaff] = useState({
    coach: "",
    assistant: "",
    physio: "",
    fitness_coach: "",
  });
  const [overrideAssists, setOverrideAssists] = useState<Record<string, string>>({});
  const [overrideGoalScorers, setOverrideGoalScorers] = useState<Record<string, string>>({});
  const [overrideCards, setOverrideCards] = useState<Record<string, "protesta" | "violencia" | "lance">>({});
  const [overridePlayerPositions, setOverridePlayerPositions] = useState<Record<string, string>>({});
  const [savingOverrides, setSavingOverrides] = useState(false);

  // Squad Stats (Goles & Asistencias) state
  const [squadStats, setSquadStats] = useState<any[]>([]);
  const [squadStatsLoading, setSquadStatsLoading] = useState(false);
  const [squadStatsFilter, setSquadStatsFilter] = useState<"all" | "scorers" | "assistants" | "combined">("all");

  // Rival analysis metrics state
  const [rivalAnalysis, setRivalAnalysis] = useState<any>(null);
  const [rivalAnalysisLoading, setRivalAnalysisLoading] = useState(false);

  const tableContainerRef = useRef<HTMLDivElement>(null);
  const topScrollRef = useRef<HTMLDivElement>(null);
  const [tableScrollWidth, setTableScrollWidth] = useState(1200);

  useEffect(() => {
    setMounted(true);
  }, []);

  const [squadPlayers, setSquadPlayers] = useState<any[]>([]);
  const [clubName, setClubName] = useState<string>("");

  useEffect(() => {
    async function loadClubName() {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const { data: orgRole } = await supabase
          .from("user_organization_roles")
          .select("organizations(name)")
          .eq("user_id", user.id)
          .limit(1)
          .maybeSingle();
        const orgRec = Array.isArray((orgRole as any)?.organizations)
          ? (orgRole as any).organizations[0]
          : (orgRole as any)?.organizations;
        if (orgRec?.name) {
          setClubName(String(orgRec.name));
        }
      } catch (err) {
        console.error("Error loading club name:", err);
      }
    }
    loadClubName();
  }, [supabase]);

  useEffect(() => {
    fetch("/api/players")
      .then((res) => res.json())
      .then((data) => {
        if (data?.players && Array.isArray(data.players)) {
          setSquadPlayers(data.players);
        }
      })
      .catch((err) => console.error("Error loading squad players in matches:", err));
  }, []);

  function normalizeSeasonName(name: string): string {
    if (!name) return "2026/2027";
    const cleaned = name.trim();
    if (cleaned === "2026/27" || cleaned === "2026/2027") return "2026/2027";
    if (cleaned === "2025/26" || cleaned === "2025/2026") return "2025/2026";
    if (cleaned === "2024/25" || cleaned === "2024/2025") return "2024/2025";
    return cleaned;
  }

  // Fetch seasons dynamically and determine active season
  useEffect(() => {
    async function loadSeasons() {
      try {
        const { data: seasonsList } = await supabase
          .from("seasons")
          .select("id, name")
          .order("name", { ascending: false });

        if (seasonsList) {
          const rawNames = seasonsList.map((s) => normalizeSeasonName(s.name));
          const defaultSeasons = ["2026/2027", "2025/2026", "2024/2025"];
          const uniqueSeasons = Array.from(new Set([...rawNames, ...defaultSeasons]))
            .filter(Boolean)
            .sort()
            .reverse();
          setAvailableSeasons(uniqueSeasons);

          // Get active season from cookie
          const cookieValue = document.cookie
            .split("; ")
            .find((row) => row.startsWith("cl_active_season_id="))
            ?.split("=")[1];

          if (cookieValue) {
            const matchS = seasonsList.find((s) => s.id === cookieValue);
            if (matchS) {
              setSeason(normalizeSeasonName(matchS.name));
            }
          }
        }
      } catch (err) {
        console.error("Error loading seasons:", err);
      }
    }
    loadSeasons();
  }, [supabase]);

  // Fetch matches
  useEffect(() => {
    async function loadMatches() {
      try {
        setLoading(true);
        const res = await fetch(
          `/api/scouting/matches?season=${encodeURIComponent(season)}&competition=Tercera Federación - Grupo 8`
        );
        if (res.ok) {
          const data = await res.json();
          setMatches(data || []);

          // Default select first rival once loaded
          if (data && data.length > 0) {
            const opponents = getOpponentsList(data);
            if (opponents.length > 0 && !selectedRival) {
              setSelectedRival(opponents[0]);
            }
          }
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    loadMatches();
  }, [season]);

  const DEFAULT_COMPETITION = "Tercera Federación - Grupo 8";

  // Fetch rival analysis metrics
  const fetchRivalAnalysis = async () => {
    if (!selectedRival) return;
    try {
      setRivalAnalysisLoading(true);
      const res = await fetch(
        `/api/scouting/rival-analysis?rivalName=${encodeURIComponent(
          selectedRival
        )}&season=${encodeURIComponent(season)}&competition=${encodeURIComponent(DEFAULT_COMPETITION)}`
      );
      if (res.ok) {
        const data = await res.json();
        setRivalAnalysis(data);
      } else {
        setRivalAnalysis(null);
      }
    } catch (err) {
      console.error(err);
      setRivalAnalysis(null);
    } finally {
      setRivalAnalysisLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === "rival" && selectedRival) {
      fetchRivalAnalysis();
    }
  }, [selectedRival, season, activeTab]);

  // Fetch full league standings & matchday fixtures
  const fetchStandings = async (targetJornada?: number) => {
    try {
      setStandingsLoading(true);
      const url = targetJornada
        ? `/api/scouting/standings?season=${encodeURIComponent(season)}&matchday=${targetJornada}`
        : `/api/scouting/standings?season=${encodeURIComponent(season)}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setStandingsData(data);
        if (data.selectedMatchday) {
          setNavMatchday(data.selectedMatchday);
        }
      }
    } catch (err) {
      console.error("Error fetching standings:", err);
    } finally {
      setStandingsLoading(false);
    }
  };

  const fetchLeagueLeaders = async () => {
    try {
      setLeagueLeadersLoading(true);
      const res = await fetch(
        `/api/scouting/league-leaders?season=${encodeURIComponent(season)}&competition=${encodeURIComponent("Tercera Federación - Grupo 8")}`
      );
      if (res.ok) {
        const data = await res.json();
        setLeagueLeaders(data);
      } else {
        setLeagueLeaders(null);
      }
    } catch {
      setLeagueLeaders(null);
    } finally {
      setLeagueLeadersLoading(false);
    }
  };

  const fetchOwnTeamAnalysis = async () => {
    if (!clubName) return;
    try {
      setOwnTeamAnalysisLoading(true);
      const res = await fetch(
        `/api/scouting/rival-analysis?rivalName=${encodeURIComponent(clubName)}&season=${encodeURIComponent(season)}&competition=${encodeURIComponent(DEFAULT_COMPETITION)}&isOwn=1`
      );
      if (res.ok) {
        const data = await res.json();
        setOwnTeamAnalysis(data && data.matchesPlayed > 0 ? data : null);
      } else {
        setOwnTeamAnalysis(null);
      }
    } catch {
      setOwnTeamAnalysis(null);
    } finally {
      setOwnTeamAnalysisLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === "standings") {
      fetchStandings();
      fetchLeagueLeaders();
    }
  }, [season, activeTab]);

  useEffect(() => {
    if (activeTab === "stats" && clubName) {
      fetchOwnTeamAnalysis();
    }
  }, [season, activeTab, clubName]);

  // Auto-scroll to active matchday row in Partidos Propios (squad) tab
  useEffect(() => {
    if (activeTab === "squad" && matches.length > 0) {
      const playedMatches = matches.filter((m) => isPlayedMatch(m));
      const activeJornada = playedMatches.length > 0
        ? Math.min(34, Math.max(...playedMatches.map((m) => m.matchday)) + 1)
        : 1;

      const timer = setTimeout(() => {
        const rowEl = document.getElementById(`match-row-j${activeJornada}`);
        if (rowEl) {
          rowEl.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 350);
      return () => clearTimeout(timer);
    }
  }, [activeTab, matches]);

  const handleMatchdayNavChange = (jornada: number) => {
    setNavMatchday(jornada);
    fetchStandings(jornada);
  };

  // Sync scrollbars
  useEffect(() => {
    const tableEl = tableContainerRef.current;
    const topScrollEl = topScrollRef.current;
    if (!tableEl || !topScrollEl) return;

    let isSyncing = false;
    const syncTable = () => {
      if (isSyncing) return;
      isSyncing = true;
      topScrollEl.scrollLeft = tableEl.scrollLeft;
      isSyncing = false;
    };
    const syncTop = () => {
      if (isSyncing) return;
      isSyncing = true;
      tableEl.scrollLeft = topScrollEl.scrollLeft;
      isSyncing = false;
    };

    tableEl.addEventListener("scroll", syncTable);
    topScrollEl.addEventListener("scroll", syncTop);
    return () => {
      tableEl.removeEventListener("scroll", syncTable);
      topScrollEl.removeEventListener("scroll", syncTop);
    };
  }, [matches, activeTab, selectedRival]);

  // Resize observer
  useEffect(() => {
    const tableEl = tableContainerRef.current?.querySelector("table");
    if (!tableEl) return;
    const obs = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setTableScrollWidth(entry.target.scrollWidth);
      }
    });
    obs.observe(tableEl);
    return () => obs.disconnect();
  }, [matches, activeTab, selectedRival]);

  // Fetch squad goals & assists statistics
  const fetchSquadStats = async () => {
    try {
      setSquadStatsLoading(true);
      const res = await fetch(
        `/api/scouting/squad-stats?season=${encodeURIComponent(season)}&competition=${encodeURIComponent(DEFAULT_COMPETITION)}`
      );
      if (res.ok) {
        const data = await res.json();
        setSquadStats(data || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSquadStatsLoading(false);
    }
  };

  useEffect(() => {
    fetchSquadStats();
  }, [season]);

  async function fetchMatchDetail(matchId: string) {
    try {
      setSelectedMatchId(matchId);
      setMatchDetailLoading(true);
      setMatchEventFilter("all");
      setModalTab("details");
      const res = await fetch(`/api/scouting/matches/${matchId}`);
      if (!res.ok) throw new Error("Match details fetch failed");
      const data = await res.json();
      setMatchDetail(data);

      // Initialize overrides local state
      const sc = data.scouting || {};
      setOverrideQuality(sc.overrides?.acta_quality || "good");
      setOverrideLocalStaff({
        coach: sc.local_staff?.coach || "",
        assistant: sc.local_staff?.assistant || "",
        physio: sc.local_staff?.physio || "",
        fitness_coach: sc.local_staff?.fitness_coach || "",
      });
      setOverrideVisitorStaff({
        coach: sc.visitor_staff?.coach || "",
        assistant: sc.visitor_staff?.assistant || "",
        physio: sc.visitor_staff?.physio || "",
        fitness_coach: sc.visitor_staff?.fitness_coach || "",
      });
      setOverrideAssists(sc.overrides?.assistances || {});
      setOverrideGoalScorers(sc.overrides?.goal_scorers || {});
      setOverrideCards(sc.overrides?.card_classifications || {});
      setOverridePlayerPositions(sc.overrides?.player_positions || {});
    } catch (err) {
      console.error(err);
    } finally {
      setMatchDetailLoading(false);
    }
  }

  // Open match detail modal on mount if matchId query param is present
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const mId = params.get("matchId");
      if (mId) {
        fetchMatchDetail(mId);
      }
    }
  }, []);

  const handleSaveOverrides = async () => {
    if (!selectedMatchId) return;
    try {
      setSavingOverrides(true);
      const payload = {
        matchId: selectedMatchId,
        overrides: {
          acta_quality: overrideQuality,
          assistances: overrideAssists,
          goal_scorers: overrideGoalScorers,
          card_classifications: overrideCards,
          player_positions: overridePlayerPositions,
        },
        staff: {
          local_staff: overrideLocalStaff,
          visitor_staff: overrideVisitorStaff,
        },
      };

      const res = await fetch("/api/scouting/overrides", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        // Refresh match detail view, squad stats, and rival analysis
        await fetchMatchDetail(selectedMatchId);
        await fetchSquadStats();
        await fetchRivalAnalysis();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSavingOverrides(false);
    }
  };

  // Normalize own-club display name dynamically from organizations.name
  const isOwnClub = (name: string) => Boolean(clubName) && isSameClubName(name, clubName);
  const displayTeamName = (name: string) => {
    if (isOwnClub(name)) return clubName;
    return name;
  };

  // Helper to extract unique opponents list
  const getOpponentsList = (matchList: Match[] = matches) => {
    const teams = new Set<string>();
    for (const m of matchList) {
      const home = displayTeamName(m.home_team);
      const away = displayTeamName(m.away_team);
      if (!isOwnClub(home)) teams.add(home);
      if (!isOwnClub(away)) teams.add(away);
    }
    return Array.from(teams).sort();
  };

  const getFilteredMatchEvents = () => {
    if (!matchDetail || !matchDetail.events) return [];
    if (matchEventFilter === "all") return matchDetail.events;
    if (matchEventFilter === "goals")
      return matchDetail.events.filter((e: any) =>
        ["goal", "own_goal", "penalty_goal"].includes(e.event_type)
      );
    if (matchEventFilter === "cards")
      return matchDetail.events.filter((e: any) => e.event_type.includes("card"));
    if (matchEventFilter === "subs")
      return matchDetail.events.filter((e: any) => e.event_type.includes("substitution"));
    return matchDetail.events;
  };

  // Filter matches list based on active tab and sort with most recent past match at the top
  const getMatchesToRender = () => {
    let list = matches;
    if (activeTab === "squad") {
      list = clubName
        ? matches.filter((m) => isOwnClub(m.home_team) || isOwnClub(m.away_team))
        : matches;
    } else if (selectedRival) {
      list = matches.filter(
        (m) =>
          isSameClubName(m.home_team, selectedRival) ||
          isSameClubName(m.away_team, selectedRival)
      );
    }

    const filtered = list.filter((m) => {
      const home = displayTeamName(m.home_team).toLowerCase();
      const away = displayTeamName(m.away_team).toLowerCase();
      const term = search.toLowerCase();
      const matchesSearch = home.includes(term) || away.includes(term);
      const matchesJornada = matchdayFilter === "all" || m.matchday.toString() === matchdayFilter;

      return matchesSearch && matchesJornada;
    });

    const pastMatches: Match[] = [];
    const futureMatches: Match[] = [];

    for (const m of filtered) {
      const isPlayed = isPlayedMatch(m);
      if (isPlayed) {
        pastMatches.push(m);
      } else {
        futureMatches.push(m);
      }
    }

    // Past matches: most recent past match at top -> descending
    pastMatches.sort((a, b) => {
      if (a.match_date && b.match_date && a.match_date !== b.match_date) {
        return new Date(b.match_date).getTime() - new Date(a.match_date).getTime();
      }
      return b.matchday - a.matchday;
    });

    // Future matches: upcoming matches ascending (nearest future match first)
    futureMatches.sort((a, b) => {
      if (a.match_date && b.match_date && a.match_date !== b.match_date) {
        return new Date(a.match_date).getTime() - new Date(b.match_date).getTime();
      }
      return a.matchday - b.matchday;
    });

    return [...pastMatches, ...futureMatches];
  };

  const calculatedMatches = getMatchesToRender();
  const opponentsList = getOpponentsList();
  const uniqueMatchdays = Array.from(new Set(matches.map((m) => m.matchday))).sort((a, b) => a - b);

  return (
    <div className="animate-fade-in space-y-6 pb-12 text-slate-100">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-slate-900 border border-white/10 flex items-center justify-center text-primary shrink-0">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight leading-none">
              Calendario y Scouting
            </h1>
            <p className="text-slate-400 text-xs mt-1">
              Historial de encuentros oficiales, actas arbitrales y analítica de rendimiento.
            </p>
          </div>
        </div>

        {/* Season Selector + Calendar Sync */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncingCalendar}
            onClick={async () => {
              setSyncingCalendar(true);
              setSyncFeedback(null);
              try {
                const res = await fetch("/api/scouting/sync-calendar", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ season }),
                });
                const payload = await res.json().catch(() => ({}));
                if (res.ok) {
                  setSyncFeedback(
                    `Calendario sincronizado: ${payload.created ?? 0} creados · ${payload.updated ?? 0} actualizados`
                  );
                } else {
                  setSyncFeedback(payload?.error || "Error al sincronizar calendario");
                }
              } catch {
                setSyncFeedback("Error de red al sincronizar calendario");
              } finally {
                setSyncingCalendar(false);
                setTimeout(() => setSyncFeedback(null), 6000);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 hover:bg-primary/20 px-3 py-2 text-[11px] font-mono font-bold uppercase tracking-wider text-primary transition-colors disabled:opacity-50 cursor-pointer"
          >
            {syncingCalendar ? "Sincronizando..." : "Sincronizar Calendario"}
          </button>
          <span className="text-[10px] font-mono text-slate-500 uppercase tracking-wider">Temporada:</span>
          <Select value={season} onValueChange={(val) => setSeason(val ?? season)}>
            <SelectTrigger className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {availableSeasons.map((s) => (
                <SelectItem key={s} value={s}>
                  Temporada {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {syncFeedback && (
        <div className="rounded-lg border border-primary/30 bg-primary/10 px-4 py-2 text-xs font-mono text-primary">
          {syncFeedback}
        </div>
      )}

      {/* ── PRE-MATCH BRIEFING HERO CARD (REAL UPCOMING FIXTURE) ── */}
      {(() => {
        const ownUpcoming = matches
          .filter(
            (m) =>
              !isPlayedMatch(m) &&
              (!clubName || isOwnClub(m.home_team) || isOwnClub(m.away_team))
          )
          .sort((a, b) => a.matchday - b.matchday);
        const nextMatch = ownUpcoming[0] || null;
        const nextRivalName = nextMatch
          ? isOwnClub(nextMatch.home_team)
            ? displayTeamName(nextMatch.away_team)
            : displayTeamName(nextMatch.home_team)
          : null;

        const totalSquad = squadPlayers.length;
        const injuredBajas = squadPlayers.filter((p: any) => p.active_injury?.status === "active").length;
        const rtpReadapt = squadPlayers.filter((p: any) => p.active_injury?.status === "readaptation" || p.physical_status === "yellow").length;
        const aptosAvailable = Math.max(0, totalSquad - injuredBajas - rtpReadapt);

        return (
          <div className="bg-slate-900 border border-white/10 rounded-xl p-5 md:p-6 space-y-4 text-white">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${nextMatch ? "bg-emerald-400" : "bg-slate-500"}`} />
                  <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-widest">
                    {nextMatch ? `Próximo Partido • Jornada ${nextMatch.matchday}` : "Pre-Match Hub"}
                  </span>
                </div>
                {nextMatch ? (
                  <>
                    <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                      {displayTeamName(nextMatch.home_team)}{" "}
                      <span className="text-slate-500 font-normal font-mono text-base">vs</span>{" "}
                      {displayTeamName(nextMatch.away_team)}
                    </h2>
                    <div className="flex items-center gap-4 text-xs text-slate-400 flex-wrap">
                      <span className="flex items-center gap-1.5 font-mono">
                        <Calendar className="size-3.5 text-primary" />
                        {nextMatch.match_date ? formatToDDMMAAAA(nextMatch.match_date) : "Fecha por confirmar"}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <MapPin className="size-3.5 text-primary" />
                        {nextMatch.venue || "Estadio por confirmar"}
                      </span>
                      <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded border border-white/10 bg-white/5 text-slate-300">
                        {nextMatch.competition}
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <h2 className="text-lg font-bold text-white tracking-tight">
                      Sin próximo partido pendiente en {season}
                    </h2>
                    <p className="text-xs text-slate-400">
                      Cuando el calendario federativo tenga encuentros pendientes, aparecerán aquí con acceso directo al informe de rival.
                    </p>
                  </>
                )}
              </div>

              {/* Real squad availability status */}
              <div className="flex items-center gap-2 bg-slate-950 border border-white/10 rounded-lg p-2.5 shrink-0">
                <div className="text-center px-2">
                  <span className="text-sm font-mono font-bold text-emerald-400 block tabular-nums">{aptosAvailable}</span>
                  <span className="text-[9px] text-slate-400 font-mono uppercase">Aptos</span>
                </div>
                <div className="h-6 w-px bg-white/10" />
                <div className="text-center px-2">
                  <span className="text-sm font-mono font-bold text-amber-400 block tabular-nums">{rtpReadapt}</span>
                  <span className="text-[9px] text-slate-400 font-mono uppercase">RTP</span>
                </div>
                <div className="h-6 w-px bg-white/10" />
                <div className="text-center px-2">
                  <span className="text-sm font-mono font-bold text-rose-400 block tabular-nums">{injuredBajas}</span>
                  <span className="text-[9px] text-slate-400 font-mono uppercase">Bajas</span>
                </div>
              </div>
            </div>

            {nextRivalName && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-slate-400">
                  Consulta el informe táctico real de <span className="text-white font-semibold">{nextRivalName}</span> calculado desde las actas oficiales de la temporada {season}.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRival(nextRivalName);
                    setActiveTab("rival");
                    setSearch("");
                    setMatchdayFilter("all");
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 hover:bg-primary/20 px-3.5 py-2 text-xs font-mono font-bold uppercase tracking-wider text-primary transition-colors cursor-pointer shrink-0"
                >
                  Analizar Rival →
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {/* Tabs Menu */}
      <div className="flex gap-1 border-b border-white/10 overflow-x-auto">
        <button
          onClick={() => {
            setActiveTab("squad");
            setSearch("");
            setMatchdayFilter("all");
          }}
          className={`pb-2.5 px-3.5 text-[11px] font-mono font-bold uppercase tracking-wider relative transition-colors cursor-pointer shrink-0 ${
            activeTab === "squad" ? "text-white" : "text-slate-500 hover:text-slate-200"
          }`}
        >
          Partidos Propios{clubName ? ` (${clubName})` : ""}
          {activeTab === "squad" && (
            <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary" />
          )}
        </button>
        <button
          onClick={() => {
            setActiveTab("stats");
            fetchSquadStats();
          }}
          className={`pb-2.5 px-3.5 text-[11px] font-mono font-bold uppercase tracking-wider relative transition-colors cursor-pointer shrink-0 ${
            activeTab === "stats" ? "text-white" : "text-slate-500 hover:text-slate-200"
          }`}
        >
          Estadísticas Plantilla
          {activeTab === "stats" && (
            <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary" />
          )}
        </button>
        <button
          onClick={() => {
            setActiveTab("rival");
            setSearch("");
            setMatchdayFilter("all");
            if (opponentsList.length > 0 && !selectedRival) {
              setSelectedRival(opponentsList[0]);
            }
          }}
          className={`pb-2.5 px-3.5 text-[11px] font-mono font-bold uppercase tracking-wider relative transition-colors cursor-pointer shrink-0 ${
            activeTab === "rival" ? "text-white" : "text-slate-500 hover:text-slate-200"
          }`}
        >
          Análisis de Rival
          {activeTab === "rival" && (
            <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary" />
          )}
        </button>
        <button
          onClick={() => {
            setActiveTab("standings");
            setSearch("");
            setMatchdayFilter("all");
            fetchStandings();
          }}
          className={`pb-2.5 px-3.5 text-[11px] font-mono font-bold uppercase tracking-wider relative transition-colors cursor-pointer shrink-0 ${
            activeTab === "standings" ? "text-white" : "text-slate-500 hover:text-slate-200"
          }`}
        >
          Calendario y Clasificación
          {activeTab === "standings" && (
            <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary" />
          )}
        </button>
        <button
          onClick={() => {
            setActiveTab("clips");
          }}
          className={`pb-2.5 px-3.5 text-[11px] font-mono font-bold uppercase tracking-wider relative transition-colors cursor-pointer shrink-0 ${
            activeTab === "clips" ? "text-white" : "text-slate-500 hover:text-slate-200"
          }`}
        >
          Historial de Cortes
          {activeTab === "clips" && (
            <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary" />
          )}
        </button>
        <button
          onClick={() => {
            setActiveTab("performance");
          }}
          className={`pb-2.5 px-3.5 text-[11px] font-mono font-bold uppercase tracking-wider relative transition-colors cursor-pointer shrink-0 ${
            activeTab === "performance" ? "text-white" : "text-slate-500 hover:text-slate-200"
          }`}
        >
          Rendimiento del Club
          {activeTab === "performance" && (
            <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary" />
          )}
        </button>
      </div>

      {/* TEAM PERFORMANCE PANEL */}
      {activeTab === "performance" && (
        <TeamPerformancePanel season={season} competition={DEFAULT_COMPETITION} onSelectSeason={(s) => setSeason(s)} />
      )}

      {/* CLIPS EXPLORER PANEL */}
      {activeTab === "clips" && (
        <ClipExplorer allMatches={matches} squadPlayers={squadPlayers} season={season} />
      )}

      {/* SQUAD STATS (GOALS & ASSISTS RANKING + OWN-TEAM TACTICAL ANALYSIS) PANEL */}
      {activeTab === "stats" && (
        <div className="space-y-6">
          {/* Editorial Carbon Header & KPI Strip */}
          <div className="bg-slate-900 border border-white/10 p-5 rounded-xl space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-white/5 text-slate-300 border border-white/10 text-[10px] font-mono uppercase tracking-wider">
                    Estadísticas oficiales
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">
                    {season}
                  </span>
                </div>
                <h2 className="text-lg font-bold text-white tracking-tight">
                  Estadísticas de la plantilla
                </h2>
                <p className="text-xs text-slate-400 max-w-2xl">
                  Acumulados de la plantilla con autoría de goles y asistencias auditadas en las actas, junto al análisis táctico colectivo.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  fetchSquadStats();
                  fetchOwnTeamAnalysis();
                }}
                disabled={squadStatsLoading || ownTeamAnalysisLoading}
                className="px-3.5 py-2 bg-slate-950 hover:bg-white/5 border border-white/10 text-slate-200 rounded-lg text-xs font-mono uppercase tracking-wider transition-colors flex items-center gap-2 self-start md:self-auto cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${squadStatsLoading || ownTeamAnalysisLoading ? "animate-spin text-primary" : "text-slate-400"}`}
                />
                <span>Actualizar</span>
              </button>
            </div>

            {(() => {
              const totalTeamGoals = squadStats.reduce((acc, p) => acc + (p.goals || 0), 0);
              const totalTeamAssists = squadStats.reduce((acc, p) => acc + (p.assists || 0), 0);
              const topScorer = squadStats.slice().sort((a, b) => (b.goals || 0) - (a.goals || 0))[0];
              const topAssistant = squadStats.slice().sort((a, b) => (b.assists || 0) - (a.assists || 0))[0];

              return (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="p-3.5 bg-slate-950 rounded-lg border border-white/10">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 block">
                      Goles equipo
                    </span>
                    <span className="text-2xl font-mono font-bold text-white tabular-nums block mt-1">
                      {totalTeamGoals}
                    </span>
                  </div>

                  <div className="p-3.5 bg-slate-950 rounded-lg border border-white/10">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 block">
                      Asistencias
                    </span>
                    <span className="text-2xl font-mono font-bold text-white tabular-nums block mt-1">
                      {totalTeamAssists}
                    </span>
                  </div>

                  <div className="p-3.5 bg-slate-950 rounded-lg border border-white/10">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 block">
                      Máximo goleador
                    </span>
                    <span className="text-sm font-semibold text-white truncate block mt-1.5">
                      {topScorer && topScorer.goals > 0 ? (
                        <>
                          {topScorer.player_name}{" "}
                          <span className="font-mono text-primary tabular-nums">({topScorer.goals})</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </span>
                  </div>

                  <div className="p-3.5 bg-slate-950 rounded-lg border border-white/10">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 block">
                      Máximo asistente
                    </span>
                    <span className="text-sm font-semibold text-white truncate block mt-1.5">
                      {topAssistant && topAssistant.assists > 0 ? (
                        <>
                          {topAssistant.player_name}{" "}
                          <span className="font-mono text-primary tabular-nums">({topAssistant.assists})</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </span>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Own-Team Tactical Analysis (Rival-report style + Impacto Jugadores) */}
          {ownTeamAnalysisLoading ? (
            <div className="bg-slate-900 border border-white/10 rounded-xl p-8 flex items-center justify-center gap-2 text-xs font-mono text-slate-400">
              <RefreshCw className="h-4 w-4 animate-spin text-primary" />
              <span>Calculando análisis táctico e impacto ON/OFF del equipo...</span>
            </div>
          ) : ownTeamAnalysis ? (
            <div className="space-y-3">
              <TacticalReportGrid
                analysis={ownTeamAnalysis}
                title={`Análisis técnico · ${clubName || "Equipo"}`}
                defaultTab="impact"
              />
              {ownTeamAnalysis.executiveReport && (
                <div className="bg-slate-900 border border-white/10 rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowOwnTeamReport(!showOwnTeamReport)}
                    className="w-full px-4 py-3 flex items-center justify-between text-xs font-mono font-bold uppercase tracking-wider text-slate-300 hover:text-white cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <FileText className="h-3.5 w-3.5 text-primary" />
                      Informe técnico escrito del equipo
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {showOwnTeamReport ? "Ocultar" : "Ver informe"}
                    </span>
                  </button>
                  {showOwnTeamReport && (
                    <div className="px-5 pb-5 pt-2 border-t border-white/10 text-slate-300 text-xs leading-relaxed space-y-3 whitespace-pre-wrap">
                      {ownTeamAnalysis.executiveReport.split("\n\n").map((para: string, idx: number) => {
                        if (para.startsWith("#")) {
                          return (
                            <h4
                              key={idx}
                              className="text-[11px] font-mono font-bold uppercase text-primary tracking-wider pt-2 first:pt-0 border-b border-white/5 pb-1"
                            >
                              {para.replace(/#/g, "").trim()}
                            </h4>
                          );
                        }
                        if (para.startsWith("-")) {
                          return (
                            <ul key={idx} className="space-y-1.5 pl-3 border-l border-white/10">
                              {para.split("\n").map((li, lidx) => (
                                <li key={lidx} className="text-slate-300">
                                  {renderFormattedInline(li.replace(/^-/, "").trim())}
                                </li>
                              ))}
                            </ul>
                          );
                        }
                        return <p key={idx}>{renderFormattedInline(para)}</p>;
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : null}

          {/* Filters Bar */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-slate-900 p-3 rounded-xl border border-white/10">
            <div className="flex items-center gap-1 overflow-x-auto w-full sm:w-auto p-0.5 bg-slate-950 rounded-lg border border-white/10">
              {[
                { id: "all", label: `Todos (${squadStats.length})` },
                { id: "scorers", label: `Goleadores (${squadStats.filter((p) => p.goals > 0).length})` },
                { id: "assistants", label: `Asistentes (${squadStats.filter((p) => p.assists > 0).length})` },
                { id: "combined", label: `G+A (${squadStats.filter((p) => p.total_contributions > 0).length})` },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSquadStatsFilter(opt.id as any)}
                  className={`px-3 py-1.5 rounded-md text-[10px] font-mono font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap ${
                    squadStatsFilter === opt.id
                      ? "bg-primary text-primary-foreground"
                      : "text-slate-400 hover:text-white hover:bg-white/5"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <span className="text-[11px] text-slate-500">
              Abre cualquier acta para auditar autoría de goles o añadir asistencias.
            </span>
          </div>

          {/* Ranking Table */}
          {squadStatsLoading ? (
            <div className="flex flex-col items-center justify-center py-20 bg-slate-900 border border-white/10 rounded-xl">
              <div className="animate-spin rounded-full h-6 w-6 border-2 border-primary border-t-transparent" />
              <p className="text-xs font-mono text-slate-500 mt-3">Compilando estadísticas de plantilla...</p>
            </div>
          ) : squadStats.length === 0 ? (
            <div className="text-center py-16 bg-slate-900 border border-white/10 rounded-xl text-slate-500 text-xs">
              No hay datos de jugadores disponibles para esta temporada.
            </div>
          ) : (
            <div className="bg-slate-900 border border-white/10 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-950 border-b border-white/10 text-[10px] font-mono uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4 w-12 text-center">#</th>
                      <th className="py-3 px-4">Jugador</th>
                      <th className="py-3 px-4 text-center">PJ (Tit.)</th>
                      <th className="py-3 px-4 text-center">Goles</th>
                      <th className="py-3 px-4 text-center">Asist.</th>
                      <th className="py-3 px-4 text-center text-white">G+A</th>
                      <th className="py-3 px-4 min-w-[160px]">Aportación</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {(() => {
                      let filtered = squadStats;
                      if (squadStatsFilter === "scorers") filtered = squadStats.filter((p) => p.goals > 0);
                      if (squadStatsFilter === "assistants") filtered = squadStats.filter((p) => p.assists > 0);
                      if (squadStatsFilter === "combined") filtered = squadStats.filter((p) => p.total_contributions > 0);

                      const maxContribution = Math.max(...squadStats.map((p) => p.total_contributions || 0), 1);

                      return filtered.map((player: any, idx: number) => {
                        const pct = Math.min(100, Math.round((player.total_contributions / maxContribution) * 100));

                        return (
                          <tr key={player.player_name} className="hover:bg-white/[0.02] transition-colors">
                            <td className="py-3 px-4 text-center font-mono text-slate-500 tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2.5">
                                <span className="size-6 rounded bg-slate-950 text-slate-300 border border-white/10 flex items-center justify-center text-[10px] font-mono font-bold tabular-nums shrink-0">
                                  {player.shirt_number ?? "—"}
                                </span>
                                <div>
                                  <span className="font-medium text-white block">{player.player_name}</span>
                                  {player.penalty_goals > 0 && (
                                    <span className="text-[10px] font-mono text-slate-500">
                                      {player.penalty_goals} pen.
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-center font-mono text-slate-300 tabular-nums">
                              {player.matches_played} ({player.starts})
                            </td>
                            <td className="py-3 px-4 text-center font-mono font-bold tabular-nums text-emerald-400">
                              {player.goals > 0 ? player.goals : <span className="text-slate-600 font-normal">0</span>}
                            </td>
                            <td className="py-3 px-4 text-center font-mono font-bold tabular-nums text-sky-400">
                              {player.assists > 0 ? player.assists : <span className="text-slate-600 font-normal">0</span>}
                            </td>
                            <td className="py-3 px-4 text-center font-mono font-bold tabular-nums text-white">
                              {player.total_contributions > 0 ? (
                                player.total_contributions
                              ) : (
                                <span className="text-slate-600 font-normal">0</span>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2">
                                <div className="h-1.5 flex-1 bg-slate-800 rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-primary rounded-full transition-all duration-300"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="text-[10px] font-mono text-slate-500 tabular-nums w-8 text-right">
                                  {pct}%
                                </span>
                              </div>
                            </td>
                          </tr>
                        );
                      });
                    })()}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* RIVAL ANALYSIS PANEL */}
      {activeTab === "rival" && (
        <div className="space-y-6">
          {/* Rival selector header */}
          <div className="bg-slate-900 p-5 rounded-xl border border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5 w-full md:max-w-xs">
              <label className="text-[10px] text-slate-500 font-mono uppercase tracking-wider block">
                Rival a analizar
              </label>
              <Select value={selectedRival} onValueChange={(val) => setSelectedRival(val ?? "")}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {opponentsList.map((opp) => (
                    <SelectItem key={opp} value={opp}>
                      {opp}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {rivalAnalysis && rivalAnalysis.matchesPlayed > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="bg-slate-950 border border-white/10 rounded-lg px-3.5 py-2.5">
                  <span className="text-[9px] font-mono text-slate-500 uppercase block">PJ</span>
                  <span className="text-lg font-mono font-bold text-white tabular-nums">
                    {rivalAnalysis.matchesPlayed}
                  </span>
                </div>
                <div className="bg-slate-950 border border-white/10 rounded-lg px-3.5 py-2.5">
                  <span className="text-[9px] font-mono text-slate-500 uppercase block">Puntos</span>
                  <span className="text-lg font-mono font-bold text-primary tabular-nums">
                    {rivalAnalysis.points}{" "}
                    <span className="text-[10px] text-slate-500 font-normal">
                      ({(rivalAnalysis.points / Math.max(1, rivalAnalysis.matchesPlayed)).toFixed(2)}/p)
                    </span>
                  </span>
                </div>
                <div className="bg-slate-950 border border-white/10 rounded-lg px-3.5 py-2.5">
                  <span className="text-[9px] font-mono text-slate-500 uppercase block">Balance</span>
                  <span className="text-base font-mono font-bold tabular-nums">
                    <span className="text-emerald-400">{rivalAnalysis.wins}</span>
                    <span className="text-slate-600">-</span>
                    <span className="text-amber-400">{rivalAnalysis.draws}</span>
                    <span className="text-slate-600">-</span>
                    <span className="text-rose-400">{rivalAnalysis.losses}</span>
                  </span>
                </div>
                <div className="bg-slate-950 border border-white/10 rounded-lg px-3.5 py-2.5">
                  <span className="text-[9px] font-mono text-slate-500 uppercase block">Goles (DG)</span>
                  <span className="text-base font-mono font-bold text-white tabular-nums">
                    {rivalAnalysis.goalsFor}:{rivalAnalysis.goalsAgainst}{" "}
                    <span className="text-[11px] text-slate-400 font-normal">
                      ({rivalAnalysis.goalsFor - rivalAnalysis.goalsAgainst >= 0 ? "+" : ""}
                      {rivalAnalysis.goalsFor - rivalAnalysis.goalsAgainst})
                    </span>
                  </span>
                </div>
              </div>
            )}
          </div>

          {rivalAnalysisLoading ? (
            <div className="flex flex-col items-center justify-center py-24 bg-slate-900 border border-white/10 rounded-xl">
              <div className="animate-spin rounded-full h-6 w-6 border-2 border-primary border-t-transparent" />
              <p className="text-xs font-mono text-slate-500 mt-3">Compilando informe técnico del rival...</p>
            </div>
          ) : !rivalAnalysis || !rivalAnalysis.executiveReport ? (
            <div className="text-center py-16 bg-slate-900 border border-white/10 rounded-xl text-slate-500 text-xs">
              No hay datos suficientes para el rival seleccionado en {season}.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Technical Scouting Report column */}
              <div className="lg:col-span-5 bg-slate-900 p-5 rounded-xl border border-white/10 flex flex-col space-y-4">
                <div className="flex items-center gap-2 border-b border-white/10 pb-3">
                  <FileText className="h-4 w-4 text-primary" />
                  <h3 className="text-xs font-mono font-bold uppercase text-white tracking-wider">
                    Informe técnico de scouting
                  </h3>
                </div>
                <div className="text-slate-300 text-xs leading-relaxed max-h-[540px] overflow-y-auto pr-1 space-y-3 whitespace-pre-wrap">
                  {rivalAnalysis.executiveReport.split("\n\n").map((para: string, idx: number) => {
                    if (para.startsWith("#")) {
                      return (
                        <h4
                          key={idx}
                          className="text-[11px] font-mono font-bold uppercase text-primary tracking-wider pt-2 first:pt-0 border-b border-white/5 pb-1"
                        >
                          {para.replace(/#/g, "").trim()}
                        </h4>
                      );
                    }
                    if (para.startsWith("-")) {
                      return (
                        <ul key={idx} className="space-y-1.5 pl-3 border-l border-white/10">
                          {para.split("\n").map((li, lidx) => (
                            <li key={lidx} className="text-slate-300">
                              {renderFormattedInline(li.replace(/^-/, "").trim())}
                            </li>
                          ))}
                        </ul>
                      );
                    }
                    return <p key={idx}>{renderFormattedInline(para)}</p>;
                  })}
                </div>
              </div>

              {/* Clean editorial Tactical Grid */}
              <div className="lg:col-span-7">
                <TacticalReportGrid analysis={rivalAnalysis} />
              </div>
            </div>
          )}
        </div>
      )}

      {/* FULL LEAGUE STANDINGS & CALENDAR PANEL */}
      {activeTab === "standings" && (
        <div className="space-y-5">
          {/* Navigation Control Bar */}
          <div className="bg-slate-900 border border-white/10 rounded-xl p-4 flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 w-full md:w-auto">
              <div className="h-9 w-9 rounded-lg bg-slate-950 border border-white/10 flex items-center justify-center text-primary shrink-0">
                <Trophy className="size-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white tracking-tight flex items-center gap-2 flex-wrap">
                  Tercera Federación — Grupo 8
                  <span className="text-[10px] font-mono bg-white/5 text-slate-300 border border-white/10 px-2 py-0.5 rounded">
                    {season}
                  </span>
                </h2>
                <p className="text-slate-400 text-xs">
                  Clasificación completa de la temporada y calendario oficial jornada a jornada.
                </p>
              </div>
            </div>

            {/* Navigation controls */}
            <div className="flex items-center gap-2 flex-wrap w-full md:w-auto justify-end">
              <button
                onClick={() => handleMatchdayNavChange(Math.max(1, navMatchday - 1))}
                disabled={navMatchday <= 1 || standingsLoading}
                className="p-2 rounded-lg bg-slate-950 hover:bg-white/5 border border-white/10 text-slate-200 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                title="Jornada anterior"
              >
                <ChevronLeft className="size-4" />
              </button>

              <div className="flex items-center gap-1.5 bg-slate-950 px-3 py-1.5 rounded-lg border border-white/10">
                <span className="text-[10px] font-mono text-slate-500 uppercase tracking-wider">Jornada:</span>
                <Select
                  value={navMatchday.toString()}
                  onValueChange={(val) => val && handleMatchdayNavChange(parseInt(val, 10))}
                >
                  <SelectTrigger className="h-7 w-32 border-0 bg-transparent text-xs font-mono font-bold text-primary p-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {Array.from({ length: standingsData?.totalMatchdays || 34 }, (_, i) => i + 1).map((j) => (
                      <SelectItem key={j} value={j.toString()} className="text-xs font-mono">
                        Jornada {j}{j === standingsData?.lastPlayedMatchday ? " (Última)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <button
                onClick={() => handleMatchdayNavChange(Math.min(standingsData?.totalMatchdays || 34, navMatchday + 1))}
                disabled={navMatchday >= (standingsData?.totalMatchdays || 34) || standingsLoading}
                className="p-2 rounded-lg bg-slate-950 hover:bg-white/5 border border-white/10 text-slate-200 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                title="Jornada siguiente"
              >
                <ChevronRight className="size-4" />
              </button>

              {standingsData?.lastPlayedMatchday && (
                <button
                  onClick={() => handleMatchdayNavChange(standingsData.lastPlayedMatchday)}
                  className="px-3 py-2 bg-primary/10 hover:bg-primary/20 border border-primary/30 text-primary rounded-lg text-[10px] font-mono font-bold uppercase tracking-wider transition-colors cursor-pointer"
                >
                  Última disputada (J{standingsData.lastPlayedMatchday})
                </button>
              )}
            </div>
          </div>

          {/* Grid 2 Columns: Left = Matchday Fixtures, Right = Standings Table */}
          {standingsLoading ? (
            <div className="flex flex-col items-center justify-center py-20 bg-slate-900 border border-white/10 rounded-xl">
              <div className="animate-spin rounded-full h-6 w-6 border-2 border-primary border-t-transparent" />
              <p className="text-xs font-mono text-slate-400 mt-3">Calculando clasificación de la jornada {navMatchday}...</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left Column: Matchday Fixtures (5 cols) */}
              <div className="lg:col-span-5 bg-slate-900 border border-white/10 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-white flex items-center gap-2">
                    <span>Encuentros Jornada {navMatchday}</span>
                    <span className="text-[10px] font-mono bg-slate-950 border border-white/10 text-slate-400 px-2 py-0.5 rounded tabular-nums">
                      {(standingsData?.matches || matches.filter((m) => m.matchday === navMatchday)).length}
                    </span>
                  </h3>
                </div>

                <div className="space-y-2">
                  {(() => {
                    const jMatches = (standingsData?.matches && standingsData.matches.length > 0)
                      ? standingsData.matches
                      : matches.filter((m) => m.matchday === navMatchday);

                    if (jMatches.length === 0) {
                      return (
                        <div className="text-center py-12 text-slate-500 text-xs">
                          No hay información de partidos para la Jornada {navMatchday}.
                        </div>
                      );
                    }

                    return jMatches.map((m: any) => {
                      const isHomeOwn = isOwnClub(m.home_team);
                      const isAwayOwn = isOwnClub(m.away_team);
                      const played = isPlayedMatch(m);

                      return (
                        <div
                          key={m.id || `${m.home_team}-${m.away_team}`}
                          className={`p-3 rounded-lg border transition-colors space-y-2 ${
                            isHomeOwn || isAwayOwn
                              ? "bg-primary/[0.05] border-primary/35 border-l-2 border-l-primary"
                              : "bg-slate-950 border-white/10 hover:border-white/20"
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs gap-2">
                            {/* Home Team */}
                            <div className={`flex-1 truncate ${isHomeOwn ? "text-primary font-semibold" : "text-slate-200 font-medium"}`}>
                              {displayTeamName(m.home_team)}
                            </div>

                            {/* Score or VS */}
                            <div className="shrink-0 text-center">
                              {played ? (
                                <span className="px-2.5 py-0.5 bg-slate-900 text-white font-bold rounded-md border border-white/10 text-xs font-mono tabular-nums">
                                  {m.home_score} - {m.away_score}
                                </span>
                              ) : (
                                <span className="text-[10px] font-mono text-slate-500 bg-white/5 px-2 py-0.5 rounded border border-white/10 uppercase">
                                  vs
                                </span>
                              )}
                            </div>

                            {/* Away Team */}
                            <div className={`flex-1 text-right truncate ${isAwayOwn ? "text-primary font-semibold" : "text-slate-200 font-medium"}`}>
                              {displayTeamName(m.away_team)}
                            </div>
                          </div>

                          <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1.5 border-t border-white/5">
                            <span className="flex items-center gap-1 font-mono tabular-nums">
                              <Calendar className="size-3 text-slate-600" />
                              {m.match_date ? formatToDDMMAAAA(m.match_date) : "Por definir"}
                            </span>
                            {played && (
                              <button
                                onClick={() => fetchMatchDetail(m.id)}
                                className="text-[10px] font-mono uppercase tracking-wider text-primary hover:underline cursor-pointer"
                              >
                                Ver acta →
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>

              {/* Right Column: Standings Table (7 cols) */}
              <div className="lg:col-span-7 bg-slate-900 border border-white/10 rounded-xl overflow-hidden">
                <div className="p-4 flex flex-wrap items-center justify-between gap-2 border-b border-white/10">
                  <div>
                    <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-white">
                      Clasificación general · Hasta J{navMatchday}
                    </h3>
                    <span className="text-[11px] text-slate-400">
                      Puntuación acumulada y forma en los últimos 5 partidos.
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-[10px] font-mono text-slate-400">
                    <span className="flex items-center gap-1"><span className="size-2 rounded-xs bg-amber-400 inline-block"/> Campeón</span>
                    <span className="flex items-center gap-1"><span className="size-2 rounded-xs bg-sky-400 inline-block"/> Playoff</span>
                    <span className="flex items-center gap-1"><span className="size-2 rounded-xs bg-rose-400 inline-block"/> Descenso</span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-950 border-b border-white/10 text-[10px] font-mono uppercase tracking-wider text-slate-500 select-none">
                        <th className="py-2.5 px-2 text-center w-9">Pos</th>
                        <th className="py-2.5 px-3 min-w-[140px]">Equipo</th>
                        <th className="py-2.5 px-2 text-center text-white">Pts</th>
                        <th className="py-2.5 px-2 text-center">PJ</th>
                        <th className="py-2.5 px-2 text-center">PG</th>
                        <th className="py-2.5 px-2 text-center">PE</th>
                        <th className="py-2.5 px-2 text-center">PP</th>
                        <th className="py-2.5 px-2 text-center">GF</th>
                        <th className="py-2.5 px-2 text-center">GC</th>
                        <th className="py-2.5 px-2 text-center">DG</th>
                        <th className="py-2.5 px-3 text-center min-w-[120px]">Últimos 5</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {(standingsData?.standings || []).map((t: any) => {
                        const isOwnRow = isOwnClub(t.team);

                        let posBadge = "bg-slate-950 text-slate-400 border-white/10";
                        if (t.position === 1) posBadge = "bg-amber-500/15 text-amber-300 border-amber-500/35";
                        else if (t.position >= 2 && t.position <= 5) posBadge = "bg-sky-500/15 text-sky-300 border-sky-500/35";
                        else if (t.position >= 16) posBadge = "bg-rose-500/15 text-rose-300 border-rose-500/35";

                        return (
                          <tr
                            key={t.team}
                            className={`transition-colors ${
                              isOwnRow
                                ? "bg-primary/[0.06] border-l-2 border-l-primary"
                                : "hover:bg-white/[0.02]"
                            }`}
                          >
                            <td className="py-2.5 px-2 text-center">
                              <span className={`inline-flex items-center justify-center h-5 w-5 rounded border font-mono text-[10px] font-bold tabular-nums ${posBadge}`}>
                                {t.position}
                              </span>
                            </td>
                            <td className={`py-2.5 px-3 truncate max-w-[160px] ${isOwnRow ? "text-primary font-semibold" : "text-white font-medium"}`}>
                              {displayTeamName(t.team)}
                            </td>
                            <td className="py-2.5 px-2 text-center font-mono font-bold text-white tabular-nums bg-white/[0.02]">
                              {t.points}
                            </td>
                            <td className="py-2.5 px-2 text-center font-mono text-slate-300 tabular-nums">{t.played}</td>
                            <td className="py-2.5 px-2 text-center font-mono text-emerald-400 tabular-nums">{t.wins}</td>
                            <td className="py-2.5 px-2 text-center font-mono text-amber-300 tabular-nums">{t.draws}</td>
                            <td className="py-2.5 px-2 text-center font-mono text-rose-400 tabular-nums">{t.losses}</td>
                            <td className="py-2.5 px-2 text-center font-mono text-slate-300 tabular-nums">{t.goalsFor}</td>
                            <td className="py-2.5 px-2 text-center font-mono text-slate-400 tabular-nums">{t.goalsAgainst}</td>
                            <td className={`py-2.5 px-2 text-center font-mono font-bold tabular-nums ${t.goalDiff > 0 ? "text-emerald-400" : t.goalDiff < 0 ? "text-rose-400" : "text-slate-400"}`}>
                              {t.goalDiff > 0 ? `+${t.goalDiff}` : t.goalDiff}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <div className="flex items-center justify-center gap-1">
                                {t.form.length === 0 ? (
                                  <span className="text-[10px] font-mono text-slate-600">—</span>
                                ) : (
                                  t.form.map((res: "V" | "E" | "D", idx: number) => {
                                    let badgeStyle = "border-emerald-500/40 bg-emerald-500/15 text-emerald-300";
                                    if (res === "E") badgeStyle = "border-amber-500/40 bg-amber-500/15 text-amber-300";
                                    if (res === "D") badgeStyle = "border-rose-500/40 bg-rose-500/15 text-rose-300";

                                    return (
                                      <span
                                        key={idx}
                                        className={`h-5 w-5 rounded border text-[9px] font-mono font-bold inline-flex items-center justify-center ${badgeStyle}`}
                                        title={res === "V" ? "Victoria" : res === "E" ? "Empate" : "Derrota"}
                                      >
                                        {res}
                                      </span>
                                    );
                                  })
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* League Leaders Panel */}
          <LeagueLeadersPanel
            data={leagueLeaders}
            loading={leagueLeadersLoading}
            clubName={clubName}
          />
        </div>
      )}

      {(activeTab === "squad" || activeTab === "rival") && (
        <div className="space-y-5">
      <div className="bg-slate-900 p-3.5 rounded-xl border border-white/10 flex flex-col md:flex-row gap-3 items-center justify-between">
        <div className="relative w-full md:max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
          <input
            type="text"
            placeholder={activeTab === "squad" ? `Buscar partidos${clubName ? ` de ${clubName}` : ""}...` : "Buscar rival o partidos..."}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg bg-slate-950 border border-white/10 pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-primary/50 placeholder:text-slate-500 transition-colors"
          />
        </div>

        {/* Matchday Filter */}
        <div className="flex items-center gap-2 w-full md:w-auto">
          <span className="text-[10px] font-mono text-slate-500 uppercase tracking-wider whitespace-nowrap">Jornada:</span>
          <Select value={matchdayFilter} onValueChange={(val) => setMatchdayFilter(val ?? "all")}>
            <SelectTrigger className="w-full md:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas las jornadas</SelectItem>
              {uniqueMatchdays.map((j) => (
                <SelectItem key={j.toString()} value={j.toString()}>
                  Jornada {j}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Matches List / Table Container */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 bg-slate-900 border border-white/10 rounded-xl">
          <div className="animate-spin rounded-full h-6 w-6 border-2 border-primary border-t-transparent" />
          <p className="text-xs font-mono text-slate-500 mt-3">Cargando partidos de la federación...</p>
        </div>
      ) : calculatedMatches.length === 0 ? (
        <div className="text-center py-16 bg-slate-900 border border-white/10 rounded-xl text-slate-500 text-xs">
          No se encontraron partidos para los criterios seleccionados.
        </div>
      ) : (
        <div className="bg-slate-900 rounded-xl border border-white/10 overflow-hidden">
          {/* Synced top scrollbar */}
          <div
            ref={topScrollRef}
            className="w-full overflow-x-auto overflow-y-hidden h-2 bg-slate-950 border-b border-white/5"
          >
            <div style={{ width: `${tableScrollWidth}px`, height: "1px" }}></div>
          </div>

          <div ref={tableContainerRef} className="max-h-[650px] overflow-auto relative">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-white/10 bg-slate-950 text-slate-500 text-[10px] font-mono font-bold uppercase tracking-wider select-none sticky top-0 z-10">
                  <th className="px-4 py-3 text-center">Jor.</th>
                  <th className="px-4 py-3 min-w-[150px]">Local</th>
                  <th className="px-4 py-3 text-center">Resultado</th>
                  <th className="px-4 py-3 min-w-[150px]">Visitante</th>
                  <th className="px-4 py-3">Fecha</th>
                  <th className="px-4 py-3 min-w-[200px]">Campo / Estadio</th>
                  <th className="px-4 py-3 text-center">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-slate-300">
                {calculatedMatches.map((m) => {
                  const isHomeOwn = isOwnClub(m.home_team);
                  const isAwayOwn = isOwnClub(m.away_team);
                  const played = isPlayedMatch(m);

                  return (
                    <tr key={m.id} id={`match-row-j${m.matchday}`} className="hover:bg-white/[0.02] transition-colors">
                      <td className="px-4 py-3 text-center font-mono text-slate-400 tabular-nums">J{m.matchday}</td>
                      <td className={`px-4 py-3 whitespace-nowrap truncate max-w-[180px] ${isHomeOwn ? "text-primary font-semibold" : "text-white font-medium"}`}>
                        {displayTeamName(m.home_team)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {played ? (
                          <span className="bg-slate-950 text-white font-bold px-2.5 py-1 rounded-md border border-white/10 text-xs font-mono tabular-nums">
                            {m.home_score} - {m.away_score}
                          </span>
                        ) : (
                          <span className="text-[10px] uppercase font-mono text-slate-500 tracking-wider">Pendiente</span>
                        )}
                      </td>
                      <td className={`px-4 py-3 whitespace-nowrap truncate max-w-[180px] ${isAwayOwn ? "text-primary font-semibold" : "text-white font-medium"}`}>
                        {displayTeamName(m.away_team)}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-400 tabular-nums whitespace-nowrap">
                        {m.match_date ? formatToDDMMAAAA(m.match_date) : "Por definir"}
                      </td>
                      <td className="px-4 py-3 text-slate-400 truncate max-w-[220px]">{m.venue || "—"}</td>
                      <td className="px-4 py-3 text-center">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            onClick={() => fetchMatchDetail(m.id)}
                            className="px-2.5 py-1 bg-slate-950 hover:bg-white/5 border border-white/10 text-[10px] font-mono font-bold text-slate-200 uppercase tracking-wider rounded-md cursor-pointer transition-colors"
                          >
                            Acta
                          </button>
                          <Link
                            href={`/matches/${m.id}/video`}
                            className="px-2.5 py-1 bg-primary/10 hover:bg-primary/20 border border-primary/30 text-[10px] font-mono font-bold text-primary uppercase tracking-wider rounded-md transition-colors"
                          >
                            Vídeo
                          </Link>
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
      )}

      {/* MATCH DETAILS AND OVERRIDES MODAL */}
      {mounted && selectedMatchId && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-fade-in">
          <div className="bg-slate-900 text-white rounded-xl border border-white/20 w-full max-w-4xl p-6 shadow-sm relative flex flex-col max-h-[90vh] overflow-y-auto space-y-5">
            {/* Close Button */}
            <button
              onClick={() => {
                setSelectedMatchId(null);
                setMatchDetail(null);
              }}
              className="absolute top-4 right-4 text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>

            {matchDetailLoading || !matchDetail ? (
              <div className="flex flex-col items-center justify-center py-20">
                <div className="animate-spin rounded-full h-6 w-6 border-2 border-primary border-t-transparent" />
                <p className="text-xs font-mono text-slate-500 mt-3">Cargando acta oficial del partido...</p>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Editorial Match-Sheet Scoreboard Header */}
                <div className="bg-slate-950 border border-white/10 rounded-xl p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    <span>{matchDetail.match.competition}</span>
                    <span>Jornada {matchDetail.match.matchday}</span>
                  </div>
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
                    <div className="text-right">
                      <span className={`text-sm sm:text-base font-bold block ${isOwnClub(matchDetail.match.home_team) ? "text-primary" : "text-white"}`}>
                        {displayTeamName(matchDetail.match.home_team)}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 uppercase">Local</span>
                    </div>
                    <div className="px-4 py-2 bg-slate-900 border border-white/10 rounded-lg text-2xl sm:text-3xl font-mono font-bold tabular-nums text-white tracking-tight">
                      {isPlayedMatch(matchDetail.match)
                        ? `${matchDetail.match.home_score} – ${matchDetail.match.away_score}`
                        : "vs"}
                    </div>
                    <div className="text-left">
                      <span className={`text-sm sm:text-base font-bold block ${isOwnClub(matchDetail.match.away_team) ? "text-primary" : "text-white"}`}>
                        {displayTeamName(matchDetail.match.away_team)}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 uppercase">Visitante</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-slate-400 border-t border-white/5 pt-2.5">
                    <span className="flex items-center gap-1.5 font-mono">
                      <Calendar className="h-3.5 w-3.5 text-slate-500" />
                      {matchDetail.match.match_date ? formatToDDMMAAAA(matchDetail.match.match_date) : "—"}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-slate-500" />
                      {matchDetail.match.venue || "—"}
                    </span>
                  </div>
                </div>

                {/* Modal main tabs selector */}
                <div className="flex gap-1 border-b border-white/10">
                  <button
                    onClick={() => setModalTab("details")}
                    className={`pb-2 px-3 text-[10px] font-mono font-bold uppercase tracking-wider relative transition-colors cursor-pointer ${
                      modalTab === "details" ? "text-white" : "text-slate-500 hover:text-slate-200"
                    }`}
                  >
                    Acta Oficial
                    {modalTab === "details" && (
                      <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary" />
                    )}
                  </button>
                  <button
                    onClick={() => setModalTab("overrides")}
                    className={`pb-2 px-3 text-[10px] font-mono font-bold uppercase tracking-wider relative transition-colors cursor-pointer ${
                      modalTab === "overrides" ? "text-white" : "text-slate-500 hover:text-slate-200"
                    }`}
                  >
                    Edición y Auditoría (Overrides)
                    {modalTab === "overrides" && (
                      <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary" />
                    )}
                  </button>
                </div>

                {modalTab === "details" ? (
                  /* OFFICIAL EDITORIAL MATCH SHEET VIEW */
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
                    {/* Lineups */}
                    <div className="space-y-3">
                      <h3 className="text-[10px] font-mono font-bold uppercase text-slate-400 tracking-wider">
                        Alineaciones
                      </h3>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {[
                          { name: matchDetail.match.home_team, label: "Local" },
                          { name: matchDetail.match.away_team, label: "Visitante" },
                        ].map((side) => {
                          const teamLineup = (matchDetail.lineups || []).filter(
                            (l: any) => l.team_name === side.name
                          );
                          const starters = teamLineup.filter((l: any) => l.is_starter);
                          const subs = teamLineup.filter((l: any) => !l.is_starter);
                          const ownSide = isOwnClub(side.name);

                          const renderRow = (l: any) => {
                            const manualPos = overridePlayerPositions[l.player_name];
                            return (
                              <div
                                key={l.id}
                                className={`flex items-center justify-between gap-2 py-1.5 px-2.5 text-[11px] bg-slate-950 border-b border-white/5 last:border-b-0 ${
                                  ownSide ? "border-l-2 border-l-primary" : "border-l-2 border-l-white/10"
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="font-mono text-[10px] text-slate-500 w-5 text-right tabular-nums shrink-0">
                                    {l.shirt_number ?? "–"}
                                  </span>
                                  <span className={`truncate ${l.is_starter ? "text-white font-medium" : "text-slate-400"}`}>
                                    {l.player_name}
                                  </span>
                                </div>
                                {manualPos && (
                                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/5 text-slate-300 border border-white/10 shrink-0">
                                    {manualPos}
                                  </span>
                                )}
                              </div>
                            );
                          };

                          return (
                            <div
                              key={side.label}
                              className="bg-slate-950/60 border border-white/10 rounded-lg overflow-hidden"
                            >
                              <div className="flex items-center justify-between px-3 py-2 bg-slate-950 border-b border-white/10">
                                <span className={`text-xs font-semibold truncate ${ownSide ? "text-primary" : "text-white"}`}>
                                  {displayTeamName(side.name)}
                                </span>
                                <span className="text-[9px] font-mono text-slate-500 uppercase shrink-0 ml-2">
                                  {side.label}
                                </span>
                              </div>
                              <div className="px-2.5 py-1 text-[9px] font-mono uppercase tracking-wider text-slate-500 bg-white/[0.02] border-b border-white/5">
                                Titulares ({starters.length})
                              </div>
                              <div>{starters.map(renderRow)}</div>
                              {subs.length > 0 && (
                                <>
                                  <div className="px-2.5 py-1 text-[9px] font-mono uppercase tracking-wider text-slate-500 bg-white/[0.02] border-y border-white/5">
                                    Suplentes ({subs.length})
                                  </div>
                                  <div>{subs.map(renderRow)}</div>
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Events Timeline */}
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-[10px] font-mono font-bold uppercase text-slate-400 tracking-wider">
                          Incidencias
                        </h3>

                        <div className="flex gap-1 p-0.5 bg-slate-950 rounded-md border border-white/10">
                          {[
                            { id: "all", label: "Todo" },
                            { id: "goals", label: "Goles" },
                            { id: "cards", label: "Tarjetas" },
                            { id: "subs", label: "Cambios" },
                          ].map((btn) => (
                            <button
                              key={btn.id}
                              type="button"
                              onClick={() => setMatchEventFilter(btn.id as any)}
                              className={`px-2 py-1 text-[9px] font-mono font-bold uppercase rounded cursor-pointer transition-colors ${
                                matchEventFilter === btn.id
                                  ? "bg-primary text-primary-foreground"
                                  : "text-slate-400 hover:text-white"
                              }`}
                            >
                              {btn.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {getFilteredMatchEvents().length === 0 ? (
                        <div className="text-center py-10 bg-slate-950 border border-white/10 rounded-lg text-slate-500 text-xs">
                          No hay incidencias registradas en esta categoría.
                        </div>
                      ) : (
                        <div className="bg-slate-950 border border-white/10 rounded-lg divide-y divide-white/5 max-h-[520px] overflow-y-auto">
                          {getFilteredMatchEvents().map((e: any, idx: number) => {
                            const isGoal = ["goal", "own_goal", "penalty_goal"].includes(e.event_type);
                            const isSub = e.event_type.includes("substitution");
                            const isHomeTeam = e.team_name === matchDetail.match.home_team;
                            const isOwnGoal = e.event_type === "own_goal";
                            const isPenalty = e.event_type === "penalty_goal";

                            const cardKey = `${e.player_name}-${e.minute}`;
                            const cardCls = overrideCards[cardKey] || overrideCards[e.player_name];
                            const assist = overrideAssists[e.id || `${e.player_name}-${e.minute}`];

                            return (
                              <div
                                key={idx}
                                className={`flex items-center gap-3 px-3 py-2 text-xs ${
                                  isHomeTeam ? "border-l-2 border-l-white/25" : "border-l-2 border-l-primary/60"
                                }`}
                              >
                                <span className="font-mono text-[10px] font-bold text-slate-400 w-9 tabular-nums shrink-0">
                                  {e.minute}
                                  {e.extra_time ? `+${e.extra_time}` : ""}&apos;
                                </span>

                                <div className="w-4 flex items-center justify-center shrink-0">
                                  {isGoal && (
                                    <CircleDot
                                      className={`h-3.5 w-3.5 ${isOwnGoal ? "text-rose-400" : "text-emerald-400"}`}
                                      aria-label={isOwnGoal ? "Autogol" : isPenalty ? "Penalti" : "Gol"}
                                    />
                                  )}
                                  {e.event_type === "yellow_card" && (
                                    <span className="w-2.5 h-3.5 rounded-[2px] bg-amber-400 inline-block" title="Amarilla" />
                                  )}
                                  {e.event_type === "red_card" && (
                                    <span className="w-2.5 h-3.5 rounded-[2px] bg-rose-500 inline-block" title="Roja" />
                                  )}
                                  {e.event_type === "yellow_red_card" && (
                                    <span className="w-2.5 h-3.5 rounded-[2px] bg-orange-500 inline-block" title="Doble amarilla" />
                                  )}
                                  {isSub && (
                                    <ArrowLeftRight className="h-3.5 w-3.5 text-slate-400" aria-label="Cambio" />
                                  )}
                                </div>

                                <div className="flex-1 min-w-0 leading-snug">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="text-[9px] font-mono uppercase text-slate-500 shrink-0">
                                      {isHomeTeam ? "L" : "V"}
                                    </span>
                                    <span className="font-medium text-white truncate">{e.player_name}</span>
                                    {isPenalty && (
                                      <span className="text-[9px] font-mono text-amber-400 shrink-0">(p)</span>
                                    )}
                                    {isOwnGoal && (
                                      <span className="text-[9px] font-mono text-rose-400 shrink-0">(p.p.)</span>
                                    )}
                                  </div>
                                  {e.detail && (
                                    <span className="text-[10px] text-slate-500 block truncate">{e.detail}</span>
                                  )}
                                  {(cardCls || assist) && (
                                    <div className="flex flex-wrap gap-1.5 mt-0.5">
                                      {cardCls && (
                                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-slate-300 uppercase">
                                          {cardCls}
                                        </span>
                                      )}
                                      {assist && (
                                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-primary/10 border border-primary/20 text-primary">
                                          Asist: {assist}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>

                                {isGoal && e.score_home_after !== null && (
                                  <span className="font-mono font-bold text-[11px] tabular-nums text-white bg-slate-900 border border-white/10 px-2 py-0.5 rounded shrink-0">
                                    {e.score_home_after}–{e.score_away_after}
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  /* EDIT AND OVERRIDES (AUDIT) TAB */
                  <div className="space-y-5">
                    {/* Quality control checkbox */}
                    <div className="bg-slate-950 p-4 rounded-lg border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex gap-2.5 items-center">
                        <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                        <div>
                          <h4 className="text-[11px] font-mono font-bold uppercase text-white tracking-wider">
                            Calidad del acta arbitral
                          </h4>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Si los datos del acta oficial son deficientes o ilegibles, márcalo aquí.
                          </p>
                        </div>
                      </div>
                      <div className="flex gap-2 shrink-0">
                        {[
                          { id: "good", label: "Buena calidad" },
                          { id: "bad", label: "Deficiente / Ilegible" },
                        ].map((btn) => (
                          <button
                            key={btn.id}
                            onClick={() => setOverrideQuality(btn.id as any)}
                            className={`px-3 py-1.5 text-[10px] font-mono font-bold uppercase tracking-wider rounded-md border cursor-pointer transition-colors ${
                              overrideQuality === btn.id
                                ? btn.id === "good"
                                  ? "bg-emerald-500 text-slate-950 border-emerald-500"
                                  : "bg-rose-500 text-white border-rose-500"
                                : "text-slate-400 hover:text-white border-white/10 hover:bg-white/5"
                            }`}
                          >
                            {btn.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      {/* Coaching staff fields */}
                      <div className="space-y-3">
                        <h4 className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                          Edición de cuerpo técnico
                        </h4>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {/* Local Staff */}
                          <div className="bg-slate-950 border border-white/10 p-4 rounded-lg space-y-3">
                            <h5 className="text-[10px] font-mono font-bold text-slate-200 uppercase border-b border-white/10 pb-1.5 truncate">
                              Local · {displayTeamName(matchDetail.match.home_team)}
                            </h5>
                            <div className="space-y-2 text-[10px] font-mono">
                              <div>
                                <label className="text-slate-500 uppercase tracking-wider block mb-1">Entrenador:</label>
                                <input
                                  type="text"
                                  value={overrideLocalStaff.coach}
                                  onChange={(e) =>
                                    setOverrideLocalStaff({ ...overrideLocalStaff, coach: e.target.value })
                                  }
                                  className="w-full bg-slate-900 border border-white/10 rounded-md px-2.5 py-1.5 text-white text-xs font-sans focus:outline-none focus:border-primary/50"
                                />
                              </div>
                              <div>
                                <label className="text-slate-500 uppercase tracking-wider block mb-1">2º Entrenador:</label>
                                <input
                                  type="text"
                                  value={overrideLocalStaff.assistant}
                                  onChange={(e) =>
                                    setOverrideLocalStaff({ ...overrideLocalStaff, assistant: e.target.value })
                                  }
                                  className="w-full bg-slate-900 border border-white/10 rounded-md px-2.5 py-1.5 text-white text-xs font-sans focus:outline-none focus:border-primary/50"
                                />
                              </div>

                              <div>
                                <label className="text-slate-500 uppercase tracking-wider block mb-1">Preparador físico:</label>
                                <input
                                  type="text"
                                  value={overrideLocalStaff.fitness_coach}
                                  onChange={(e) =>
                                    setOverrideLocalStaff({ ...overrideLocalStaff, fitness_coach: e.target.value })
                                  }
                                  className="w-full bg-slate-900 border border-white/10 rounded-md px-2.5 py-1.5 text-white text-xs font-sans focus:outline-none focus:border-primary/50"
                                />
                              </div>
                              <div>
                                <label className="text-slate-500 uppercase tracking-wider block mb-1">Fisioterapeuta:</label>
                                <input
                                  type="text"
                                  value={overrideLocalStaff.physio}
                                  onChange={(e) =>
                                    setOverrideLocalStaff({ ...overrideLocalStaff, physio: e.target.value })
                                  }
                                  className="w-full bg-slate-900 border border-white/10 rounded-md px-2.5 py-1.5 text-white text-xs font-sans focus:outline-none focus:border-primary/50"
                                />
                              </div>
                            </div>
                          </div>

                          {/* Visitor Staff */}
                          <div className="bg-slate-950 border border-white/10 p-4 rounded-lg space-y-3">
                            <h5 className="text-[10px] font-mono font-bold text-primary uppercase border-b border-white/10 pb-1.5 truncate">
                              Visitante · {displayTeamName(matchDetail.match.away_team)}
                            </h5>
                            <div className="space-y-2 text-[10px] font-mono">
                              <div>
                                <label className="text-slate-500 uppercase tracking-wider block mb-1">Entrenador:</label>
                                <input
                                  type="text"
                                  value={overrideVisitorStaff.coach}
                                  onChange={(e) =>
                                    setOverrideVisitorStaff({ ...overrideVisitorStaff, coach: e.target.value })
                                  }
                                  className="w-full bg-slate-900 border border-white/10 rounded-md px-2.5 py-1.5 text-white text-xs font-sans focus:outline-none focus:border-primary/50"
                                />
                              </div>
                              <div>
                                <label className="text-slate-500 uppercase tracking-wider block mb-1">2º Entrenador:</label>
                                <input
                                  type="text"
                                  value={overrideVisitorStaff.assistant}
                                  onChange={(e) =>
                                    setOverrideVisitorStaff({ ...overrideVisitorStaff, assistant: e.target.value })
                                  }
                                  className="w-full bg-slate-900 border border-white/10 rounded-md px-2.5 py-1.5 text-white text-xs font-sans focus:outline-none focus:border-primary/50"
                                />
                              </div>

                              <div>
                                <label className="text-slate-500 uppercase tracking-wider block mb-1">Preparador físico:</label>
                                <input
                                  type="text"
                                  value={overrideVisitorStaff.fitness_coach}
                                  onChange={(e) =>
                                    setOverrideVisitorStaff({ ...overrideVisitorStaff, fitness_coach: e.target.value })
                                  }
                                  className="w-full bg-slate-900 border border-white/10 rounded-md px-2.5 py-1.5 text-white text-xs font-sans focus:outline-none focus:border-primary/50"
                                />
                              </div>
                              <div>
                                <label className="text-slate-500 uppercase tracking-wider block mb-1">Fisioterapeuta:</label>
                                <input
                                  type="text"
                                  value={overrideVisitorStaff.physio}
                                  onChange={(e) =>
                                    setOverrideVisitorStaff({ ...overrideVisitorStaff, physio: e.target.value })
                                  }
                                  className="w-full bg-slate-900 border border-white/10 rounded-md px-2.5 py-1.5 text-white text-xs font-sans focus:outline-none focus:border-primary/50"
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Disciplinary (Cards) & Goals auditing */}
                      <div className="space-y-4">
                        {/* Goal Scorer & Assistance Auditor */}
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h4 className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                              Autoría de goles y asistencias
                            </h4>
                            <span className="text-[9px] font-mono text-slate-300 bg-white/5 px-2 py-0.5 rounded border border-white/10">
                              Sincroniza estadísticas de plantilla
                            </span>
                          </div>

                          {matchDetail.events.filter((e: any) => ["goal", "penalty_goal"].includes(e.event_type)).length === 0 ? (
                            <div className="text-xs text-slate-500 bg-slate-950 border border-white/10 p-4 rounded-lg text-center">
                              No hay goles registrados en este partido.
                            </div>
                          ) : (
                            <div className="bg-slate-950 border border-white/10 p-3.5 rounded-lg space-y-3 max-h-[260px] overflow-y-auto">
                              {matchDetail.events
                                .filter((e: any) => ["goal", "penalty_goal"].includes(e.event_type))
                                .map((goal: any, gidx: number) => {
                                  const goalKey = goal.id || `${goal.player_name}-${goal.minute}`;
                                  const teammates = matchDetail.lineups.filter(
                                    (l: any) => l.team_name === goal.team_name
                                  );

                                  const currentScorer = overrideGoalScorers[goalKey] || goal.player_name;
                                  const currentAssist = overrideAssists[goalKey] || "";

                                  return (
                                    <div key={gidx} className="p-3 bg-slate-900 border border-white/10 rounded-lg space-y-2">
                                      <div className="flex items-center justify-between gap-2 text-xs">
                                        <div className="flex items-center gap-2">
                                          <span className="font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20 text-[10px] tabular-nums">
                                            {goal.minute}&apos;
                                          </span>
                                          <span className="text-slate-400 text-[10px] truncate max-w-[120px]">
                                            {displayTeamName(goal.team_name)}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-1.5 text-[10px] font-medium text-slate-300">
                                          <span>{currentScorer}</span>
                                          {currentAssist ? (
                                            <span className="text-primary font-mono bg-primary/10 px-1.5 py-0.5 rounded border border-primary/20">
                                              Asist: {currentAssist}
                                            </span>
                                          ) : (
                                            <span className="text-slate-500 font-mono text-[9px]">(sin asist.)</span>
                                          )}
                                        </div>
                                      </div>

                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/5">
                                        {/* Scorer selection */}
                                        <div className="space-y-1">
                                          <label className="text-[9px] font-mono text-slate-500 uppercase tracking-wider block">
                                            Autor del gol:
                                          </label>
                                          <Select
                                            value={currentScorer}
                                            onValueChange={(val) =>
                                              setOverrideGoalScorers({ ...overrideGoalScorers, [goalKey]: val ?? "" })
                                            }
                                          >
                                            <SelectTrigger className="w-full text-xs h-8 bg-slate-950 border-white/10">
                                              <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                              {teammates.map((t: any) => (
                                                <SelectItem key={t.player_name} value={t.player_name}>
                                                  {t.player_name}
                                                </SelectItem>
                                              ))}
                                            </SelectContent>
                                          </Select>
                                        </div>

                                        {/* Assistance selection */}
                                        <div className="space-y-1">
                                          <label className="text-[9px] font-mono text-primary uppercase tracking-wider block">
                                            Asistencia dada por:
                                          </label>
                                          <Select
                                            value={currentAssist}
                                            onValueChange={(val) =>
                                              setOverrideAssists({ ...overrideAssists, [goalKey]: val ?? "" })
                                            }
                                          >
                                            <SelectTrigger className="w-full text-xs h-8 bg-slate-950 border-white/10">
                                              <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                              <SelectItem value="">Sin asistencia (Ninguno)</SelectItem>
                                              {teammates.map((t: any) => (
                                                <SelectItem key={t.player_name} value={t.player_name}>
                                                  {t.player_name}
                                                </SelectItem>
                                              ))}
                                            </SelectContent>
                                          </Select>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                            </div>
                          )}
                        </div>

                        {/* Card classification auditor */}
                        <div className="space-y-2">
                          <h4 className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                            Clasificación de motivo de tarjetas
                          </h4>
                          {matchDetail.events.filter((e: any) => e.event_type.includes("card")).length === 0 ? (
                            <div className="text-xs text-slate-500 bg-slate-950 border border-white/10 p-4 rounded-lg text-center">
                              No hay tarjetas registradas en este partido.
                            </div>
                          ) : (
                            <div className="bg-slate-950 border border-white/10 p-3.5 rounded-lg space-y-3 max-h-[180px] overflow-y-auto">
                              {matchDetail.events
                                .filter((e: any) => e.event_type.includes("card"))
                                .map((card: any, cidx: number) => {
                                  const cardKey = `${card.player_name}-${card.minute}`;

                                  return (
                                    <div key={cidx} className="flex justify-between items-center text-xs gap-4">
                                      <div className="truncate max-w-[180px]">
                                        <div className="flex items-center gap-1.5">
                                          <span
                                            className="w-2 h-3 rounded-[2px] inline-block shrink-0"
                                            style={{
                                              backgroundColor:
                                                card.event_type === "yellow_card"
                                                  ? "#eab308"
                                                  : card.event_type === "red_card"
                                                  ? "#e11d48"
                                                  : "#f97316",
                                            }}
                                          />
                                          <span className="font-medium text-white truncate">{card.player_name}</span>
                                        </div>
                                        <span className="text-[10px] font-mono text-slate-500 block pl-3.5 tabular-nums">
                                          {isSameClubName(card.team_name, matchDetail.match.home_team) ? "Local" : "Visitante"} · {card.minute}&apos;
                                        </span>
                                      </div>
                                      <Select
                                        value={overrideCards[cardKey] || ""}
                                        onValueChange={(val) => setOverrideCards({ ...overrideCards, [cardKey]: (val ?? "") as any })}
                                      >
                                        <SelectTrigger className="w-48">
                                          <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="">Auto-detectado (por defecto)</SelectItem>
                                          <SelectItem value="lance">Lance de juego / Táctica</SelectItem>
                                          <SelectItem value="protesta">Protesta al árbitro</SelectItem>
                                          <SelectItem value="violencia">Violencia sin lance</SelectItem>
                                        </SelectContent>
                                      </Select>
                                    </div>
                                  );
                                })}
                            </div>
                          )}
                        </div>

                        {/* Player manual positions editor */}
                        <div className="space-y-2">
                          <h4 className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider">
                            Ajuste manual de posición de jugadores
                          </h4>
                          <div className="bg-slate-950 border border-white/10 p-3.5 rounded-lg space-y-2.5 max-h-[220px] overflow-y-auto">
                            {matchDetail.lineups.map((player: any, pidx: number) => (
                              <div key={pidx} className="flex justify-between items-center text-xs gap-4">
                                <span className="font-medium text-white truncate max-w-[180px]">
                                  <span className="font-mono text-slate-500 mr-1 tabular-nums">
                                    {player.shirt_number ? `${player.shirt_number}.` : ""}
                                  </span>
                                  {player.player_name}
                                  <span className="text-[10px] text-slate-500 block font-normal">
                                    {displayTeamName(player.team_name)}
                                  </span>
                                </span>
                                <Select
                                  value={overridePlayerPositions[player.player_name] || ""}
                                  onValueChange={(val) =>
                                     setOverridePlayerPositions({ ...overridePlayerPositions, [player.player_name]: val ?? "" })
                                  }
                                >
                                  <SelectTrigger className="w-48">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="">Por defecto (Dorsal)</SelectItem>
                                    <SelectItem value="GK">Portero (Goalkeeper)</SelectItem>
                                    <SelectItem value="CB">Defensa / Central</SelectItem>
                                    <SelectItem value="DM">Mediocentro / Pivote</SelectItem>
                                    <SelectItem value="FW">Delantero / Extremo</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Bottom Sticky Save Action Bar */}
                    <div className="sticky bottom-0 bg-slate-900/95 backdrop-blur-sm p-4 -mx-6 -mb-6 mt-6 border-t border-white/15 shadow-sm z-30 flex items-center justify-between gap-4">
                      <span className="text-[11px] text-slate-400 hidden sm:inline-block">
                        Los cambios se sincronizan inmediatamente con las estadísticas de la plantilla.
                      </span>

                      <div className="flex items-center gap-3 ml-auto">
                        <button
                          onClick={() => {
                            setSelectedMatchId(null);
                            setMatchDetail(null);
                          }}
                          className="px-4 py-2 border border-white/15 hover:bg-white/10 rounded-lg text-xs font-mono uppercase text-slate-300 hover:text-white cursor-pointer transition-colors"
                        >
                          Cancelar
                        </button>
                        <button
                          onClick={handleSaveOverrides}
                          disabled={savingOverrides}
                          className="px-5 py-2 bg-primary hover:opacity-90 text-primary-foreground rounded-lg text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
                        >
                          <Save className="h-3.5 w-3.5" />
                          {savingOverrides ? "Guardando..." : "Guardar cambios"}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
