"use client";

import { useState } from "react";
import { Star, Trash2, GitCompare, Save, FileText } from "lucide-react";

export interface ShortlistItem {
  id: string;
  player_name: string;
  team_name: string | null;
  season: string;
  competition: string | null;
  position: string | null;
  priority: "high" | "medium" | "watch";
  notes: string | null;
  created_at?: string;
}

interface ShortlistWorkspaceProps {
  items: ShortlistItem[];
  onRefresh: () => Promise<void>;
  onOpenPlayerProfile: (playerName: string) => void;
  onCompareSelected: (items: ShortlistItem[]) => void;
}

const PRIORITY_STYLES: Record<string, string> = {
  high: "border-rose-500/35 bg-rose-500/10 text-rose-300",
  medium: "border-amber-500/35 bg-amber-500/10 text-amber-300",
  watch: "border-white/10 bg-slate-950 text-slate-300",
};

const PRIORITY_LABELS: Record<string, string> = {
  high: "Alta",
  medium: "Media",
  watch: "Seguimiento",
};

export function ShortlistWorkspace({
  items,
  onRefresh,
  onOpenPlayerProfile,
  onCompareSelected,
}: ShortlistWorkspaceProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftNotes, setDraftNotes] = useState("");
  const [draftPriority, setDraftPriority] = useState<"high" | "medium" | "watch">("medium");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [priorityFilter, setPriorityFilter] = useState<"all" | "high" | "medium" | "watch">("all");

  const filtered =
    priorityFilter === "all" ? items : items.filter((i) => i.priority === priorityFilter);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSave = async (item: ShortlistItem) => {
    setSavingId(item.id);
    try {
      const res = await fetch("/api/scouting/shortlist", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.id,
          priority: draftPriority,
          notes: draftNotes,
        }),
      });
      if (res.ok) {
        await onRefresh();
        setEditingId(null);
      }
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setSavingId(id);
    try {
      const res = await fetch(`/api/scouting/shortlist?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setSelectedIds((prev) => prev.filter((x) => x !== id));
        await onRefresh();
      }
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-white/10 bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Star className="h-4 w-4 text-amber-400 fill-amber-400" />
          <h3 className="text-sm font-bold text-white tracking-tight">
            Cartera de Scouting ({items.length})
          </h3>
          <div className="flex gap-1 p-0.5 bg-slate-950 rounded-md border border-white/10 ml-2">
            {(["all", "high", "medium", "watch"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPriorityFilter(p)}
                className={`px-2.5 py-1 text-[10px] font-mono font-bold uppercase rounded cursor-pointer transition-colors ${
                  priorityFilter === p
                    ? "bg-primary text-primary-foreground"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {p === "all" ? "Todos" : PRIORITY_LABELS[p]}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          disabled={selectedIds.length < 2}
          onClick={() => {
            const chosen = items.filter((i) => selectedIds.includes(i.id));
            if (chosen.length >= 2) onCompareSelected(chosen);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 hover:bg-primary/20 px-3 py-1.5 text-[11px] font-mono font-bold uppercase text-primary transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
        >
          <GitCompare className="h-3.5 w-3.5" />
          Comparar seleccionados ({selectedIds.length})
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-slate-900 p-12 text-center space-y-2">
          <FileText className="h-7 w-7 text-slate-600 mx-auto" />
          <p className="text-xs font-mono text-slate-400">
            No hay jugadores en tu cartera para este filtro.
          </p>
          <p className="text-[11px] text-slate-500">
            Pulsa la estrella junto a cualquier jugador en el Explorador o en Sugerencias para guardarlo con prioridad y notas.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map((item) => {
            const isEditing = editingId === item.id;
            const isSelected = selectedIds.includes(item.id);

            return (
              <div
                key={item.id}
                className={`rounded-xl border p-4 space-y-3 transition-colors ${
                  isSelected
                    ? "bg-slate-900 border-primary/60"
                    : "bg-slate-900 border-white/10 hover:border-white/20"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(item.id)}
                      className="mt-1 h-3.5 w-3.5 rounded border-white/20 bg-slate-950 text-primary"
                    />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenPlayerProfile(item.player_name)}
                        className="text-sm font-bold text-white hover:text-primary truncate block cursor-pointer text-left"
                      >
                        {item.player_name}
                      </button>
                      <span className="text-[11px] font-mono text-slate-400 block truncate">
                        {item.team_name || "—"} · {item.season}
                      </span>
                      {item.competition && (
                        <span className="text-[10px] text-slate-500 block truncate">
                          {item.competition}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded border text-[9px] font-mono font-bold uppercase ${
                        PRIORITY_STYLES[item.priority] || PRIORITY_STYLES.watch
                      }`}
                    >
                      {PRIORITY_LABELS[item.priority] || "Seguimiento"}
                    </span>
                    <button
                      type="button"
                      disabled={savingId === item.id}
                      onClick={() => handleDelete(item.id)}
                      className="p-1.5 rounded-md bg-slate-950 border border-white/10 text-slate-500 hover:text-rose-400 hover:border-rose-500/30 transition-colors cursor-pointer"
                      title="Eliminar de cartera"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {isEditing ? (
                  <div className="space-y-2.5 pt-2 border-t border-white/5">
                    <div className="flex items-center gap-2">
                      <label className="text-[10px] font-mono uppercase text-slate-500">
                        Prioridad:
                      </label>
                      <select
                        value={draftPriority}
                        onChange={(e) => setDraftPriority(e.target.value as any)}
                        className="bg-slate-950 border border-white/10 rounded-md px-2 py-1 text-xs text-white focus:outline-none focus:border-primary/50"
                      >
                        <option value="high">Alta</option>
                        <option value="medium">Media</option>
                        <option value="watch">Seguimiento</option>
                      </select>
                    </div>
                    <textarea
                      rows={2}
                      value={draftNotes}
                      onChange={(e) => setDraftNotes(e.target.value)}
                      placeholder="Notas de scouting (perfil, pie, situación contractual...)"
                      className="w-full bg-slate-950 border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-primary/50"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-2.5 py-1 rounded-md border border-white/10 text-[10px] font-mono uppercase text-slate-400 hover:text-white cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={savingId === item.id}
                        onClick={() => handleSave(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-primary text-primary-foreground text-[10px] font-mono font-bold uppercase cursor-pointer disabled:opacity-50"
                      >
                        <Save className="h-3 w-3" />
                        Guardar
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="pt-2 border-t border-white/5 flex items-start justify-between gap-3">
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {item.notes || (
                        <span className="text-slate-500 italic">Sin notas añadidas.</span>
                      )}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(item.id);
                        setDraftPriority(item.priority);
                        setDraftNotes(item.notes || "");
                      }}
                      className="text-[10px] font-mono uppercase text-primary hover:underline shrink-0 cursor-pointer"
                    >
                      Editar
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
