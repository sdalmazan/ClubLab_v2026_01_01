"use client";

import React, { useState, useMemo } from "react";
import {
  X,
  Calendar,
  Search,
  Download,
  Filter,
  Activity,
  HeartPulse,
  Scale,
  Smile,
  Zap,
  Moon,
  Clock,
  ChevronRight,
  AlertTriangle,
  FileSpreadsheet,
  CheckCircle2,
} from "lucide-react";

export interface TeamCheckinHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  players: any[];
  sessions: any[];
  onSelectPlayer?: (player: any, initialSessionId?: string) => void;
}

export function TeamCheckinHistoryModal({
  isOpen,
  onClose,
  players = [],
  sessions = [],
  onSelectPlayer,
}: TeamCheckinHistoryModalProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSessionFilter, setSelectedSessionFilter] = useState<string>("all");
  const [metricFilter, setMetricFilter] = useState<"all" | "with_discomfort" | "high_fatigue" | "has_weight" | "has_rpe">("all");

  // Filter valid sessions (exclude rest days)
  const validSessions = useMemo(() => {
    return (sessions || []).filter(
      (s: any) => s.session_type !== "rest" && !s.title?.toLowerCase().includes("descanso")
    );
  }, [sessions]);

  // Aggregate all history entries (Session x Player)
  const historyEntries = useMemo(() => {
    const entries: any[] = [];

    // Helper map of player
    const playerMap = new Map<string, any>();
    players.forEach((p) => playerMap.set(p.id, p));

    validSessions.forEach((sess: any) => {
      const sessDate = sess.date;
      const sessTitle = sess.title || "Sesión de Entrenamiento";

      // 1. Check wellness checkins in this session
      const wList = sess.wellness_checkins || [];
      const rList = sess.rpe_entries || [];
      const attList = sess.session_attendance || [];

      players.forEach((player: any) => {
        const pId = player.id;
        const playerName = player.sporting_name || `${player.first_name || ""} ${player.last_name || ""}`.trim() || "Jugador";
        const jersey = player.membership?.jersey_number ?? player.jersey_number ?? null;

        const w = wList.find((item: any) => item.player_id === pId);
        const rpeEntry = rList.find((item: any) => item.player_id === pId);
        const att = attList.find((item: any) => item.player_id === pId);

        const rpe = att?.rpe != null
          ? { rpe: att.rpe, notes: att.notes, status: att.status, post_feeling: rpeEntry?.post_feeling }
          : rpeEntry?.rpe != null
          ? { rpe: rpeEntry.rpe, notes: rpeEntry.notes || rpeEntry.comments, post_feeling: rpeEntry.post_feeling }
          : null;

        // If player has checkin or checkout for this session, or session attendance
        if (w || rpe || att) {
          entries.push({
            id: `${sess.id}_${pId}`,
            sessionId: sess.id,
            sessionTitle: sessTitle,
            sessionDate: sessDate,
            sessionType: sess.session_type,
            player,
            playerId: pId,
            playerName,
            jersey,
            checkin: w || null,
            checkout: rpe || null,
            attendanceStatus: att?.status || (w || rpe ? "present" : "unmarked"),
          });
        }
      });
    });

    return entries.sort((a, b) => (b.sessionDate || "").localeCompare(a.sessionDate || ""));
  }, [validSessions, players]);

  // Filter entries based on user selection
  const filteredEntries = useMemo(() => {
    return historyEntries.filter((item) => {
      // Session filter
      if (selectedSessionFilter !== "all" && item.sessionId !== selectedSessionFilter) {
        return false;
      }

      // Search query (player name or jersey)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = item.playerName.toLowerCase().includes(q);
        const matchesJersey = item.jersey?.toString().includes(q);
        const matchesDate = item.sessionDate?.includes(q);
        if (!matchesName && !matchesJersey && !matchesDate) return false;
      }

      // Metric filter
      if (metricFilter === "with_discomfort") {
        if (!item.checkin?.has_discomfort && !item.checkin?.discomfort_body_part) return false;
      }
      if (metricFilter === "high_fatigue") {
        if (!item.checkin || (item.checkin.fatigue ?? 0) < 3) return false;
      }
      if (metricFilter === "has_weight") {
        if (item.checkin?.weight_kg == null) return false;
      }
      if (metricFilter === "has_rpe") {
        if (item.checkout?.rpe == null) return false;
      }

      return true;
    });
  }, [historyEntries, selectedSessionFilter, searchQuery, metricFilter]);

  // Export to CSV
  const handleExportCSV = () => {
    if (filteredEntries.length === 0) return;

    const headers = [
      "Fecha",
      "Sesion",
      "Dorsal",
      "Jugador",
      "Sueno (1-5)",
      "Fatiga (1-5)",
      "Animo (1-5)",
      "Dolor Muscular (1-5)",
      "Estres (1-5)",
      "Peso (kg)",
      "Molestia",
      "Notas Checkin",
      "Check-out RPE",
      "Sensacion Post",
      "Notas Checkout",
    ];

    const rows = filteredEntries.map((e) => [
      e.sessionDate || "",
      `"${(e.sessionTitle || "").replace(/"/g, '""')}"`,
      e.jersey ?? "",
      `"${(e.playerName || "").replace(/"/g, '""')}"`,
      e.checkin?.sleep_quality ?? "",
      e.checkin?.fatigue ?? "",
      e.checkin?.mood ?? "",
      e.checkin?.muscle_soreness ?? "",
      e.checkin?.stress ?? "",
      e.checkin?.weight_kg ?? "",
      e.checkin?.discomfort_body_part ? `"${e.checkin.discomfort_body_part.replace(/"/g, '""')}"` : "",
      e.checkin?.notes ? `"${e.checkin.notes.replace(/"/g, '""')}"` : "",
      e.checkout?.rpe ?? "",
      e.checkout?.post_feeling ?? "",
      e.checkout?.notes ? `"${e.checkout.notes.replace(/"/g, '""')}"` : "",
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `historico_checkin_checkout_${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[110] bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-white/15 w-full max-w-5xl rounded-3xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-white/10 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-400">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-emerald-400">
                  Histórico de Registros
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/10 text-slate-300">
                  {filteredEntries.length} registros
                </span>
              </div>
              <h2 className="text-base sm:text-lg font-bold text-white mt-0.5">
                Historial Completo de Check-in (Wellness) & Check-out (RPE)
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleExportCSV}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 rounded-xl text-xs font-bold transition-all cursor-pointer"
              title="Descargar en formato CSV"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar CSV</span>
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-white/10 text-slate-400 hover:text-white transition-all cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filters Bar */}
        <div className="p-3 sm:p-4 border-b border-white/10 bg-slate-950/40 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          {/* Search by name / jersey */}
          <div className="relative w-full md:w-64">
            <Search className="size-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por jugador o dorsal..."
              className="w-full bg-slate-900 border border-white/15 rounded-xl pl-9 pr-8 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 text-xs font-bold"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          {/* Session Selector Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedSessionFilter}
              onChange={(e) => setSelectedSessionFilter(e.target.value)}
              className="bg-slate-900 border border-white/15 text-white text-xs font-bold px-3 py-1.5 rounded-xl focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
            >
              <option value="all">Todas las Sesiones ({validSessions.length})</option>
              {validSessions.map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.date || "Fecha"} — {s.title || "Sesión"}
                </option>
              ))}
            </select>

            {/* Quick Metric Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {[
                { key: "all", label: "Todos" },
                { key: "with_discomfort", label: "⚠️ Molestias" },
                { key: "high_fatigue", label: "🔥 Fatiga ≥ 3" },
                { key: "has_weight", label: "⚖️ Con Báscula" },
                { key: "has_rpe", label: "🏁 Con RPE" },
              ].map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setMetricFilter(tab.key as any)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all whitespace-nowrap cursor-pointer ${
                    metricFilter === tab.key
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                      : "bg-white/5 text-slate-400 hover:bg-white/10 border border-white/5"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Historical Table View */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {filteredEntries.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-400 space-y-2">
              <AlertTriangle className="size-8 text-amber-400 mx-auto" />
              <p className="font-bold text-slate-200 text-sm">No se encontraron registros en el histórico</p>
              <p className="text-slate-500 text-[11px]">
                Prueba a seleccionar "Todas las Sesiones" o ajusta los filtros de búsqueda.
              </p>
            </div>
          ) : (
            <div className="border border-white/10 rounded-2xl bg-slate-950 overflow-hidden shadow-inner">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-white/5 text-[10px] uppercase font-extrabold text-slate-400 border-b border-white/10">
                    <tr>
                      <th className="p-3">Fecha & Sesión</th>
                      <th className="p-3">Jugador</th>
                      <th className="p-3 text-center">Sueño</th>
                      <th className="p-3 text-center">Fatiga</th>
                      <th className="p-3 text-center">Estrés</th>
                      <th className="p-3 text-center">Dolor</th>
                      <th className="p-3 text-center">Peso</th>
                      <th className="p-3 text-center">Check-out (RPE)</th>
                      <th className="p-3">Notas / Molestias</th>
                      <th className="p-3 text-right">Ficha</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 text-slate-300">
                    {filteredEntries.map((item) => {
                      const c = item.checkin;
                      const r = item.checkout;

                      const isLowSleep = c?.sleep_quality != null && c.sleep_quality <= 2;
                      const isHighFatigue = c?.fatigue != null && c.fatigue >= 4;
                      const isHighStress = c?.stress != null && c.stress >= 4;
                      const isHighSoreness = c?.muscle_soreness != null && c.muscle_soreness >= 4;
                      const hasDiscomfort = c?.has_discomfort || c?.discomfort_body_part;

                      return (
                        <tr
                          key={item.id}
                          onClick={() => {
                            if (onSelectPlayer) {
                              onSelectPlayer(item.player, item.sessionId);
                            }
                          }}
                          className="hover:bg-slate-800/60 transition-colors cursor-pointer group"
                        >
                          {/* Date & Session */}
                          <td className="p-3 whitespace-nowrap">
                            <span className="font-bold text-white block text-xs">
                              {item.sessionDate || "Hoy"}
                            </span>
                            <span className="text-[10px] text-slate-400 block truncate max-w-[140px]" title={item.sessionTitle}>
                              {item.sessionTitle}
                            </span>
                          </td>

                          {/* Player */}
                          <td className="p-3 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              {item.jersey != null && (
                                <span className="font-mono text-[10px] font-bold text-slate-500 w-5 text-right">
                                  #{item.jersey}
                                </span>
                              )}
                              <span className="font-bold text-slate-200 group-hover:text-emerald-400 transition-colors">
                                {item.playerName}
                              </span>
                            </div>
                          </td>

                          {/* Sleep */}
                          <td className="p-3 text-center">
                            {c?.sleep_quality ? (
                              <span className={`font-bold ${isLowSleep ? "text-rose-400 bg-rose-500/15 px-1.5 py-0.5 rounded border border-rose-500/20" : "text-slate-300"}`}>
                                {c.sleep_quality}/5
                              </span>
                            ) : (
                              <span className="text-slate-600">–</span>
                            )}
                          </td>

                          {/* Fatigue */}
                          <td className="p-3 text-center">
                            {c?.fatigue ? (
                              <span className={`font-bold ${isHighFatigue ? "text-rose-400 bg-rose-500/15 px-1.5 py-0.5 rounded border border-rose-500/20" : (c.fatigue >= 3 ? "text-amber-400" : "text-slate-300")}`}>
                                {c.fatigue}/5
                              </span>
                            ) : (
                              <span className="text-slate-600">–</span>
                            )}
                          </td>

                          {/* Stress */}
                          <td className="p-3 text-center">
                            {c?.stress ? (
                              <span className={`font-bold ${isHighStress ? "text-amber-400" : "text-slate-400"}`}>
                                {c.stress}/5
                              </span>
                            ) : (
                              <span className="text-slate-600">–</span>
                            )}
                          </td>

                          {/* Muscle Soreness */}
                          <td className="p-3 text-center">
                            {c?.muscle_soreness ? (
                              <span className={`font-bold ${isHighSoreness ? "text-rose-400" : "text-slate-400"}`}>
                                {c.muscle_soreness}/5
                              </span>
                            ) : (
                              <span className="text-slate-600">–</span>
                            )}
                          </td>

                          {/* Weight */}
                          <td className="p-3 text-center">
                            {c?.weight_kg ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                                <Scale className="w-3 h-3" />
                                {c.weight_kg} kg
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-500 italic">Sin peso</span>
                            )}
                          </td>

                          {/* Checkout RPE */}
                          <td className="p-3 text-center">
                            {r?.rpe ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-black text-sky-300 bg-sky-500/15 px-2 py-0.5 rounded border border-sky-500/30">
                                RPE {r.rpe}/10
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-500 font-mono">Sin RPE</span>
                            )}
                          </td>

                          {/* Notes / Discomfort */}
                          <td className="p-3 max-w-[200px] text-[11px]">
                            {hasDiscomfort && (
                              <span className="inline-block text-[9px] font-bold text-amber-300 bg-amber-500/20 px-1.5 py-0.5 rounded border border-amber-500/30 mr-1">
                                ⚠ {c.discomfort_body_part || "Molestia"}
                              </span>
                            )}
                            {c?.notes && <span className="text-slate-300 italic truncate block">"{c.notes}"</span>}
                            {r?.notes && <span className="text-sky-300 italic truncate block">Out: "{r.notes}"</span>}
                            {!hasDiscomfort && !c?.notes && !r?.notes && (
                              <span className="text-slate-600">–</span>
                            )}
                          </td>

                          {/* Detail Action */}
                          <td className="p-3 text-right">
                            <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-emerald-400 group-hover:translate-x-0.5 transition-all ml-auto" />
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

        {/* Modal Footer */}
        <div className="p-4 border-t border-white/10 bg-slate-950/60 flex items-center justify-between text-xs text-slate-400">
          <span>Haz clic en cualquier fila para abrir el desglose individual de ese futbolista.</span>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs rounded-xl transition-all cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
