"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { VideoClip, VideoItem } from "@/lib/clublab/types";

interface Player {
  id: string;
  first_name: string;
  last_name: string;
  shirt_number?: number | null;
  position?: string | null;
}
import { VideoPlayer } from "@/components/video/VideoPlayer";
import { getLocalVideoFromIDB, saveLocalVideoToIDB } from "@/lib/clublab/idbVideo";
import {
  Search,
  Film,
  Play,
  User,
  UploadCloud,
  ExternalLink,
  X,
  MessageSquare,
} from "lucide-react";

interface MatchClipWrapper extends VideoClip {
  matchId: string;
  matchTitle: string;
  matchDate?: string;
  videoType: "own" | "rival";
  videoItem: VideoItem;
}

interface ClipExplorerProps {
  allMatches: any[];
  squadPlayers: Player[];
  season?: string;
}

export function ClipExplorer({ allMatches, squadPlayers, season }: ClipExplorerProps) {
  const [loading, setLoading] = useState(true);
  const [clips, setClips] = useState<MatchClipWrapper[]>([]);
  
  // Filter states
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedMatchId, setSelectedMatchId] = useState<string>("all");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>("all");
  const [selectedDescriptor, setSelectedDescriptor] = useState<string>("all");

  // Active playing clip in preview modal/player
  const [playingClip, setPlayingClip] = useState<MatchClipWrapper | null>(null);
  const [linkFeedback, setLinkFeedback] = useState<string | null>(null);

  const blobUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    return () => {
      for (const url of blobUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      blobUrlsRef.current = [];
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadAllClips() {
      // Revoke any previously allocated blob URLs before reloading
      for (const url of blobUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      blobUrlsRef.current = [];
      setLoading(true);

      try {
        const query = season ? `?season=${encodeURIComponent(season)}` : "";
        const res = await fetch(`/api/scouting/clips${query}`);
        if (!res.ok) {
          if (!cancelled) {
            setClips([]);
            setLoading(false);
          }
          return;
        }

        const payload = await res.json();
        const rawClips = Array.isArray(payload?.clips) ? payload.clips : [];

        // Resolve local IndexedDB videos once per (matchId, videoType)
        const localUrlCache = new Map<string, string | null>();
        const hydratedClips: MatchClipWrapper[] = [];

        for (const c of rawClips) {
          const cacheKey = `${c.matchId}|${c.videoType}`;
          let localUrl = localUrlCache.get(cacheKey);
          if (localUrl === undefined) {
            localUrl = null;
            try {
              const localFile = await getLocalVideoFromIDB(c.matchId, c.videoType);
              if (localFile) {
                localUrl = URL.createObjectURL(localFile);
                blobUrlsRef.current.push(localUrl);
              }
            } catch {}
            localUrlCache.set(cacheKey, localUrl);
          }

          const activeUrl = localUrl || c.videoItem?.url || c.video_url || "";
          hydratedClips.push({
            ...c,
            videoItem: {
              ...(c.videoItem || { id: cacheKey, type: c.videoType, title: "", clips: [] }),
              url: activeUrl,
            },
          });
        }

        if (!cancelled) {
          setClips(hydratedClips);
        }
      } catch (err) {
        console.error("Error loading clips:", err);
        if (!cancelled) {
          setClips([]);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadAllClips();
    return () => {
      cancelled = true;
    };
  }, [season]);

  // Extract unique categories and descriptors for filters
  const categoriesList = Array.from(new Set(clips.map(c => c.category).filter(Boolean))) as string[];
  const descriptorsList = Array.from(new Set(clips.flatMap(c => c.descriptors || []).filter(Boolean))) as string[];

  // Filter clips logic
  const filteredClips = clips.filter(c => {
    if (selectedMatchId !== "all" && c.matchId !== selectedMatchId) return false;
    if (selectedCategory !== "all" && c.category !== selectedCategory) return false;
    if (selectedPlayerId !== "all" && !c.tagged_players?.includes(selectedPlayerId)) return false;
    if (selectedDescriptor !== "all" && !c.descriptors?.includes(selectedDescriptor)) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchTitleText = c.matchTitle.toLowerCase();
      const titleText = c.title.toLowerCase();
      const commentText = (c.comment || "").toLowerCase();
      if (!matchTitleText.includes(q) && !titleText.includes(q) && !commentText.includes(q)) {
        return false;
      }
    }

    return true;
  });

  const handleRelinkLocalVideo = async (e: React.ChangeEvent<HTMLInputElement>, clip: MatchClipWrapper) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      await saveLocalVideoToIDB(clip.matchId, clip.videoType, file);
      const newBlobUrl = URL.createObjectURL(file);
      blobUrlsRef.current.push(newBlobUrl);

      // Update state
      setClips(prev => prev.map(c => 
        c.matchId === clip.matchId && c.videoType === clip.videoType
          ? { ...c, videoItem: { ...c.videoItem, url: newBlobUrl } }
          : c
      ));

      if (playingClip?.id === clip.id) {
        setPlayingClip(prev => prev ? { ...prev, videoItem: { ...prev.videoItem, url: newBlobUrl } } : null);
      }

      setLinkFeedback(`Vídeo local ${file.name} vinculado correctamente.`);
      setTimeout(() => setLinkFeedback(null), 5000);
    } catch (err) {
      console.error("Error re-linking video:", err);
      setLinkFeedback("No se pudo vincular el vídeo local.");
      setTimeout(() => setLinkFeedback(null), 5000);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Filter Controls Bar */}
      <div className="bg-slate-900 border border-white/10 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 bg-slate-950 border border-white/10 rounded-lg flex items-center justify-center text-primary shrink-0">
              <Film className="h-4 w-4" />
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 block">
                Archivo táctico
              </span>
              <h2 className="text-base font-bold text-white tracking-tight">
                Historial de cortes tácticos
              </h2>
              <p className="text-xs text-slate-400">
                Filtra los clips editados de la temporada por partido, jugador, acción o descriptor.
              </p>
            </div>
          </div>

          <span className="bg-slate-950 border border-white/10 text-slate-300 font-mono text-[11px] tabular-nums px-3 py-1 rounded-lg self-start md:self-auto">
            {filteredClips.length} cortes
          </span>
        </div>

        {/* Filters Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2.5 pt-1">
          {/* Keyword Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
            <input
              type="text"
              placeholder="Buscar título o nota..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-950 border border-white/10 text-xs text-white placeholder-slate-500 rounded-lg pl-9 pr-3 py-2 focus:outline-none focus:border-primary/50"
            />
          </div>

          {/* Match Filter */}
          <select
            value={selectedMatchId}
            onChange={(e) => setSelectedMatchId(e.target.value)}
            className="bg-slate-950 border border-white/10 text-xs text-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-primary/50 cursor-pointer"
          >
            <option value="all">Todos los partidos ({allMatches.length})</option>
            {allMatches.map((m) => (
              <option key={m.id} value={m.id}>
                {m.home_team} vs {m.away_team}
              </option>
            ))}
          </select>

          {/* Action Category Filter */}
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="bg-slate-950 border border-white/10 text-xs text-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-primary/50 cursor-pointer"
          >
            <option value="all">Todas las acciones ({categoriesList.length})</option>
            {categoriesList.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          {/* Player Filter */}
          <select
            value={selectedPlayerId}
            onChange={(e) => setSelectedPlayerId(e.target.value)}
            className="bg-slate-950 border border-white/10 text-xs text-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-primary/50 cursor-pointer"
          >
            <option value="all">Todos los jugadores ({squadPlayers.length})</option>
            {squadPlayers.map((p) => (
              <option key={p.id} value={p.id}>
                #{p.shirt_number || "-"} {p.first_name} {p.last_name}
              </option>
            ))}
          </select>

          {/* Descriptor Filter */}
          <select
            value={selectedDescriptor}
            onChange={(e) => setSelectedDescriptor(e.target.value)}
            className="bg-slate-950 border border-white/10 text-xs text-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-primary/50 cursor-pointer"
          >
            <option value="all">Todos los descriptores ({descriptorsList.length})</option>
            {descriptorsList.map((desc) => (
              <option key={desc} value={desc}>
                {desc}
              </option>
            ))}
          </select>
        </div>
      </div>

      {linkFeedback && (
        <div className="rounded-lg border border-primary/30 bg-primary/10 px-4 py-2 text-xs font-mono text-primary">
          {linkFeedback}
        </div>
      )}

      {/* Loading Spin State */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-16 gap-3 bg-slate-900 border border-white/10 rounded-xl text-slate-400">
          <div className="h-6 w-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <span className="text-xs font-mono text-slate-500">Cargando historial de cortes...</span>
        </div>
      ) : filteredClips.length === 0 ? (
        /* Empty State */
        <div className="bg-slate-900 border border-white/10 rounded-xl p-12 text-center text-slate-400 space-y-2">
          <Film className="h-8 w-8 text-slate-600 mx-auto stroke-[1.5]" />
          <h3 className="text-xs font-mono font-bold text-slate-200 uppercase tracking-wider">
            Sin cortes para este filtro
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            Prueba a cambiar el partido, jugador o descriptor seleccionado para explorar otros cortes guardados.
          </p>
        </div>
      ) : (
        /* Clip Cards Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredClips.map((clip) => {
            const hasVideoUrl = Boolean(clip.videoItem?.url);
            const taggedPlayerObjs = squadPlayers.filter(p => clip.tagged_players?.includes(p.id));

            return (
              <div
                key={clip.id}
                className="bg-slate-900 border border-white/10 hover:border-white/20 rounded-xl p-4 space-y-3 transition-colors flex flex-col justify-between"
              >
                <div className="space-y-2.5">
                  {/* Top Bar: Match & Category */}
                  <div className="flex items-center justify-between gap-2 border-b border-white/5 pb-2">
                    <span className="bg-white/5 text-slate-200 border border-white/10 text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded">
                      {clip.category || "Jugada"}
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono tabular-nums">
                      {Math.floor(clip.start / 60)}:{(Math.floor(clip.start) % 60).toString().padStart(2, "0")}–{Math.floor(clip.end / 60)}:{(Math.floor(clip.end) % 60).toString().padStart(2, "0")}
                    </span>
                  </div>

                  {/* Clip Title & Match */}
                  <div>
                    <h4 className="text-xs font-semibold text-white truncate">{clip.title}</h4>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                      {clip.matchTitle}
                    </p>
                  </div>

                  {/* Descriptors Badges */}
                  {clip.descriptors && clip.descriptors.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {clip.descriptors.map((desc, idx) => (
                        <span
                          key={idx}
                          className="bg-slate-950 border border-white/10 text-slate-400 text-[10px] font-mono px-2 py-0.5 rounded"
                        >
                          {desc}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Tagged Players */}
                  {taggedPlayerObjs.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      <User className="h-3 w-3 text-slate-500 shrink-0" />
                      {taggedPlayerObjs.map(p => (
                        <span
                          key={p.id}
                          className="bg-slate-950 border border-white/10 text-primary/90 text-[10px] font-mono px-1.5 py-0.5 rounded"
                        >
                          #{p.shirt_number || "-"} {p.first_name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Bottom Actions: Play vs Re-link */}
                <div className="pt-2.5 border-t border-white/5 flex items-center justify-between gap-2">
                  {hasVideoUrl ? (
                    <button
                      onClick={() => setPlayingClip(clip)}
                      className="w-full bg-primary hover:opacity-90 text-primary-foreground font-mono font-bold text-[11px] uppercase tracking-wider py-2 rounded-lg flex items-center justify-center gap-1.5 transition-opacity cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>Reproducir corte</span>
                    </button>
                  ) : (
                    <label className="w-full bg-slate-950 border border-amber-500/35 text-amber-300 hover:bg-amber-500/10 font-mono font-bold text-[10px] uppercase tracking-wider py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer text-center">
                      <UploadCloud className="h-3.5 w-3.5" />
                      <span>Vincular vídeo local</span>
                      <input
                        type="file"
                        accept="video/*"
                        onChange={(e) => handleRelinkLocalVideo(e, clip)}
                        className="hidden"
                      />
                    </label>
                  )}

                  <Link
                    href={`/matches/${clip.matchId}/video`}
                    className="p-2 bg-slate-950 border border-white/10 hover:bg-white/5 text-slate-400 hover:text-white rounded-lg transition-colors shrink-0"
                    title="Abrir mesa de videoanálisis del partido"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Video Player for Clip Preview */}
      {playingClip && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-white/15 rounded-xl max-w-3xl w-full p-4 space-y-3 relative">
            <div className="flex items-center justify-between border-b border-white/10 pb-3 gap-3">
              <div className="min-w-0">
                <span className="text-[10px] font-mono text-primary uppercase tracking-wider block">
                  {playingClip.category || "Corte táctico"}
                </span>
                <h3 className="text-sm font-bold text-white truncate">{playingClip.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPlayingClip(null)}
                className="text-slate-400 hover:text-white p-1.5 rounded-lg bg-slate-950 border border-white/10 hover:border-white/20 cursor-pointer transition-colors"
                aria-label="Cerrar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="relative rounded-lg overflow-hidden min-h-[340px] bg-black border border-white/10">
              <VideoPlayer
                url={playingClip.videoItem.url}
                muted={false}
                annotations={playingClip.annotations}
              />
            </div>

            {playingClip.comment && (
              <div className="flex items-start gap-2 text-xs text-slate-300 bg-slate-950 border border-white/10 p-3 rounded-lg">
                <MessageSquare className="h-3.5 w-3.5 text-slate-500 shrink-0 mt-0.5" />
                <span>{playingClip.comment}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
