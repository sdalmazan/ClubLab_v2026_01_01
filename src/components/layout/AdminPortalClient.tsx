"use client";

import React, { useState } from "react";
import {
  Activity,
  Users,
  Building,
  Mail,
  Plus,
  Trash2,
  ShieldCheck,
  AlertCircle,
  Clock,
  Eye,
  Settings,
  UserCheck,
  RotateCw,
  Search,
  BarChart3,
  Globe,
  Timer,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";

function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "—";
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) {
    return `${mins}m ${String(secs).padStart(2, "0")}s`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hours}h ${String(remMins).padStart(2, "0")}m`;
}

interface AnalyticsWindow {
  summary: {
    dau: number;
    wau: number;
    mau: number;
    stickinessPct: number;
    totalViews: number;
    uniqueUsers: number;
    totalSessions: number;
    pagesPerSession: number;
    avgDwellMs: number;
    avgSessionDurationMs: number;
    bounceRatePct: number;
    viewsWithDuration: number;
  };
  topPages: Array<{
    path: string;
    label: string;
    views: number;
    sharePct: number;
    uniqueUsers: number;
    avgDwellMs: number;
    totalDwellMs: number;
  }>;
  dailySeries: Array<{
    date: string;
    views: number;
    uniqueUsers: number;
    avgDwellMs: number;
  }>;
  hourlyDistribution: Array<{ hour: number; views: number }>;
  roleBreakdown: {
    staff: { users: number; views: number; avgDwellMs: number };
    player: { users: number; views: number; avgDwellMs: number };
    other: { users: number; views: number; avgDwellMs: number };
  };
  topFeatures: Array<{ feature_name: string; count: number; uniqueUsers: number }>;
  anonymousUsers: Array<{
    anonId: string;
    roleGroup: "staff" | "player" | "other";
    sessions: number;
    pageViews: number;
    avgDwellMs: number;
    totalDwellMs: number;
    topPageLabel: string;
    lastSeenDate: string;
  }>;
}

interface GlobalPositionOverrideRow {
  player_key: string;
  player_name: string;
  team_name?: string | null;
  position: string;
  updated_at?: string;
}

interface AdminPortalClientProps {
  initialData: {
    organizations: any[];
    users: any[];
    players: any[];
    onlineSnapshots: any[];
    dailyStats: any[];
    topPages: any[];
    topFeatures: any[];
    analytics?: {
      "7d": AnalyticsWindow;
      "30d": AnalyticsWindow;
    };
    currentOnlineCount: number;
    tablesExist: boolean;
    pendingInvitations?: any[];
    globalPositionOverrides?: GlobalPositionOverrideRow[];
  };
}

const POSITION_OPTIONS = [
  { value: "goalkeeper", label: "Portero" },
  { value: "back", label: "Defensa" },
  { value: "midfielder", label: "Centrocampista" },
  { value: "winger", label: "Extremo" },
  { value: "striker", label: "Delantero" },
];

function getStatPositionLabel(pos?: string | null): string {
  switch (pos) {
    case "goalkeeper":
      return "Portero";
    case "back":
      return "Defensa";
    case "midfielder":
      return "Centrocampista";
    case "winger":
      return "Extremo";
    case "striker":
    case "forward":
      return "Delantero";
    default:
      return pos || "—";
  }
}

export function AdminPortalClient({ initialData }: AdminPortalClientProps) {
  const [activeTab, setActiveTab] = useState<"telemetry" | "organizations" | "users" | "players" | "requests" | "approvals">("telemetry");
  const [telemetryWindow, setTelemetryWindow] = useState<"7d" | "30d">("7d");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Search/Filter states
  const [orgSearch, setOrgSearch] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [playerSearch, setPlayerSearch] = useState("");

  // Global position editor states
  const [globalOverrides, setGlobalOverrides] = useState<GlobalPositionOverrideRow[]>(
    initialData.globalPositionOverrides || []
  );
  const [statPlayerQuery, setStatPlayerQuery] = useState("");
  const [statSearchResults, setStatSearchResults] = useState<any[]>([]);
  const [statSearching, setStatSearching] = useState(false);
  const [draftPositions, setDraftPositions] = useState<Record<string, string>>({});

  // Form states
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("coach");
  const [inviteOrgId, setInviteOrgId] = useState("");
  const [inviteIsAdmin, setInviteIsAdmin] = useState(false);

  // Create Organization Form states
  const [newOrgName, setNewOrgName] = useState("");
  const [newOrgSlug, setNewOrgSlug] = useState("");
  const [newOrgAdminEmail, setNewOrgAdminEmail] = useState("");
  const [newOrgAdminName, setNewOrgAdminName] = useState("");

  // Data states
  const [organizations, setOrganizations] = useState(initialData.organizations);
  const [users, setUsers] = useState(initialData.users);
  const [players, setPlayers] = useState(initialData.players);
  const [dailyStats, setDailyStats] = useState(initialData.dailyStats);
  const [currentOnlineCount, setCurrentOnlineCount] = useState(initialData.currentOnlineCount);
  const [pendingInvitations, setPendingInvitations] = useState(initialData.pendingInvitations || []);

  const activeAnalytics: AnalyticsWindow | null = initialData.analytics
    ? initialData.analytics[telemetryWindow]
    : null;

  const handleSearchStatPlayers = async () => {
    const q = statPlayerQuery.trim();
    if (q.length < 2) {
      setStatSearchResults([]);
      return;
    }
    setStatSearching(true);
    try {
      const res = await fetch("/api/admin/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "search_stat_players", query: q }),
      });
      const data = await res.json();
      if (!res.ok || data.error) throw new Error(data.error || "Error buscando jugadores");
      setStatSearchResults(data.players || []);
    } catch (err: any) {
      showFeedback("error", err?.message || "No se pudo buscar en estadísticas");
    } finally {
      setStatSearching(false);
    }
  };

  const handleSaveGlobalPosition = async (playerName: string, position: string, teamName?: string) => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_global_player_position",
          playerName,
          position,
          teamName,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) throw new Error(data.error || "Error guardando posición global");
      const saved: GlobalPositionOverrideRow = data.override;
      setGlobalOverrides((prev) => {
        const filtered = prev.filter((r) => r.player_key !== saved.player_key);
        return [saved, ...filtered];
      });
      showFeedback("success", `Posición global de "${playerName}" actualizada a ${getStatPositionLabel(position)}.`);
    } catch (err: any) {
      showFeedback("error", err?.message || "Error al guardar posición global");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteGlobalPosition = async (playerKey: string, playerName: string) => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_global_player_position", playerKey }),
      });
      const data = await res.json();
      if (!res.ok || data.error) throw new Error(data.error || "Error eliminando override");
      setGlobalOverrides((prev) => prev.filter((r) => r.player_key !== playerKey));
      showFeedback("success", `Override global eliminado para "${playerName}".`);
    } catch (err: any) {
      showFeedback("error", err?.message || "Error al eliminar override global");
    } finally {
      setLoading(false);
    }
  };

  // Extract pending position requests
  const pendingRequests = React.useMemo(() => {
    const list: { organizationId: string; organizationName: string; playerName: string; suggestedPosition: string; key: string }[] = [];
    organizations.forEach((org) => {
      const playerPositions = org.settings?.scouting?.player_positions || {};
      Object.entries(playerPositions).forEach(([key, value]: [string, any]) => {
        if (value?.status === "pending") {
          list.push({
            organizationId: org.id,
            organizationName: org.name,
            playerName: value.playerName || key,
            suggestedPosition: value.suggestedPosition || "",
            key
          });
        }
      });
    });
    return list;
  }, [organizations]);

  const showFeedback = (type: "success" | "error", message: string) => {
    setFeedback({ type, message });
    setTimeout(() => setFeedback(null), 5000);
  };

  const handleAdminAction = async (payload: any) => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || "Operation failed");
      }

      showFeedback("success", "Operación realizada con éxito");
      
      // Update local states depending on action
      if (payload.action === "delete_org") {
        setOrganizations(prev => prev.filter(o => o.id !== payload.id));
      } else if (payload.action === "delete_user") {
        setUsers(prev => prev.filter(u => u.id !== payload.userId));
      } else if (payload.action === "delete_player") {
        setPlayers(prev => prev.filter(p => p.id !== payload.playerId));
      } else if (payload.action === "update_user_role") {
        setUsers(prev => prev.map(u => u.id === payload.userId ? { ...u, role: payload.role } : u));
      } else if (payload.action === "approve_position_override" || payload.action === "reject_position_override") {
        let approvedPos = "";
        setOrganizations(prev => prev.map(org => {
          if (org.id === payload.organizationId) {
            const playerPositions = { ...(org.settings?.scouting?.player_positions || {}) };
            const key = payload.playerName.trim().toLowerCase();
            if (payload.action === "approve_position_override") {
              const existing = playerPositions[key] || {};
              approvedPos = existing.suggestedPosition || existing.position || "";
              playerPositions[key] = {
                ...existing,
                position: approvedPos,
                status: "approved"
              };
              delete playerPositions[key].suggestedPosition;
              delete playerPositions[key].proposedByUserId;
            } else {
              const existing = playerPositions[key] || {};
              if (existing.position) {
                playerPositions[key] = {
                  position: existing.position,
                  status: "approved",
                  playerName: existing.playerName || payload.playerName
                };
              } else {
                delete playerPositions[key];
              }
            }
            return {
              ...org,
              settings: {
                ...org.settings,
                scouting: {
                  ...(org.settings?.scouting || {}),
                  player_positions: playerPositions
                }
              }
            };
          }
          return org;
        }));
        if (payload.action === "approve_position_override" && approvedPos) {
          const gKey = payload.playerName.trim().toLowerCase();
          setGlobalOverrides((prev) => [
            { player_key: gKey, player_name: payload.playerName, position: approvedPos },
            ...prev.filter((r) => r.player_key !== gKey),
          ]);
        }
      } else if (payload.action === "invite_user") {
        setInviteEmail("");
        // Reload users list (in real scenario, we would trigger a refresh or re-fetch)
        window.location.reload();
      } else if (payload.action === "create_org") {
        setNewOrgName("");
        setNewOrgSlug("");
        setNewOrgAdminEmail("");
        setNewOrgAdminName("");
        window.location.reload();
      } else if (payload.action === "aggregate_stats") {
        window.location.reload();
      }
    } catch (err: any) {
      showFeedback("error", err.message || "Error al realizar la operación");
    } finally {
      setLoading(false);
    }
  };

  const filteredOrgs = organizations.filter(o =>
    o.name.toLowerCase().includes(orgSearch.toLowerCase()) ||
    o.slug.toLowerCase().includes(orgSearch.toLowerCase())
  );

  const filteredUsers = users.filter(u =>
    u.email.toLowerCase().includes(userSearch.toLowerCase()) ||
    u.role.toLowerCase().includes(userSearch.toLowerCase())
  );

  const filteredPlayers = players.filter(p =>
    `${p.first_name} ${p.last_name}`.toLowerCase().includes(playerSearch.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div>
          <h1 className="text-xl font-semibold text-white tracking-tight flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
            Portal de Super Administración
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Analítica anonimizada de uso, gestión global de posiciones y administración de cuentas.
          </p>
        </div>
        <button
          onClick={() => handleAdminAction({ action: "aggregate_stats" })}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-xl border border-white/10 hover:border-white/20 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium px-4 py-2 transition-all disabled:opacity-50 cursor-pointer shrink-0"
        >
          <RotateCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Consolidar Datos Diarios
        </button>
      </div>

      {/* FEEDBACK BANNERS */}
      {feedback && (
        <div
          className={`p-4 rounded-xl border text-xs font-bold flex items-center gap-2 animate-fade-in ${
            feedback.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
              : "bg-rose-500/10 border-rose-500/20 text-rose-400"
          }`}
        >
          <AlertCircle className="h-4 w-4" />
          {feedback.message}
        </div>
      )}

      {/* WARNING IF TABLES DONT EXIST */}
      {!initialData.tablesExist && (
        <div className="bg-amber-500/10 border border-amber-500/20 p-5 rounded-2xl space-y-3">
          <h3 className="text-sm font-bold text-amber-400 flex items-center gap-2">
            <AlertCircle className="h-5 w-5" />
            Tablas de Telemetría e Historial de Uso Faltantes
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            Las tablas necesarias para registrar el uso no se han creado en tu base de datos Supabase. 
            Ejecuta el archivo de migración <code className="bg-slate-950 px-1.5 py-0.5 rounded text-amber-400">008_super_admin_metrics.sql</code> en el editor de SQL de tu panel de Supabase para habilitar el seguimiento del uso y de usuarios activos.
          </p>
        </div>
      )}

      {/* TABS SELECTOR */}
      <div className="flex gap-2 border-b border-white/5 pb-0.5 overflow-x-auto">
        {[
          { id: "telemetry", label: "Métricas y Telemetría", icon: Activity },
          { id: "approvals", label: `Aprobaciones Registros (${pendingInvitations.length})`, icon: ShieldCheck },
          { id: "organizations", label: "Organizaciones", icon: Building },
          { id: "users", label: "Cuentas y Personal", icon: Users },
          { id: "players", label: "Jugadores Registrados", icon: UserCheck },
          { id: "requests", label: `Posiciones (${pendingRequests.length})`, icon: Globe },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition-all cursor-pointer ${
              activeTab === tab.id
                ? "border-emerald-500 text-white"
                : "border-transparent text-slate-500 hover:text-slate-300"
            }`}
          >
            <tab.icon className="h-4 w-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* TABS CONTENT */}
      <div className="space-y-6">
        
        {/* TAB 1: METRICS & ANONYMIZED ANALYTICS */}
        {activeTab === "telemetry" && (() => {
          const stats = activeAnalytics;
          const summary = stats?.summary || {
            dau: 0,
            wau: 0,
            mau: 0,
            stickinessPct: 0,
            totalViews: initialData.topPages.reduce((acc, p) => acc + (p.views || p.count || 0), 0),
            uniqueUsers: 0,
            totalSessions: 0,
            pagesPerSession: 0,
            avgDwellMs: 0,
            avgSessionDurationMs: 0,
            bounceRatePct: 0,
            viewsWithDuration: 0,
          };
          const maxDailyViews = Math.max(1, ...(stats?.dailySeries || []).map((d) => d.views));
          const maxHourlyViews = Math.max(1, ...(stats?.hourlyDistribution || []).map((h) => h.views));
          const totalRoleViews =
            (stats?.roleBreakdown.staff.views || 0) +
            (stats?.roleBreakdown.player.views || 0) +
            (stats?.roleBreakdown.other.views || 0);

          return (
            <div className="space-y-5">
              {/* Privacy notice + Window switcher */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-xl bg-slate-900 border border-white/10 px-4 py-3">
                <div className="flex items-center gap-2.5 text-xs text-slate-300">
                  <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>
                    Telemetría anonimizada: identificadores <span className="font-mono text-white">USR-XXXX</span> (hash SHA-256 sin emails). Cuentas de superadmin y pruebas excluidas automáticamente.
                  </span>
                </div>
                <div className="inline-flex rounded-lg bg-slate-950 border border-white/10 p-0.5 shrink-0 self-start md:self-auto">
                  {(["7d", "30d"] as const).map((win) => (
                    <button
                      key={win}
                      type="button"
                      onClick={() => setTelemetryWindow(win)}
                      className={`px-3 py-1 rounded-md text-xs font-mono transition-colors cursor-pointer ${
                        telemetryWindow === win
                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                          : "text-slate-400 hover:text-white border border-transparent"
                      }`}
                    >
                      {win === "7d" ? "7 días" : "30 días"}
                    </button>
                  ))}
                </div>
              </div>

              {/* 6-Card KPI Strip */}
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
                <div className="bg-slate-900 rounded-xl p-4 border border-white/10 flex flex-col gap-1">
                  <span className="text-xxs font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Activity className="h-3 w-3 text-emerald-400" />
                    Online (5m)
                  </span>
                  <span className="text-2xl font-semibold font-mono tabular-nums text-white">
                    {currentOnlineCount}
                  </span>
                  <span className="text-xxs text-slate-500">En tiempo real</span>
                </div>

                <div className="bg-slate-900 rounded-xl p-4 border border-white/10 flex flex-col gap-1">
                  <span className="text-xxs font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Users className="h-3 w-3 text-sky-400" />
                    Usuarios ({telemetryWindow})
                  </span>
                  <span className="text-2xl font-semibold font-mono tabular-nums text-white">
                    {summary.uniqueUsers}
                  </span>
                  <span className="text-xxs text-slate-500 font-mono tabular-nums">
                    DAU {summary.dau} · WAU {summary.wau} · MAU {summary.mau}
                  </span>
                </div>

                <div className="bg-slate-900 rounded-xl p-4 border border-white/10 flex flex-col gap-1">
                  <span className="text-xxs font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Eye className="h-3 w-3 text-emerald-400" />
                    Vistas / Sesiones
                  </span>
                  <span className="text-2xl font-semibold font-mono tabular-nums text-white">
                    {summary.totalViews}
                  </span>
                  <span className="text-xxs text-slate-500 font-mono tabular-nums">
                    {summary.totalSessions} ses. · {summary.pagesPerSession} pág/ses
                  </span>
                </div>

                <div className="bg-slate-900 rounded-xl p-4 border border-white/10 flex flex-col gap-1">
                  <span className="text-xxs font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Timer className="h-3 w-3 text-amber-400" />
                    Permanencia / pág
                  </span>
                  <span className="text-2xl font-semibold font-mono tabular-nums text-white">
                    {formatDurationMs(summary.avgDwellMs)}
                  </span>
                  <span className="text-xxs text-slate-500 font-mono tabular-nums">
                    {summary.viewsWithDuration} mediciones activas
                  </span>
                </div>

                <div className="bg-slate-900 rounded-xl p-4 border border-white/10 flex flex-col gap-1">
                  <span className="text-xxs font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Clock className="h-3 w-3 text-sky-400" />
                    Duración sesión
                  </span>
                  <span className="text-2xl font-semibold font-mono tabular-nums text-white">
                    {formatDurationMs(summary.avgSessionDurationMs)}
                  </span>
                  <span className="text-xxs text-slate-500 font-mono tabular-nums">
                    Stickiness {summary.stickinessPct}%
                  </span>
                </div>

                <div className="bg-slate-900 rounded-xl p-4 border border-white/10 flex flex-col gap-1">
                  <span className="text-xxs font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <BarChart3 className="h-3 w-3 text-rose-400" />
                    Rebote (1 pág)
                  </span>
                  <span className="text-2xl font-semibold font-mono tabular-nums text-white">
                    {summary.bounceRatePct}%
                  </span>
                  <span className="text-xxs text-slate-500">
                    {users.length} cuentas · {players.length} jug.
                  </span>
                </div>
              </div>

              {/* Charts Row: Daily Activity + Role Breakdown / Hourly Strip */}
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                {/* Daily Views Bar Chart */}
                <div className="xl:col-span-2 bg-slate-900 rounded-xl p-5 border border-white/10 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-slate-300">
                      Actividad diaria ({telemetryWindow === "7d" ? "últimos 7 días" : "últimos 30 días"})
                    </h3>
                    <span className="text-xxs font-mono text-slate-500">Páginas vistas · usuarios únicos</span>
                  </div>

                  <div className="h-44 flex items-end gap-1.5 pt-4 border-b border-white/10 pb-2">
                    {(stats?.dailySeries || []).map((day) => {
                      const heightPct = Math.max(2, Math.round((day.views / maxDailyViews) * 100));
                      const shortDate = day.date.slice(5);
                      return (
                        <div
                          key={day.date}
                          className="flex-1 flex flex-col items-center justify-end h-full group relative"
                          title={`${day.date}: ${day.views} vistas · ${day.uniqueUsers} usuarios · T. medio ${formatDurationMs(day.avgDwellMs)}`}
                        >
                          <div className="w-full flex items-end justify-center h-full">
                            <div
                              className={`w-full rounded-t-sm transition-colors ${
                                day.views > 0
                                  ? "bg-emerald-500/70 group-hover:bg-emerald-400"
                                  : "bg-slate-800/70"
                              }`}
                              style={{ height: day.views > 0 ? `${heightPct}%` : "4px" }}
                            />
                          </div>
                          {(telemetryWindow === "7d" || Number(day.date.slice(8)) % 5 === 0) && (
                            <span className="text-[9px] font-mono text-slate-500 mt-1.5 leading-none">
                              {shortDate}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Role Breakdown + Hourly Peak Strip */}
                <div className="bg-slate-900 rounded-xl p-5 border border-white/10 flex flex-col justify-between gap-5">
                  <div className="space-y-3">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-slate-300">
                      Perfil de uso (anonimizado)
                    </h3>
                    {(
                      [
                        { key: "staff", label: "Cuerpo Técnico", color: "bg-emerald-500" },
                        { key: "player", label: "Jugadores", color: "bg-sky-500" },
                        { key: "other", label: "Otros / Sin clasificar", color: "bg-slate-500" },
                      ] as const
                    ).map((item) => {
                      const entry = stats?.roleBreakdown[item.key] || { users: 0, views: 0, avgDwellMs: 0 };
                      const pct = totalRoleViews > 0 ? Math.round((entry.views / totalRoleViews) * 100) : 0;
                      return (
                        <div key={item.key} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-300">{item.label}</span>
                            <span className="font-mono tabular-nums text-slate-400">
                              {entry.users} usr · {pct}% · {formatDurationMs(entry.avgDwellMs)}
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-950 overflow-hidden">
                            <div className={`h-full ${item.color}`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="space-y-2 pt-3 border-t border-white/10">
                    <div className="flex items-center justify-between">
                      <span className="text-xxs font-mono uppercase tracking-wider text-slate-400">
                        Franja horaria (Madrid)
                      </span>
                      <span className="text-xxs font-mono text-slate-500">00h – 23h</span>
                    </div>
                    <div className="h-12 flex items-end gap-0.5">
                      {(stats?.hourlyDistribution || []).map((h) => {
                        const pct = h.views > 0 ? Math.max(10, Math.round((h.views / maxHourlyViews) * 100)) : 6;
                        return (
                          <div
                            key={h.hour}
                            title={`${String(h.hour).padStart(2, "0")}:00 — ${h.views} vistas`}
                            className={`flex-1 rounded-t-xs ${h.views > 0 ? "bg-sky-400/75 hover:bg-sky-300" : "bg-slate-800"}`}
                            style={{ height: `${pct}%` }}
                          />
                        );
                      })}
                    </div>
                    <div className="flex justify-between text-[9px] font-mono text-slate-500">
                      <span>00h</span>
                      <span>06h</span>
                      <span>12h</span>
                      <span>18h</span>
                      <span>23h</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Top Pages with Dwell Time & Share */}
              <div className="bg-slate-900 rounded-xl p-5 border border-white/10 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-slate-300">
                    Pantallas más visitadas y tiempo de permanencia
                  </h3>
                  <span className="text-xxs font-mono text-slate-500">
                    {(stats?.topPages || []).length} rutas principales
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-white/10 text-xxs font-mono uppercase text-slate-500">
                        <th className="py-2 pr-3">Sección / Ruta</th>
                        <th className="py-2 px-3 text-right">Vistas</th>
                        <th className="py-2 px-3 text-right w-32">% Tráfico</th>
                        <th className="py-2 px-3 text-right">Usr. únicos</th>
                        <th className="py-2 px-3 text-right">T. medio / pág</th>
                        <th className="py-2 pl-3 text-right">Tiempo total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {(stats?.topPages || []).length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-slate-500 italic">
                            No hay vistas registradas en este periodo.
                          </td>
                        </tr>
                      ) : (
                        (stats?.topPages || []).map((p) => (
                          <tr key={p.path} className="hover:bg-white/2">
                            <td className="py-2.5 pr-3">
                              <div className="font-medium text-white">{p.label}</div>
                              <div className="font-mono text-xxs text-slate-500">{p.path}</div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-white">
                              {p.views}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <div className="flex items-center justify-end gap-2">
                                <div className="w-16 h-1.5 rounded-full bg-slate-950 overflow-hidden">
                                  <div
                                    className="h-full bg-emerald-500"
                                    style={{ width: `${Math.max(2, p.sharePct)}%` }}
                                  />
                                </div>
                                <span className="font-mono tabular-nums text-slate-400 w-8 text-right">
                                  {p.sharePct}%
                                </span>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300">
                              {p.uniqueUsers}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-300">
                              {formatDurationMs(p.avgDwellMs)}
                            </td>
                            <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-slate-400">
                              {formatDurationMs(p.totalDwellMs)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Anonymized Users Activity + Top Features */}
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                <div className="xl:col-span-2 bg-slate-900 rounded-xl p-5 border border-white/10 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-slate-300">
                      Actividad por usuario anonimizado
                    </h3>
                    <span className="text-xxs font-mono px-2 py-0.5 rounded border border-emerald-500/20 bg-emerald-500/10 text-emerald-300">
                      Sin PII
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-b border-white/10 text-xxs font-mono uppercase text-slate-500">
                          <th className="py-2 pr-3">ID Anónimo</th>
                          <th className="py-2 px-2">Perfil</th>
                          <th className="py-2 px-2 text-right">Sesiones</th>
                          <th className="py-2 px-2 text-right">Vistas</th>
                          <th className="py-2 px-2 text-right">T. medio</th>
                          <th className="py-2 px-2 text-right">T. total</th>
                          <th className="py-2 px-2">Sección principal</th>
                          <th className="py-2 pl-2 text-right">Última visita</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {(stats?.anonymousUsers || []).length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-6 text-center text-slate-500 italic">
                              Sin actividad anonimizada en este periodo.
                            </td>
                          </tr>
                        ) : (
                          (stats?.anonymousUsers || []).map((u) => (
                            <tr key={u.anonId} className="hover:bg-white/2">
                              <td className="py-2.5 pr-3 font-mono text-white font-medium">{u.anonId}</td>
                              <td className="py-2.5 px-2">
                                <span
                                  className={`inline-flex px-1.5 py-0.5 rounded border text-[10px] font-mono uppercase ${
                                    u.roleGroup === "staff"
                                      ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-300"
                                      : u.roleGroup === "player"
                                      ? "bg-sky-500/10 border-sky-500/20 text-sky-300"
                                      : "bg-slate-800 border-white/10 text-slate-400"
                                  }`}
                                >
                                  {u.roleGroup === "staff" ? "Staff" : u.roleGroup === "player" ? "Jugador" : "Otro"}
                                </span>
                              </td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-300">{u.sessions}</td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-white">{u.pageViews}</td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-amber-300">{formatDurationMs(u.avgDwellMs)}</td>
                              <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-400">{formatDurationMs(u.totalDwellMs)}</td>
                              <td className="py-2.5 px-2 text-slate-300">{u.topPageLabel}</td>
                              <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-slate-500">{u.lastSeenDate}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Top Features Used */}
                <div className="bg-slate-900 rounded-xl p-5 border border-white/10 space-y-4">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-slate-300">
                    Utilidades más utilizadas
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-b border-white/10 text-xxs font-mono uppercase text-slate-500">
                          <th className="py-2">Acción</th>
                          <th className="py-2 text-right">Usr.</th>
                          <th className="py-2 text-right">Usos</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {(stats?.topFeatures || []).length === 0 ? (
                          <tr>
                            <td colSpan={3} className="py-6 text-center text-slate-500 italic">
                              No hay interacciones registradas
                            </td>
                          </tr>
                        ) : (
                          (stats?.topFeatures || []).map((f) => (
                            <tr key={f.feature_name} className="hover:bg-white/2">
                              <td className="py-2.5 text-slate-300 font-medium">{f.feature_name}</td>
                              <td className="py-2.5 text-right font-mono tabular-nums text-slate-400">{f.uniqueUsers}</td>
                              <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-white">{f.count}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Daily History Aggregation */}
              <div className="bg-slate-900 rounded-xl p-5 border border-white/10 space-y-4">
                <h3 className="text-xs font-mono uppercase tracking-wider text-slate-300">
                  Historial diario consolidado
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-white/10 text-xxs font-mono uppercase text-slate-500">
                        <th className="py-2">Fecha</th>
                        <th className="py-2 text-right">Usr. activos</th>
                        <th className="py-2 text-right">Sesiones</th>
                        <th className="py-2 text-right">Páginas vistas</th>
                        <th className="py-2 text-right">T. medio / pág</th>
                        <th className="py-2 pl-3">Pantalla principal</th>
                        <th className="py-2">Acción principal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {dailyStats.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-5 text-center text-slate-500 italic">
                            No hay agregaciones diarias registradas. Pulsa «Consolidar Datos Diarios».
                          </td>
                        </tr>
                      ) : (
                        dailyStats.map((stat, idx) => (
                          <tr key={idx} className="hover:bg-white/2">
                            <td className="py-2.5 font-mono font-medium text-white">{stat.date}</td>
                            <td className="py-2.5 text-right font-mono tabular-nums text-slate-300">{stat.active_users}</td>
                            <td className="py-2.5 text-right font-mono tabular-nums text-slate-400">{stat.total_sessions || "—"}</td>
                            <td className="py-2.5 text-right font-mono tabular-nums text-slate-300">{stat.total_page_views}</td>
                            <td className="py-2.5 text-right font-mono tabular-nums text-amber-300">
                              {stat.avg_duration_ms > 0 ? formatDurationMs(stat.avg_duration_ms) : "—"}
                            </td>
                            <td className="py-2.5 pl-3 font-mono text-emerald-400">{stat.most_viewed_screen}</td>
                            <td className="py-2.5 text-slate-300">{stat.most_used_feature}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          );
        })()}

        {/* TAB 2: ORGANIZATIONS */}
        {activeTab === "organizations" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* List of Organizations (Left Column) */}
              <div className="lg:col-span-2 space-y-4">
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-600" />
                  <input
                    type="text"
                    placeholder="Buscar organización por nombre o slug..."
                    value={orgSearch}
                    onChange={e => setOrgSearch(e.target.value)}
                    className="w-full rounded-xl bg-white/5 border border-white/10 pl-9 pr-4 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-emerald-500/50"
                  />
                </div>

                <div className="bg-card rounded-lg border border-border overflow-hidden">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-white/5 bg-white/1 text-[10px] text-slate-500 font-bold uppercase">
                        <th className="p-4">Nombre / ID</th>
                        <th className="p-4">Slug</th>
                        <th className="p-4">Tipo</th>
                        <th className="p-4">Fecha de Registro</th>
                        <th className="p-4 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {filteredOrgs.map(org => (
                        <tr key={org.id} className="hover:bg-white/1">
                          <td className="p-4 font-bold text-white">
                            {org.name}
                            <span className="block font-mono text-[9px] text-slate-600 mt-0.5">{org.id}</span>
                          </td>
                          <td className="p-4 text-slate-300 font-mono">{org.slug}</td>
                          <td className="p-4">
                            <Badge variant="secondary" className="capitalize text-[10px]">
                              {org.type === "club" ? "Club Deportivo" : "Academia"}
                            </Badge>
                          </td>
                          <td className="p-4 text-slate-400">{new Date(org.created_at).toLocaleDateString()}</td>
                          <td className="p-4 text-right">
                            <button
                              onClick={() => {
                                if (confirm(`¿Estás seguro de eliminar permanentemente la organización "${org.name}" y todos sus datos?`)) {
                                  handleAdminAction({ action: "delete_org", id: org.id });
                                }
                              }}
                              className="text-rose-400 hover:text-rose-350 p-1.5 rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
                              title="Eliminar organización"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Create Organization Form (Right Column) */}
              <div className="bg-card rounded-lg p-5 border border-border space-y-4 h-fit">
                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
                  <Plus className="h-4 w-4 text-emerald-400" />
                  Crear Nueva Organización
                </h3>

                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Nombre de la Organización</label>
                    <input
                      type="text"
                      placeholder="Ej. Club de Fútbol Real"
                      value={newOrgName}
                      onChange={e => {
                        setNewOrgName(e.target.value);
                        // Auto-generate slug
                        setNewOrgSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""));
                      }}
                      className="w-full rounded-xl bg-white/5 border border-white/10 px-3.5 py-2 text-xs text-white placeholder-slate-600 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Slug (Identificador URL)</label>
                    <input
                      type="text"
                      placeholder="ej-club-real"
                      value={newOrgSlug}
                      onChange={e => setNewOrgSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, ""))}
                      className="w-full rounded-xl bg-white/5 border border-white/10 px-3.5 py-2 text-xs text-white placeholder-slate-600 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1.5 border-t border-white/5 pt-2">
                    <label className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider">Administrador Principal</label>
                    <p className="text-[9px] text-slate-500 leading-normal">Se le creará una cuenta vinculada a esta organización.</p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Nombre Completo del Admin</label>
                    <input
                      type="text"
                      placeholder="Ej. Juan Pérez"
                      value={newOrgAdminName}
                      onChange={e => setNewOrgAdminName(e.target.value)}
                      className="w-full rounded-xl bg-white/5 border border-white/10 px-3.5 py-2 text-xs text-white placeholder-slate-600 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Correo Electrónico del Admin</label>
                    <input
                      type="email"
                      placeholder="admin@clubreal.com"
                      value={newOrgAdminEmail}
                      onChange={e => setNewOrgAdminEmail(e.target.value)}
                      className="w-full rounded-xl bg-white/5 border border-white/10 px-3.5 py-2 text-xs text-white placeholder-slate-600 focus:outline-none"
                    />
                  </div>

                  <button
                    onClick={() => {
                      if (!newOrgName || !newOrgSlug || !newOrgAdminEmail || !newOrgAdminName) {
                        alert("Por favor, rellena todos los campos.");
                        return;
                      }
                      handleAdminAction({
                        action: "create_org",
                        name: newOrgName,
                        slug: newOrgSlug,
                        adminEmail: newOrgAdminEmail,
                        adminName: newOrgAdminName
                      });
                    }}
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold py-2.5 transition-all cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    Crear Organización y Admin
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: USERS & STAFF */}
        {activeTab === "users" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              
              {/* Users List (Left Column) */}
              <div className="lg:col-span-2 space-y-4">
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-600" />
                  <input
                    type="text"
                    placeholder="Buscar usuario por correo o rol..."
                    value={userSearch}
                    onChange={e => setUserSearch(e.target.value)}
                    className="w-full rounded-xl bg-white/5 border border-white/10 pl-9 pr-4 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-emerald-500/50"
                  />
                </div>

                <div className="bg-card rounded-lg border border-border overflow-hidden">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-white/5 bg-white/1 text-[10px] text-slate-500 font-bold uppercase">
                        <th className="p-4">Usuario (Correo)</th>
                        <th className="p-4">Organización</th>
                        <th className="p-4">Rol Principal</th>
                        <th className="p-4 text-center">Permisos Admin</th>
                        <th className="p-4 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {filteredUsers.map((user, idx) => {
                        const isPrimaryAdminRole = user.role === "super_admin" || user.role === "club_admin";
                        const hasAdminAccess = isPrimaryAdminRole || user.is_admin === true;

                        return (
                          <tr key={idx} className="hover:bg-white/1">
                            <td className="p-4 font-bold text-white">
                              {user.email}
                              <span className="block font-mono text-[9px] text-slate-600 mt-0.5">UID: {user.id}</span>
                            </td>
                            <td className="p-4">
                              <select
                                value={user.organization_id || ""}
                                onChange={async (e) => {
                                  const targetOrgId = e.target.value || null;
                                  const selectedOrg = organizations.find((o) => o.id === targetOrgId);
                                  await handleAdminAction({
                                    action: "assign_user_organization_role",
                                    userId: user.id,
                                    organizationId: targetOrgId,
                                    role: user.role,
                                  });
                                  setUsers((prev) =>
                                    prev.map((u) =>
                                      u.id === user.id
                                        ? { ...u, organization_id: targetOrgId, organization_name: selectedOrg?.name || "Ninguna" }
                                        : u
                                    )
                                  );
                                }}
                                className="rounded-xl bg-slate-900 border border-white/10 text-white text-[11px] font-semibold px-2.5 py-1.5 focus:outline-none cursor-pointer w-full max-w-[170px]"
                              >
                                <option value="">-- Sin Organización --</option>
                                {organizations.map((org) => (
                                  <option key={org.id} value={org.id}>
                                    {org.name}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="p-4">
                              <select
                                value={user.role}
                                onChange={async (e) => {
                                  const newRole = e.target.value;
                                  await handleAdminAction({
                                    action: "assign_user_organization_role",
                                    userId: user.id,
                                    organizationId: user.organization_id,
                                    role: newRole,
                                  });
                                  setUsers((prev) =>
                                    prev.map((u) => (u.id === user.id ? { ...u, role: newRole } : u))
                                  );
                                }}
                                className="rounded-xl bg-slate-900 border border-white/10 text-white text-[11px] font-semibold px-2.5 py-1.5 focus:outline-none cursor-pointer"
                              >
                                <option value="super_admin">Super Administrador</option>
                                <option value="club_admin">Admin de Club</option>
                                <option value="academy_director">Director Academia</option>
                                <option value="academy_coordinator">Coordinador Academia</option>
                                <option value="head_coach">Primer Entrenador</option>
                                <option value="coach">Entrenador</option>
                                <option value="assistant_coach">Segundo Entrenador</option>
                                <option value="physical_coach">Prep. Físico</option>
                                <option value="medical_director">Director Médico</option>
                                <option value="physio">Fisioterapeuta</option>
                                <option value="sporting_director">Director Dep.</option>
                                <option value="youth_director">Director Cantera</option>
                                <option value="analyst">Analista</option>
                                <option value="player">Jugador</option>
                              </select>
                            </td>
                            <td className="p-4 text-center">
                              <label className="inline-flex items-center gap-1.5 cursor-pointer bg-white/5 border border-white/10 px-2.5 py-1 rounded-xl hover:bg-white/10 transition-all select-none">
                                <input
                                  type="checkbox"
                                  checked={hasAdminAccess}
                                  disabled={isPrimaryAdminRole}
                                  onChange={async (e) => {
                                    const nextState = e.target.checked;
                                    await handleAdminAction({
                                      action: "toggle_user_admin_permission",
                                      userId: user.id,
                                      isAdmin: nextState,
                                    });
                                    setUsers((prev) =>
                                      prev.map((u) => (u.id === user.id ? { ...u, is_admin: nextState } : u))
                                    );
                                  }}
                                  className="rounded border-white/20 text-emerald-500 focus:ring-emerald-500/30 cursor-pointer"
                                />
                                <span className={`text-[10px] font-bold ${hasAdminAccess ? "text-emerald-400" : "text-slate-400"}`}>
                                  {hasAdminAccess ? "✓ Admin" : "No Admin"}
                                </span>
                              </label>
                            </td>
                            <td className="p-4 text-right">
                              <button
                                onClick={() => {
                                  if (confirm(`¿Estás seguro de eliminar permanentemente la cuenta de "${user.email}"?`)) {
                                    handleAdminAction({ action: "delete_user", userId: user.id });
                                  }
                                }}
                                className="text-rose-400 hover:text-rose-350 p-1.5 rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
                                title="Eliminar cuenta"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Send Invitation Form (Right Column) */}
              <div className="bg-card rounded-lg p-5 border border-border space-y-4 h-fit">
                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5">
                  <Mail className="h-4 w-4 text-emerald-400" />
                  Enviar Invitación de Registro
                </h3>
                
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Correo Electrónico</label>
                    <input
                      type="email"
                      placeholder="correo@ejemplo.com"
                      value={inviteEmail}
                      onChange={e => setInviteEmail(e.target.value)}
                      className="w-full rounded-xl bg-white/5 border border-white/10 px-3.5 py-2 text-xs text-white placeholder-slate-600 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Rol Propuesto</label>
                    <select
                      value={inviteRole}
                      onChange={e => setInviteRole(e.target.value)}
                      className="w-full rounded-xl bg-slate-900 border border-white/10 px-3 py-2 text-xs text-white focus:outline-none cursor-pointer"
                    >
                      <option value="club_admin">Administrador de Club</option>
                      <option value="head_coach">Primer Entrenador</option>
                      <option value="coach">Entrenador</option>
                      <option value="physical_coach">Preparador Físico</option>
                      <option value="sporting_director">Director Deportivo</option>
                      <option value="player">Jugador</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Organización Destino</label>
                    <select
                      value={inviteOrgId}
                      onChange={e => setInviteOrgId(e.target.value)}
                      className="w-full rounded-xl bg-slate-900 border border-white/10 px-3 py-2 text-xs text-white focus:outline-none cursor-pointer"
                    >
                      <option value="">-- Seleccionar Club/Academia --</option>
                      {organizations.map(org => (
                        <option key={org.id} value={org.id}>
                          {org.name} ({org.slug})
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    onClick={() => {
                      if (!inviteEmail || !inviteOrgId) {
                        alert("Por favor rellena el correo y selecciona la organización.");
                        return;
                      }
                      handleAdminAction({
                        action: "invite_user",
                        email: inviteEmail,
                        role: inviteRole,
                        organizationId: inviteOrgId
                      });
                    }}
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold py-2.5 transition-all cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    Crear & Vincular Invitado
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: PLAYERS */}
        {activeTab === "players" && (
          <div className="space-y-6">
            <div className="relative max-w-md">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-600" />
              <input
                type="text"
                placeholder="Buscar jugador por nombre..."
                value={playerSearch}
                onChange={e => setPlayerSearch(e.target.value)}
                className="w-full rounded-xl bg-white/5 border border-white/10 pl-9 pr-4 py-2 text-xs text-white placeholder-slate-600 focus:outline-none"
              />
            </div>

            <div className="bg-card rounded-lg border border-border overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-white/5 bg-white/1 text-[10px] text-slate-500 font-bold uppercase">
                    <th className="p-4">Jugador</th>
                    <th className="p-4">Organización</th>
                    <th className="p-4">Estado Físico</th>
                    <th className="p-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredPlayers.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-4 text-center text-slate-500 italic">No hay jugadores registrados</td>
                    </tr>
                  ) : (
                    filteredPlayers.map(player => (
                      <tr key={player.id} className="hover:bg-white/1">
                        <td className="p-4 font-bold text-white">
                          {player.first_name} {player.last_name}
                          <span className="block font-mono text-[9px] text-slate-600 mt-0.5">ID: {player.id}</span>
                        </td>
                        <td className="p-4 text-slate-300 font-semibold">{player.organization_name || "ClubLab"}</td>
                        <td className="p-4">
                          <span className={`inline-flex items-center text-[10px] font-extrabold px-2 py-0.5 rounded border ${
                            player.physical_status === "green"
                              ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
                              : player.physical_status === "yellow"
                              ? "bg-amber-500/10 border-amber-500/20 text-amber-400"
                              : "bg-rose-500/10 border-rose-500/20 text-rose-400"
                          }`}>
                            {player.physical_status === "green" ? "Óptimo" : player.physical_status === "yellow" ? "Control" : "Vigilar"}
                          </span>
                        </td>
                        <td className="p-4 text-right">
                          <button
                            onClick={() => {
                              if (confirm(`¿Estás seguro de eliminar permanentemente al jugador "${player.first_name} ${player.last_name}"?`)) {
                                handleAdminAction({ action: "delete_player", playerId: player.id });
                              }
                            }}
                            className="text-rose-400 hover:text-rose-350 p-1.5 rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
                            title="Eliminar jugador"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 5: GLOBAL POSITION EDITOR & PENDING REQUESTS */}
        {activeTab === "requests" && (
          <div className="space-y-6">
            {/* Global Position Editor (super_admin can override ANY player in statistics) */}
            <div className="bg-slate-900 rounded-xl border border-white/10 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-mono uppercase tracking-wider text-white flex items-center gap-2">
                    <Globe className="h-4 w-4 text-emerald-400" />
                    Editor Global de Posiciones (Todas las Estadísticas)
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Como Superadmin puedes modificar la posición de cualquier jugador en las estadísticas federativas. Los cambios se aplican a todos los clubes.
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                  <input
                    type="text"
                    placeholder="Buscar jugador en estadísticas federativas (ej. apellidos, nombre)..."
                    value={statPlayerQuery}
                    onChange={(e) => setStatPlayerQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleSearchStatPlayers();
                    }}
                    className="w-full rounded-xl bg-slate-950 border border-white/10 pl-9 pr-4 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500/40"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSearchStatPlayers}
                  disabled={statSearching || statPlayerQuery.trim().length < 2}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {statSearching ? "Buscando..." : "Buscar"}
                </button>
              </div>

              {statSearchResults.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-white/10 bg-slate-950">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-white/10 text-xxs font-mono uppercase text-slate-500">
                        <th className="p-3">Jugador</th>
                        <th className="p-3">Club / Liga</th>
                        <th className="p-3">Pos. actual BD</th>
                        <th className="p-3">Nueva posición</th>
                        <th className="p-3 text-right">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {statSearchResults.map((sp) => {
                        const existingGlobal = globalOverrides.find(
                          (g) => g.player_key === sp.player_key
                        );
                        const selectedVal =
                          draftPositions[sp.player_key] ||
                          existingGlobal?.position ||
                          sp.db_position ||
                          "midfielder";
                        return (
                          <tr key={sp.player_key} className="hover:bg-white/2">
                            <td className="p-3 font-semibold text-white">{sp.player_name}</td>
                            <td className="p-3 text-slate-400">
                              <div>{sp.team_name || "—"}</div>
                              <div className="text-xxs text-slate-500">{sp.competition} · {sp.season}</div>
                            </td>
                            <td className="p-3">
                              <span className="font-mono text-xxs text-slate-300">
                                {existingGlobal
                                  ? `${getStatPositionLabel(existingGlobal.position)} (Global)`
                                  : getStatPositionLabel(sp.db_position)}
                              </span>
                            </td>
                            <td className="p-3">
                              <select
                                value={selectedVal}
                                onChange={(e) =>
                                  setDraftPositions((prev) => ({
                                    ...prev,
                                    [sp.player_key]: e.target.value,
                                  }))
                                }
                                className="rounded-lg bg-slate-900 border border-white/10 text-white text-xs px-2.5 py-1 outline-none"
                              >
                                {POSITION_OPTIONS.map((p) => (
                                  <option key={p.value} value={p.value}>
                                    {p.label}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="p-3 text-right">
                              <button
                                type="button"
                                disabled={loading}
                                onClick={() =>
                                  handleSaveGlobalPosition(sp.player_name, selectedVal, sp.team_name)
                                }
                                className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                              >
                                Guardar Global
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Active Global Overrides */}
              {globalOverrides.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-white/10">
                  <div className="text-xxs font-mono uppercase tracking-wider text-slate-400">
                    Posiciones globales activas ({globalOverrides.length})
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-white/10 bg-slate-950">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-b border-white/10 text-xxs font-mono uppercase text-slate-500">
                          <th className="p-3">Jugador</th>
                          <th className="p-3">Equipo</th>
                          <th className="p-3">Posición Global</th>
                          <th className="p-3 text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {globalOverrides.map((ov) => (
                          <tr key={ov.player_key} className="hover:bg-white/2">
                            <td className="p-3 font-medium text-white">{ov.player_name}</td>
                            <td className="p-3 text-slate-400">{ov.team_name || "—"}</td>
                            <td className="p-3">
                              <span className="inline-flex px-2 py-0.5 rounded border bg-emerald-500/10 border-emerald-500/20 text-emerald-300 text-xxs font-mono uppercase">
                                {getStatPositionLabel(ov.position)}
                              </span>
                            </td>
                            <td className="p-3 text-right">
                              <button
                                type="button"
                                disabled={loading}
                                onClick={() => {
                                  if (confirm(`¿Eliminar el override global de "${ov.player_name}"?`)) {
                                    handleDeleteGlobalPosition(ov.player_key, ov.player_name);
                                  }
                                }}
                                className="text-rose-400 hover:text-rose-300 p-1 rounded hover:bg-white/5 cursor-pointer"
                                title="Eliminar override global"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-mono uppercase tracking-wider text-slate-300">
                Solicitudes pendientes de cuerpos técnicos (jugadores externos)
              </h3>

              <div className="bg-slate-900 rounded-xl border border-white/10 overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-white/10 text-xxs text-slate-500 font-mono uppercase">
                      <th className="p-4">Jugador</th>
                      <th className="p-4">Organización / Club</th>
                      <th className="p-4">Posición Propuesta</th>
                      <th className="p-4 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {pendingRequests.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-5 text-center text-slate-500 italic">
                          No hay solicitudes de cambio de posición pendientes de aprobación.
                        </td>
                      </tr>
                    ) : (
                      pendingRequests.map((req, idx) => (
                        <tr key={idx} className="hover:bg-white/2">
                          <td className="p-4 font-semibold text-white">
                            {req.playerName}
                          </td>
                          <td className="p-4 text-slate-300">
                            {req.organizationName}
                            <span className="block font-mono text-xxs text-slate-500 mt-0.5">{req.organizationId}</span>
                          </td>
                          <td className="p-4">
                            <span className="inline-flex items-center text-xxs font-mono uppercase px-2 py-0.5 rounded border bg-amber-500/10 border-amber-500/20 text-amber-300">
                              {getStatPositionLabel(req.suggestedPosition)}
                            </span>
                          </td>
                          <td className="p-4 text-right space-x-2">
                            <button
                              onClick={() => {
                                if (confirm(`¿Aprobar el cambio de posición de "${req.playerName}" globalmente?`)) {
                                  handleAdminAction({
                                    action: "approve_position_override",
                                    organizationId: req.organizationId,
                                    playerName: req.playerName
                                  });
                                }
                              }}
                              className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                            >
                              Aprobar (Global)
                            </button>
                            <button
                              onClick={() => {
                                if (confirm(`¿Rechazar la propuesta de "${req.playerName}" en ${req.organizationName}?`)) {
                                  handleAdminAction({
                                    action: "reject_position_override",
                                    organizationId: req.organizationId,
                                    playerName: req.playerName
                                  });
                                }
                              }}
                              className="bg-rose-500/10 border border-rose-500/30 text-rose-300 hover:bg-rose-600 hover:text-white text-xs font-medium px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                            >
                              Rechazar
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: PENDING REGISTRATION APPROVALS */}
        {activeTab === "approvals" && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold text-slate-300 uppercase tracking-widest flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  Solicitudes de Registro Pendientes de Aprobación ({pendingInvitations.length})
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Futbolistas o usuarios que se han registrado sin invitación previa. Requieren tu aprobación explícita como Administrador del Club.
                </p>
              </div>
            </div>

            <div className="bg-card rounded-xl border border-border overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-white/5 bg-white/1 text-[10px] text-slate-500 font-bold uppercase">
                    <th className="p-4">Solicitante</th>
                    <th className="p-4">Correo Electrónico</th>
                    <th className="p-4">Rol Solicitado</th>
                    <th className="p-4">Fecha</th>
                    <th className="p-4 text-right">Acción de Aprobación</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {pendingInvitations.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-400 italic">
                        No hay solicitudes de registro pendientes de aprobación. Todos los usuarios están al día.
                      </td>
                    </tr>
                  ) : (
                    pendingInvitations.map((inv: any) => (
                      <tr key={inv.id} className="hover:bg-white/5 transition-colors">
                        <td className="p-4 font-bold text-white">
                          {inv.metadata?.fullName || inv.email.split("@")[0]}
                        </td>
                        <td className="p-4 text-slate-300 font-mono">{inv.email}</td>
                        <td className="p-4">
                          <span className="inline-flex items-center text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border bg-amber-500/10 border-amber-500/20 text-amber-400 uppercase">
                            {inv.role === "player" ? "Futbolista / Jugador" : inv.role}
                          </span>
                        </td>
                        <td className="p-4 text-slate-400 font-mono text-[11px]">
                          {inv.created_at ? new Date(inv.created_at).toLocaleDateString("es-ES") : "Hoy"}
                        </td>
                        <td className="p-4 text-right space-x-2">
                          <button
                            onClick={async () => {
                              if (confirm(`¿Aprobar el acceso definitivo de "${inv.metadata?.fullName || inv.email}" al club?`)) {
                                await handleAdminAction({
                                  action: "approve_registration_request",
                                  invitationId: inv.id,
                                });
                                setPendingInvitations((prev) => prev.filter((i) => i.id !== inv.id));
                              }
                            }}
                            className="bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold px-3.5 py-1.5 rounded-xl transition-all cursor-pointer shadow"
                          >
                            ✓ Aprobar Acceso
                          </button>
                          <button
                            onClick={async () => {
                              if (confirm(`¿Rechazar la solicitud de "${inv.metadata?.fullName || inv.email}"?`)) {
                                await handleAdminAction({
                                  action: "reject_registration_request",
                                  invitationId: inv.id,
                                });
                                setPendingInvitations((prev) => prev.filter((i) => i.id !== inv.id));
                              }
                            }}
                            className="bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-400 text-[11px] font-bold px-3 py-1.5 rounded-xl transition-all cursor-pointer"
                          >
                            ✕ Rechazar
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
