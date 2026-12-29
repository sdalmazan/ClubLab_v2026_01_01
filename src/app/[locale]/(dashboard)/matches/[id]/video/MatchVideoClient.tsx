"use client";

import React, { useState, useRef, useEffect, useMemo } from "react";
import { VideoPlayer, type VideoPlayerRef } from "@/components/video/VideoPlayer";
import { TacticalTrackingPanel } from "@/components/video/TacticalTrackingPanel";
import { saveLocalVideoToIDB, getLocalVideoFromIDB } from "@/lib/clublab/idbVideo";
import { compileAndDownloadMontageMP4, type MatchGoalMarker } from "@/lib/clublab/videoCompiler";
import type {
  SessionVideoData,
  VideoItem,
  VideoClip,
  VideoAnnotation,
  VideoMontage,
  VideoMontageItem,
} from "@/lib/clublab/types";
import {
  Play,
  Plus,
  Trash2,
  Save,
  Scissors,
  Film,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  Clock,
  Archive,
  ArrowRight,
  Layout,
  UploadCloud,
  PenTool,
  Square,
  Edit2,
  Video,
  ShieldCheck,
  Calendar,
  X,
  Tv,
  Download,
  Upload,
  Link2,
  Volume2,
  VolumeX,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";

const DEFAULT_ACTION_TYPES = [
  { name: "Ataque", color: "#3b82f6" },
  { name: "Defensa", color: "#ef4444" },
  { name: "Transición Ofensiva", color: "#10b981" },
  { name: "Transición Defensiva", color: "#f59e0b" },
  { name: "Balón Parado Ofensivo", color: "#8b5cf6" },
  { name: "Balón Parado Defensivo", color: "#ec4899" },
  { name: "Presión", color: "#06b6d4" },
  { name: "Salida de Balón", color: "#14b8a6" },
  { name: "Jugada relevante", color: "#6366f1" },
];

const DEFAULT_DESCRIPTORS = ["Bien", "Mal", "Gol a favor", "Gol en contra"];

interface Player {
  id: string;
  first_name: string;
  last_name: string;
  shirt_number?: number | null;
  number?: number | null;
  position?: string | null;
  season?: string | null;
}

interface MatchVideoClientProps {
  match: any;
  players: Player[];
  allMatches: any[];
  matchEvents?: any[];
  matchLineups?: any[];
}

function secondsToMMSS(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

function parseTimeToSeconds(timeStr: string): number {
  if (!timeStr) return 0;
  const trimmed = timeStr.trim();
  const parts = trimmed.split(":").map((p) => parseFloat(p) || 0);
  if (parts.length === 2) {
    return (parts[0] || 0) * 60 + (parts[1] || 0);
  }
  if (parts.length === 3) {
    return (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0);
  }
  return Math.max(0, Number(trimmed) || 0);
}

function getShortAcronym(name?: string): string {
  if (!name) return "EQP";
  const stopWords = new Set(["de", "del", "la", "las", "los", "el", "en", "a", "y"]);
  const clean = name.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑ\s]/g, " ").trim();
  const words = clean.split(/\s+/).filter((w) => w.length > 0 && !stopWords.has(w.toLowerCase()));
  if (words.length === 0) return name.substring(0, 3).toUpperCase();
  if (words.length === 1) return words[0].substring(0, 4).toUpperCase();
  return words.map((w) => w[0].toUpperCase()).join("").slice(0, 5);
}

function formatSpanishMatchDate(dateStr?: string): string {
  if (!dateStr) return "Fecha por confirmar";
  try {
    const clean = dateStr.split("T")[0];
    const parts = clean.split("-");
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return new Date(dateStr).toLocaleDateString("es-ES", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
}

function sanitizeVideoDataForServer(data: SessionVideoData): SessionVideoData {
  return {
    ...data,
    videos: (data.videos || []).map((v) => ({
      ...v,
      url: v.url && v.url.startsWith("blob:") ? "" : v.url || "",
      clips: (v.clips || []).map((c) => ({
        ...c,
        videoUrl: c.videoUrl && c.videoUrl.startsWith("blob:") ? "" : c.videoUrl,
      })),
    })),
    montages: (data.montages || []).map((m) => ({
      ...m,
      items: (m.items || []).map((item) => ({
        ...item,
        videoUrl: item.videoUrl && item.videoUrl.startsWith("blob:") ? "" : item.videoUrl,
      })),
    })),
  };
}

export function MatchVideoClient({
  match,
  players = [],
  allMatches: _allMatches = [],
  matchEvents = [],
  matchLineups = [],
}: MatchVideoClientProps) {
  const playerRef = useRef<VideoPlayerRef>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const jsonImportRef = useRef<HTMLInputElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);

  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);

  const [videoData, setVideoData] = useState<SessionVideoData>({
    general_notes: "",
    videos: [],
    montages: [],
    cut_bank: [],
  });

  const [activeType, setActiveType] = useState<"own" | "rival">("own");
  const [selectedRivalName] = useState<string>(match.away_team || "");

  const activeVideo = videoData.videos.find((v) => v.type === activeType);
  const activeVideoUrl = activeVideo?.url || "";

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [linkingVideo, setLinkingVideo] = useState(false);
  const [showExternalUrlInput, setShowExternalUrlInput] = useState(false);
  const [externalUrlDraft, setExternalUrlDraft] = useState("");
  const [showExperimentalCv, setShowExperimentalCv] = useState(false);

  const isOwnTeamMatch = activeType === "own";

  const matchSeason = useMemo(() => {
    if (match.season) return match.season;
    if (match.season_name) return match.season_name;
    if (match.match_date) {
      const clean = match.match_date.split("T")[0];
      const [yStr, mStr] = clean.split("-");
      const year = parseInt(yStr, 10);
      const month = parseInt(mStr, 10);
      if (!isNaN(year) && !isNaN(month)) {
        if (month >= 7) return `${year}/${year + 1}`;
        return `${year - 1}/${year}`;
      }
    }
    return "2026/2027";
  }, [match]);

  const formattedMatchDate = formatSpanishMatchDate(match.match_date);

  const matchGoals: MatchGoalMarker[] = useMemo(() => {
    const homeNorm = String(match.home_team || "").toLowerCase().trim();
    const goalTypes = new Set(["goal", "penalty_goal", "own_goal"]);
    return (matchEvents || [])
      .filter((e: any) => goalTypes.has(String(e.event_type || "")))
      .map((e: any) => {
        const min = Number(e.minute || 0) + Number(e.extra_time || 0);
        const eventTeamNorm = String(e.team_name || "").toLowerCase().trim();
        const isEventHome = eventTeamNorm === homeNorm;
        const isOwnGoal = e.event_type === "own_goal";
        const team: "home" | "away" = isOwnGoal
          ? isEventHome
            ? "away"
            : "home"
          : isEventHome
            ? "home"
            : "away";
        return { minute: min, team };
      })
      .sort((a: MatchGoalMarker, b: MatchGoalMarker) => a.minute - b.minute);
  }, [matchEvents, match.home_team]);

  const matchRoster: Player[] = useMemo(() => {
    if (!isOwnTeamMatch) return [];

    const seasonPlayers = players.filter((p) => {
      if (!p.season) return true;
      return p.season === matchSeason;
    });

    const rosterList = match.home_team_roster || match.away_team_roster || [];
    if (rosterList.length > 0) {
      return rosterList.map((rPlayer: any, idx: number) => {
        const foundSquad = seasonPlayers.find(
          (p) =>
            p.id === rPlayer.id ||
            `${p.first_name} ${p.last_name}`.toLowerCase() === (rPlayer.name || "").toLowerCase()
        );
        return {
          id: rPlayer.id || foundSquad?.id || `roster-${idx}`,
          first_name:
            foundSquad?.first_name || rPlayer.name?.split(" ")[0] || rPlayer.first_name || "Jugador",
          last_name:
            foundSquad?.last_name ||
            rPlayer.name?.split(" ").slice(1).join(" ") ||
            rPlayer.last_name ||
            `${idx + 1}`,
          shirt_number: rPlayer.number || rPlayer.shirt_number || foundSquad?.shirt_number || idx + 1,
          position: foundSquad?.position || rPlayer.position || "Campo",
        };
      });
    }

    return seasonPlayers;
  }, [isOwnTeamMatch, match, players, matchSeason]);

  // Paso 1: Partes (seconds + draft strings for smooth typing)
  const [t1Start, setT1Start] = useState<number>(0);
  const [t1End, setT1End] = useState<number>(2700);
  const [t2Start, setT2Start] = useState<number>(3600);
  const [t2End, setT2End] = useState<number>(6300);

  const [t1StartDraft, setT1StartDraft] = useState<string>("00:00");
  const [t1EndDraft, setT1EndDraft] = useState<string>("45:00");
  const [t2StartDraft, setT2StartDraft] = useState<string>("60:00");
  const [t2EndDraft, setT2EndDraft] = useState<string>("105:00");
  const [halvesError, setHalvesError] = useState<string | null>(null);

  useEffect(() => {
    setT1StartDraft(secondsToMMSS(t1Start));
  }, [t1Start]);
  useEffect(() => {
    setT1EndDraft(secondsToMMSS(t1End));
  }, [t1End]);
  useEffect(() => {
    setT2StartDraft(secondsToMMSS(t2Start));
  }, [t2Start]);
  useEffect(() => {
    setT2EndDraft(secondsToMMSS(t2End));
  }, [t2End]);

  // Cutting Modes: "manual" vs "auto_10s" (±5s)
  const [cutMode, setCutMode] = useState<"manual" | "auto_10s">("manual");
  const [isCutting, setIsCutting] = useState<boolean>(false);
  const [cutStart, setCutStart] = useState<number | null>(null);

  // Active clip form state (Right sidebar)
  const [activeEditingClip, setActiveEditingClip] = useState<VideoClip | null>(null);
  const [clipTitle, setClipTitle] = useState("");
  const [clipStart, setClipStart] = useState("");
  const [clipEnd, setClipEnd] = useState("");
  const [clipComment, setClipComment] = useState("");
  const [clipCategory, setClipCategory] = useState("Ataque");
  const [clipDescriptors, setClipDescriptors] = useState<string[]>([]);
  const [selectedPlayers, setSelectedPlayers] = useState<string[]>([]);
  const [draftAnnotations, setDraftAnnotations] = useState<VideoAnnotation[]>([]);

  // Video duration & time watchers
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [previewingClipEnd, setPreviewingClipEnd] = useState<number | null>(null);

  // Whiteboard Active state
  const [isBoardActive, setIsBoardActive] = useState<boolean>(false);
  const [activeTool, setActiveTool] = useState<any>("pointer");
  const [drawColor, setDrawColor] = useState<string>("#ef4444");

  // Step 3 Montage Playlist States & Library Multi-filtering
  const [activeMontageId, setActiveMontageId] = useState<string | null>(null);
  const [activeStep3PreviewIndex, setActiveStep3PreviewIndex] = useState<number>(0);

  const [step3FilterCategory, setStep3FilterCategory] = useState<string>("Todos");
  const [step3FilterDescriptor, setStep3FilterDescriptor] = useState<string>("Todos");
  const [step3SortMode, setStep3SortMode] = useState<"chrono" | "category">("chrono");

  // Cover creation form state
  const [coverTitle, setCoverTitle] = useState(`${match.home_team} vs ${match.away_team}`);
  const [coverSubtitle, setCoverSubtitle] = useState("Análisis Táctico de Partido");
  const [coverBgColor, setCoverBgColor] = useState("#0f172a");
  const [coverBgImage, setCoverBgImage] = useState("");
  const [coverTextColor, setCoverTextColor] = useState("#ffffff");
  const [coverDuration, setCoverDuration] = useState(4);
  const [coverInsertionPos, setCoverInsertionPos] = useState<"start" | "end">("start");
  const [showCoverForm, setShowCoverForm] = useState(false);

  // Pre-Export Preview Modal & Export Progress
  const [showPreExportModal, setShowPreExportModal] = useState(false);
  const [exportIncludeSound, setExportIncludeSound] = useState(true);
  const [exportResolution, setExportResolution] = useState<"1080p" | "720p">("1080p");
  const [exportingMp4, setExportingMp4] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportMessage, setExportMessage] = useState("");

  const isInitialLoadedRef = useRef(false);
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
    isInitialLoadedRef.current = false;
    setLoading(true);
    setError(null);

    fetch(`/api/scouting/matches/${match.id}/video`)
      .then((res) => (res.ok ? res.json() : null))
      .then(async (loadedData: SessionVideoData | null) => {
        const base: SessionVideoData = loadedData || {
          general_notes: "",
          videos: [],
          montages: [],
          cut_bank: [],
        };

        const hydratedVideos: VideoItem[] = Array.isArray(base.videos)
          ? await Promise.all(
              base.videos.map(async (vid) => {
                try {
                  const storedLocalBlob = await getLocalVideoFromIDB(match.id, vid.type);
                  if (storedLocalBlob) {
                    const objUrl = URL.createObjectURL(storedLocalBlob);
                    blobUrlsRef.current.push(objUrl);
                    return { ...vid, url: objUrl };
                  }
                } catch {}
                return vid;
              })
            )
          : [];

        // Even if server didn't have a VideoItem entry yet, check IndexedDB for this activeType
        if (!hydratedVideos.some((v) => v.type === activeType)) {
          try {
            const orphanBlob = await getLocalVideoFromIDB(match.id, activeType);
            if (orphanBlob) {
              const objUrl = URL.createObjectURL(orphanBlob);
              blobUrlsRef.current.push(objUrl);
              hydratedVideos.push({
                id: `vid-${activeType}-${Date.now()}`,
                type: activeType,
                url: objUrl,
                title: (orphanBlob as File).name || `video-${activeType}.mp4`,
                clips: [],
              });
            }
          } catch {}
        }

        const nextState: SessionVideoData = { ...base, videos: hydratedVideos };
        setVideoData(nextState);

        if (nextState.montages && nextState.montages.length > 0) {
          setActiveMontageId(nextState.montages[0].id);
        }

        setLoading(false);

        if (!isInitialLoadedRef.current) {
          isInitialLoadedRef.current = true;
          const activeVid = hydratedVideos.find((v) => v.type === activeType);
          if (activeVid) {
            if (activeVid.halves && activeVid.halves.length >= 2) {
              setT1Start(Number(activeVid.halves[0][0]) || 0);
              setT1End(Number(activeVid.halves[0][1]) || 2700);
              setT2Start(Number(activeVid.halves[1][0]) || 3600);
              setT2End(Number(activeVid.halves[1][1]) || 6300);
            }
            const hasClips = Boolean(activeVid.clips && activeVid.clips.length > 0);
            setWizardStep(hasClips ? 2 : 1);
          } else {
            setWizardStep(1);
          }
        }
      })
      .catch(() => {
        setError("Error al cargar el análisis de vídeo.");
        setLoading(false);
      });
  }, [match.id, activeType]);

  // Auto-pause watcher when previewing a clip in Step 2 or Step 3
  useEffect(() => {
    if (previewingClipEnd !== null && currentTime >= previewingClipEnd) {
      playerRef.current?.pause();
      setPreviewingClipEnd(null);
    }
  }, [currentTime, previewingClipEnd]);

  // Core persistence (ALWAYS accepts overrideData to avoid stale closure data loss!)
  const handleSave = async (overrideData?: SessionVideoData) => {
    setSaving(true);
    setError(null);
    setSaveSuccess(false);

    try {
      const payload = sanitizeVideoDataForServer(overrideData ?? videoData);
      const response = await fetch(`/api/scouting/matches/${match.id}/video`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body?.error || "Error al guardar en el servidor");
      }
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 4000);
    } catch (err: any) {
      setError(err?.message || "Error al guardar el análisis.");
    } finally {
      setSaving(false);
    }
  };

  // Local video file picker -> saves in IndexedDB & persists filename to Supabase
  const handleLocalVideoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setLinkingVideo(true);
    setError(null);
    try {
      await saveLocalVideoToIDB(match.id, activeType, file);
      const objUrl = URL.createObjectURL(file);
      blobUrlsRef.current.push(objUrl);

      const exists = videoData.videos.some((v) => v.type === activeType);
      const updatedVideos: VideoItem[] = exists
        ? videoData.videos.map((v) =>
            v.type === activeType ? { ...v, url: objUrl, title: file.name } : v
          )
        : [
            ...videoData.videos,
            {
              id: `vid-${activeType}-${Date.now()}`,
              type: activeType,
              url: objUrl,
              title: file.name,
              clips: [],
              halves: [
                [t1Start, t1End],
                [t2Start, t2End],
              ],
            },
          ];

      const nextData: SessionVideoData = { ...videoData, videos: updatedVideos };
      setVideoData(nextData);
      await handleSave(nextData);
    } catch (err: any) {
      setError(err?.message || "No se pudo vincular el archivo de vídeo local.");
    } finally {
      setLinkingVideo(false);
    }
  };

  const handleLinkExternalUrl = async () => {
    const trimmed = externalUrlDraft.trim();
    if (!trimmed) return;
    if (!/^https?:\/\//i.test(trimmed)) {
      setError("Introduce una URL válida que empiece por https:// o http://");
      return;
    }

    const exists = videoData.videos.some((v) => v.type === activeType);
    const updatedVideos: VideoItem[] = exists
      ? videoData.videos.map((v) =>
          v.type === activeType ? { ...v, url: trimmed, title: v.title || "Vídeo externo" } : v
        )
      : [
          ...videoData.videos,
          {
            id: `vid-${activeType}-${Date.now()}`,
            type: activeType,
            url: trimmed,
            title: "Vídeo externo",
            clips: [],
            halves: [
              [t1Start, t1End],
              [t2Start, t2End],
            ],
          },
        ];

    const nextData: SessionVideoData = { ...videoData, videos: updatedVideos };
    setVideoData(nextData);
    setShowExternalUrlInput(false);
    setExternalUrlDraft("");
    await handleSave(nextData);
  };

  // Export / Import JSON Analysis Code (replicable across PCs without uploading MP4)
  const handleExportAnalysisJson = () => {
    const pkg = {
      version: "1.0",
      matchId: String(match.id),
      homeTeam: match.home_team,
      awayTeam: match.away_team,
      activeType,
      exportedAt: new Date().toISOString(),
      videoTitle: activeVideo?.title || "",
      halves: activeVideo?.halves || [
        [t1Start, t1End],
        [t2Start, t2End],
      ],
      clips: (activeVideo?.clips || []).map((c) => ({
        ...c,
        videoUrl: c.videoUrl && c.videoUrl.startsWith("blob:") ? "" : c.videoUrl,
      })),
      montages: (videoData.montages || []).map((m) => ({
        ...m,
        items: m.items.map((item) => ({
          ...item,
          videoUrl: item.videoUrl && item.videoUrl.startsWith("blob:") ? "" : item.videoUrl,
        })),
      })),
    };

    const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const safeHome = String(match.home_team || "local").replace(/[^a-zA-Z0-9_-]/g, "_");
    const safeAway = String(match.away_team || "visitante").replace(/[^a-zA-Z0-9_-]/g, "_");
    a.download = `clublab-analisis-${safeHome}-vs-${safeAway}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const handleImportAnalysisJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    try {
      const text = await file.text();
      const pkg = JSON.parse(text);
      if (!pkg || (!Array.isArray(pkg.clips) && !Array.isArray(pkg.halves))) {
        throw new Error("El archivo JSON no tiene el formato de análisis de ClubLab.");
      }

      const incomingHalves: [number, number][] | undefined =
        Array.isArray(pkg.halves) && pkg.halves.length >= 2 ? pkg.halves : undefined;

      const exists = videoData.videos.some((v) => v.type === activeType);
      const updatedVideos: VideoItem[] = exists
        ? videoData.videos.map((v) =>
            v.type === activeType
              ? {
                  ...v,
                  title: v.title || pkg.videoTitle || "",
                  halves: incomingHalves || v.halves,
                  clips: Array.isArray(pkg.clips) ? pkg.clips : v.clips,
                  isFinalized: Boolean(incomingHalves),
                }
              : v
          )
        : [
            ...videoData.videos,
            {
              id: `vid-${activeType}-${Date.now()}`,
              type: activeType,
              url: "",
              title: pkg.videoTitle || "",
              halves: incomingHalves || [
                [t1Start, t1End],
                [t2Start, t2End],
              ],
              clips: Array.isArray(pkg.clips) ? pkg.clips : [],
              isFinalized: Boolean(incomingHalves),
            },
          ];

      if (incomingHalves) {
        setT1Start(Number(incomingHalves[0][0]) || 0);
        setT1End(Number(incomingHalves[0][1]) || 0);
        setT2Start(Number(incomingHalves[1][0]) || 0);
        setT2End(Number(incomingHalves[1][1]) || 0);
      }

      const nextData: SessionVideoData = {
        ...videoData,
        videos: updatedVideos,
        montages: Array.isArray(pkg.montages) ? pkg.montages : videoData.montages,
      };
      setVideoData(nextData);
      if (Array.isArray(pkg.montages) && pkg.montages.length > 0) {
        setActiveMontageId(pkg.montages[0].id);
      }
      await handleSave(nextData);
    } catch (err: any) {
      setError(err?.message || "No se pudo importar el archivo JSON de análisis.");
    }
  };

  // Clean Match Calculations
  const dur1 = Math.max(1, t1End - t1Start);
  const dur2 = Math.max(0, t2End - t2Start);
  const totalMatchSec = Math.max(1, dur1 + dur2);

  const getEffectiveMatchTime = (realSec: number) => {
    if (realSec < t1Start) return 0;
    if (realSec <= t1End) return realSec - t1Start;
    if (dur2 <= 0) return dur1;
    if (realSec < t2Start) return dur1;
    if (realSec <= t2End) return dur1 + (realSec - t2Start);
    return dur1 + dur2;
  };

  const getRealTimeFromEffective = (effSec: number) => {
    if (effSec <= dur1 || dur2 <= 0) {
      return t1Start + Math.min(effSec, dur1);
    }
    return t2Start + Math.min(effSec - dur1, dur2);
  };

  const currentEffectiveSec = getEffectiveMatchTime(currentTime);

  const liveDisplayScore = useMemo(() => {
    if (matchGoals.length > 0) {
      const effMin = currentEffectiveSec / 60;
      let home = 0;
      let away = 0;
      for (const g of matchGoals) {
        if (g.minute <= effMin) {
          if (g.team === "home") home++;
          else away++;
        }
      }
      return { home, away };
    }
    return {
      home: Number(match.home_score) >= 0 ? Number(match.home_score) : 0,
      away: Number(match.away_score) >= 0 ? Number(match.away_score) : 0,
    };
  }, [matchGoals, currentEffectiveSec, match.home_score, match.away_score]);

  const validateHalves = (): string | null => {
    if (t1End <= t1Start) {
      return "El final de la 1ª parte debe ser posterior al inicio de la 1ª parte.";
    }
    if (t2End > 0 || t2Start > 0) {
      if (t2Start < t1End) {
        return "El inicio de la 2ª parte debe ser igual o posterior al final de la 1ª parte.";
      }
      if (t2End <= t2Start) {
        return "El final de la 2ª parte debe ser posterior al inicio de la 2ª parte.";
      }
    }
    return null;
  };

  const handleConfirmHalves = async () => {
    const validationMsg = validateHalves();
    if (validationMsg) {
      setHalvesError(validationMsg);
      return;
    }
    setHalvesError(null);

    const halves: [number, number][] = [
      [t1Start, t1End],
      [t2Start, t2End],
    ];

    const exists = videoData.videos.some((v) => v.type === activeType);
    const updatedVideos: VideoItem[] = exists
      ? videoData.videos.map((v) =>
          v.type === activeType ? { ...v, halves, isFinalized: true } : v
        )
      : [
          ...videoData.videos,
          {
            id: `vid-${activeType}-${Date.now()}`,
            type: activeType,
            url: "",
            title: "",
            clips: [],
            halves,
            isFinalized: true,
          },
        ];

    const nextData: SessionVideoData = { ...videoData, videos: updatedVideos };
    setVideoData(nextData);
    setWizardStep(2);

    setTimeout(() => {
      if (playerRef.current && activeVideoUrl && t1Start > 0) {
        playerRef.current.seekTo(t1Start, false);
      }
    }, 150);

    await handleSave(nextData);
  };

  const handleTimelineClickStep2 = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!timelineRef.current) return;
    const rect = timelineRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const pct = Math.max(0, Math.min(1, clickX / rect.width));
    const targetEffSec = pct * totalMatchSec;
    const targetRealSec = getRealTimeFromEffective(targetEffSec);
    if (playerRef.current) {
      playerRef.current.seekTo(targetRealSec, true);
      setCurrentTime(targetRealSec);
    }
  };

  // Clear clip form helper
  const resetClipForm = () => {
    setActiveEditingClip(null);
    setClipTitle("");
    setClipStart("");
    setClipEnd("");
    setClipCategory("Ataque");
    setClipComment("");
    setClipDescriptors([]);
    setSelectedPlayers([]);
    setDraftAnnotations([]);
  };

  // Load any clip into the editor form (fixes clicking Edit or timeline clip markers!)
  const handleEditClip = (clip: VideoClip, seekToStart = true) => {
    const effStart = getEffectiveMatchTime(clip.start);
    const effEnd = getEffectiveMatchTime(clip.end);
    setActiveEditingClip(clip);
    setClipTitle(clip.title || "");
    setClipStart(secondsToMMSS(effStart));
    setClipEnd(secondsToMMSS(effEnd));
    setClipCategory(clip.category || "Ataque");
    setClipComment(clip.comment || "");
    setClipDescriptors(clip.descriptors || []);
    setSelectedPlayers(clip.tagged_players || []);
    setDraftAnnotations(clip.annotations || []);

    if (seekToStart && playerRef.current) {
      playerRef.current.seekTo(clip.start, false);
      setCurrentTime(clip.start);
    }
  };

  // Whiteboard annotations sync
  const handleAnnotationsChange = (nextAnnotations: VideoAnnotation[]) => {
    setDraftAnnotations(nextAnnotations);
    if (activeEditingClip) {
      setActiveEditingClip({ ...activeEditingClip, annotations: nextAnnotations });
    }
  };

  // Cutting logic
  const handleStartCut = () => {
    if (cutMode === "auto_10s") {
      const start = Math.max(0, currentTime - 5);
      const end = Math.min(videoDuration || currentTime + 10, currentTime + 5);
      const effStart = getEffectiveMatchTime(start);
      const effEnd = getEffectiveMatchTime(end);

      const newClip: VideoClip = {
        id: `clip-${Date.now()}`,
        title: `Corte ${secondsToMMSS(effStart)} - ${secondsToMMSS(effEnd)}`,
        start,
        end,
        comment: "",
        category: "Ataque",
        descriptors: [],
        tagged_players: [],
        stats: [],
        annotations: draftAnnotations,
        notesOverlay: { text: "", showInVideo: false, position: "bottom" },
        playbackSpeed: 1.0,
        scoreboardOverlay: { show: true },
      };

      handleEditClip(newClip, false);
    } else {
      setIsCutting(true);
      setCutStart(currentTime);
    }
  };

  const handleStopCut = () => {
    if (cutStart === null) return;
    setIsCutting(false);
    const start = Math.min(cutStart, currentTime);
    const end = Math.max(cutStart, currentTime);
    setCutStart(null);

    const effStart = getEffectiveMatchTime(start);
    const effEnd = getEffectiveMatchTime(end);

    const newClip: VideoClip = {
      id: `clip-${Date.now()}`,
      title: `Recorte ${secondsToMMSS(effStart)} - ${secondsToMMSS(effEnd)}`,
      start: Math.max(0, start),
      end: Math.max(start + 1, end),
      comment: "",
      category: "Ataque",
      descriptors: [],
      tagged_players: [],
      stats: [],
      annotations: draftAnnotations,
      notesOverlay: { text: "", showInVideo: false, position: "bottom" },
      playbackSpeed: 1.0,
      scoreboardOverlay: { show: true },
    };

    handleEditClip(newClip, false);
  };

  const handlePlayClipInStep2 = (clip: VideoClip) => {
    if (playerRef.current) {
      playerRef.current.seekTo(clip.start, true);
      setCurrentTime(clip.start);
      setPreviewingClipEnd(clip.end);
    }
  };

  // Save clip (works both when editing existing clip AND when creating directly from form!)
  const handleSaveActiveClip = async () => {
    const fallbackEffStart = Math.max(0, currentEffectiveSec - 5);
    const fallbackEffEnd = Math.min(totalMatchSec, currentEffectiveSec + 5);
    const effStartSec = clipStart.trim() ? parseTimeToSeconds(clipStart) : fallbackEffStart;
    const effEndSec = clipEnd.trim() ? parseTimeToSeconds(clipEnd) : fallbackEffEnd;

    if (effEndSec <= effStartSec) {
      setError("El minuto de fin del corte debe ser posterior al de inicio.");
      return;
    }

    const realStartSec = getRealTimeFromEffective(effStartSec);
    const realEndSec = getRealTimeFromEffective(effEndSec);
    const clipId = activeEditingClip?.id || `clip-${Date.now()}`;

    const updatedClip: VideoClip = {
      ...(activeEditingClip || {
        id: clipId,
        stats: [],
        playbackSpeed: 1.0,
        scoreboardOverlay: { show: true },
      }),
      id: clipId,
      title: clipTitle.trim() || `Corte ${secondsToMMSS(effStartSec)} - ${secondsToMMSS(effEndSec)}`,
      start: realStartSec,
      end: realEndSec,
      category: clipCategory,
      descriptors: clipDescriptors,
      tagged_players: selectedPlayers,
      comment: clipComment,
      annotations: activeEditingClip?.annotations ?? draftAnnotations,
      notesOverlay: {
        text: clipComment,
        showInVideo: Boolean(clipComment.trim()),
        position: "bottom",
      },
      playbackSpeed: activeEditingClip?.playbackSpeed ?? 1.0,
      scoreboardOverlay: activeEditingClip?.scoreboardOverlay ?? { show: true },
    };

    const exists = videoData.videos.some((v) => v.type === activeType);
    const updatedVideos: VideoItem[] = exists
      ? videoData.videos.map((v) =>
          v.type === activeType
            ? {
                ...v,
                clips: v.clips.some((c) => c.id === updatedClip.id)
                  ? v.clips
                      .map((c) => (c.id === updatedClip.id ? updatedClip : c))
                      .sort((a, b) => a.start - b.start)
                  : [...v.clips, updatedClip].sort((a, b) => a.start - b.start),
              }
            : v
        )
      : [
          ...videoData.videos,
          {
            id: `vid-${activeType}-${Date.now()}`,
            type: activeType,
            url: "",
            title: "",
            halves: [
              [t1Start, t1End],
              [t2Start, t2End],
            ],
            clips: [updatedClip],
          },
        ];

    const nextData: SessionVideoData = { ...videoData, videos: updatedVideos };
    setVideoData(nextData);
    resetClipForm();
    await handleSave(nextData);
  };

  const handleDeleteClip = async (clipId: string) => {
    const nextData: SessionVideoData = {
      ...videoData,
      videos: videoData.videos.map((v) =>
        v.type === activeType ? { ...v, clips: v.clips.filter((c) => c.id !== clipId) } : v
      ),
    };
    if (activeEditingClip?.id === clipId) {
      resetClipForm();
    }
    setVideoData(nextData);
    await handleSave(nextData);
  };

  // Atomic montage creation helper (avoids stale closure on first clip/cover!)
  const upsertMontageWithItem = async (item: VideoMontageItem, position: "start" | "end") => {
    let montages = [...(videoData.montages || [])];
    let targetMontageId = activeMontageId;

    if (!targetMontageId || !montages.some((m) => m.id === targetMontageId)) {
      const defaultM: VideoMontage = {
        id: `montage-${Date.now()}`,
        title: `Montaje ${match.home_team} vs ${match.away_team}`,
        items: [],
        createdAt: new Date().toISOString(),
      };
      montages = [...montages, defaultM];
      targetMontageId = defaultM.id;
      setActiveMontageId(defaultM.id);
    }

    const updatedMontages = montages.map((m) => {
      if (m.id !== targetMontageId) return m;
      const items = position === "start" ? [item, ...m.items] : [...m.items, item];
      return { ...m, items };
    });

    const nextData: SessionVideoData = { ...videoData, montages: updatedMontages };
    setVideoData(nextData);
    await handleSave(nextData);
  };

  const handleAddSingleClipToMontage = async (clip: VideoClip) => {
    const newItem: VideoMontageItem = {
      id: `m-item-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      type: "clip",
      clipId: clip.id,
      title: clip.title,
      videoUrl: activeVideoUrl && !activeVideoUrl.startsWith("blob:") ? activeVideoUrl : "",
      start: clip.start,
      end: clip.end,
      playbackSpeed: 1.0,
      showScoreboard: true,
      notesOverlay: clip.notesOverlay,
    };
    await upsertMontageWithItem(newItem, "end");
  };

  const handleAddCoverToMontage = async (e: React.FormEvent) => {
    e.preventDefault();
    const newCoverItem: VideoMontageItem = {
      id: `cover-${Date.now()}`,
      type: "cover",
      title: coverTitle || `${match.home_team} vs ${match.away_team}`,
      subtitle: coverSubtitle || "Análisis Táctico",
      duration: coverDuration,
      bgColor: coverBgColor || "#0f172a",
      bgImage: coverBgImage,
      textColor: coverTextColor || "#ffffff",
      showBadge: true,
    };
    setShowCoverForm(false);
    await upsertMontageWithItem(newCoverItem, coverInsertionPos);
  };

  const handleUpdateCoverDuration = async (itemId: string, newDuration: number) => {
    const nextData: SessionVideoData = {
      ...videoData,
      montages: (videoData.montages || []).map((m) =>
        m.id === activeMontageId
          ? {
              ...m,
              items: m.items.map((item) =>
                item.id === itemId ? { ...item, duration: newDuration } : item
              ),
            }
          : m
      ),
    };
    setVideoData(nextData);
    await handleSave(nextData);
  };

  const handleMoveMontageItem = async (index: number, direction: -1 | 1) => {
    const montage = (videoData.montages || []).find((m) => m.id === activeMontageId);
    if (!montage) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= montage.items.length) return;

    const reordered = [...montage.items];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);

    const nextData: SessionVideoData = {
      ...videoData,
      montages: (videoData.montages || []).map((m) =>
        m.id === activeMontageId ? { ...m, items: reordered } : m
      ),
    };
    setVideoData(nextData);
    setActiveStep3PreviewIndex(targetIdx);
    await handleSave(nextData);
  };

  const handleDeleteMontageItem = async (itemId: string) => {
    const nextData: SessionVideoData = {
      ...videoData,
      montages: (videoData.montages || []).map((m) =>
        m.id === activeMontageId
          ? { ...m, items: m.items.filter((i) => i.id !== itemId) }
          : m
      ),
    };
    setVideoData(nextData);
    setActiveStep3PreviewIndex((prev) => Math.max(0, prev - 1));
    await handleSave(nextData);
  };

  const handleSelectStep3PreviewItem = (item: VideoMontageItem, idx: number) => {
    setShowCoverForm(false);
    setActiveStep3PreviewIndex(idx);
    if (item.type === "clip" && typeof item.start === "number") {
      setTimeout(() => {
        if (playerRef.current) {
          playerRef.current.seekTo(item.start!, true);
          setCurrentTime(item.start!);
          setPreviewingClipEnd(typeof item.end === "number" ? item.end : null);
        }
      }, 80);
    } else {
      setPreviewingClipEnd(null);
    }
  };

  const handleCoverBgUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setCoverBgImage(ev.target?.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmExportFinalVideo = async () => {
    setShowPreExportModal(false);
    setExportingMp4(true);
    setExportProgress(2);
    setExportMessage("Inicializando motor de vídeo Canvas HD...");

    try {
      const montage = videoData.montages?.find((m) => m.id === activeMontageId);
      if (!montage || montage.items.length === 0) {
        throw new Error("El montaje no contiene elementos para exportar.");
      }

      // Hydrate clip videoUrl with currently linked local video so compilation always finds frames
      const clipsWithLiveUrl: VideoClip[] = (activeVideo?.clips || []).map((c) => ({
        ...c,
        videoUrl: activeVideoUrl || c.videoUrl || "",
      }));

      await compileAndDownloadMontageMP4(
        montage,
        clipsWithLiveUrl,
        {
          includeSound: exportIncludeSound,
          resolution: exportResolution,
          clubLogoUrl: match.home_team_logo || undefined,
          homeTeamName: match.home_team,
          awayTeamName: match.away_team,
          homeScore: Number(match.home_score) >= 0 ? Number(match.home_score) : 0,
          awayScore: Number(match.away_score) >= 0 ? Number(match.away_score) : 0,
          halves: [
            [t1Start, t1End],
            [t2Start, t2End],
          ],
          matchGoals,
          matchDate: formattedMatchDate,
          isRivalAnalysis: activeType === "rival",
          rivalTeamName: selectedRivalName || match.away_team || "Rival",
          seasonName: matchSeason,
        },
        (pct, msg) => {
          setExportProgress(pct);
          setExportMessage(msg);
        }
      );
    } catch (err: any) {
      setError(`Error al generar el vídeo: ${err?.message || "desconocido"}`);
    } finally {
      setExportingMp4(false);
    }
  };

  // Live Action & Descriptor Counters
  const actionCounts: Record<string, number> = {};
  const descriptorCounts: Record<string, number> = {};
  activeVideo?.clips.forEach((c) => {
    const cat = c.category || "Jugada relevante";
    actionCounts[cat] = (actionCounts[cat] || 0) + 1;
    c.descriptors?.forEach((d) => {
      descriptorCounts[d] = (descriptorCounts[d] || 0) + 1;
    });
  });

  const activeMontage = videoData.montages?.find((m) => m.id === activeMontageId);
  const montageItems = activeMontage?.items || [];
  const activePreviewItem = montageItems[activeStep3PreviewIndex] || montageItems[0];

  const activeStep3ClipAnnotations: VideoAnnotation[] = useMemo(() => {
    if (!activePreviewItem || activePreviewItem.type !== "clip") return [];
    const found = activeVideo?.clips.find((c) => c.id === activePreviewItem.clipId);
    return found?.annotations || [];
  }, [activePreviewItem, activeVideo?.clips]);

  const filteredStep3Clips = useMemo(() => {
    let list = activeVideo?.clips || [];
    if (step3FilterCategory !== "Todos") {
      list = list.filter((c) => c.category === step3FilterCategory);
    }
    if (step3FilterDescriptor !== "Todos") {
      list = list.filter((c) => c.descriptors?.includes(step3FilterDescriptor));
    }
    if (step3SortMode === "chrono") {
      return [...list].sort((a, b) => a.start - b.start);
    }
    return [...list].sort((a, b) => (a.category || "").localeCompare(b.category || ""));
  }, [activeVideo, step3FilterCategory, step3FilterDescriptor, step3SortMode]);

  const renderMissingVideoBanner = () => {
    if (activeVideoUrl) return null;
    return (
      <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs">
          <UploadCloud className="h-4 w-4 text-amber-400 shrink-0" />
          <div>
            <p className="font-bold text-amber-200">
              {activeVideo?.title
                ? `Vídeo local no vinculado en este dispositivo (archivo guardado: ${activeVideo.title})`
                : "Sin vídeo vinculado todavía"}
            </p>
            <p className="text-[11px] text-amber-200/75">
              El vídeo se guarda localmente en tu navegador (sin coste de servidor). Selecciónalo para reproducir, cortar y exportar.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={linkingVideo}
          className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] uppercase px-3 py-1.5 rounded-lg cursor-pointer shrink-0 disabled:opacity-50"
        >
          {linkingVideo ? "Vinculando..." : "Seleccionar .MP4 local"}
        </button>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] gap-3 text-slate-400">
        <div className="h-8 w-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
        <span className="text-xs font-bold uppercase tracking-wider">Cargando mesa de videoanálisis...</span>
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-fade-in pb-12 text-slate-100">
      {/* Hidden global file inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        onChange={handleLocalVideoSelect}
        className="hidden"
      />
      <input
        ref={jsonImportRef}
        type="file"
        accept="application/json,.json"
        onChange={handleImportAnalysisJson}
        className="hidden"
      />

      {/* ── TOP BANNER ── */}
      <div className="bg-slate-900/90 border border-white/10 rounded-xl px-4 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-lg bg-primary/15 border border-primary/30 flex items-center justify-center text-primary text-sm font-black shadow-inner">
            <Film className="h-4 w-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-sm font-black text-white leading-none">
                {match.home_team} vs {match.away_team}
              </h1>
              <span className="bg-primary/15 text-primary border border-primary/30 text-[9px] font-black uppercase px-2 py-0.5 rounded-full">
                {matchSeason} • {activeType === "own" ? "Equipo Propio" : `Rival: ${selectedRivalName}`}
              </span>
            </div>
            <p className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-1.5 font-mono">
              <Calendar className="h-3 w-3 text-primary" />
              <span>{formattedMatchDate}</span>
              <span>• {match.competition || "Oficial"}</span>
              {activeVideo?.title && (
                <span className="text-emerald-400 truncate max-w-[220px]">• {activeVideo.title}</span>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Analysis JSON Export / Import */}
          <button
            type="button"
            onClick={handleExportAnalysisJson}
            title="Descargar código JSON de análisis para replicarlo en otro PC"
            className="bg-slate-950 hover:bg-slate-800 border border-white/10 text-slate-300 font-bold text-[10px] uppercase px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Exportar JSON</span>
          </button>
          <button
            type="button"
            onClick={() => jsonImportRef.current?.click()}
            title="Cargar un archivo JSON de análisis guardado previamente"
            className="bg-slate-950 hover:bg-slate-800 border border-white/10 text-slate-300 font-bold text-[10px] uppercase px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Importar JSON</span>
          </button>

          <div className="bg-slate-950 border border-white/10 p-1 rounded-lg flex items-center gap-1">
            <button
              onClick={() => setActiveType("own")}
              className={`px-3 py-1 rounded text-[10px] font-black uppercase transition-all cursor-pointer ${
                activeType === "own" ? "bg-indigo-600 text-white shadow" : "text-slate-400 hover:text-white"
              }`}
            >
              Equipo Propio
            </button>
            <button
              onClick={() => setActiveType("rival")}
              className={`px-3 py-1 rounded text-[10px] font-black uppercase transition-all cursor-pointer ${
                activeType === "rival" ? "bg-indigo-600 text-white shadow" : "text-slate-400 hover:text-white"
              }`}
            >
              Análisis Rival
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleSave()}
            disabled={saving}
            className="bg-primary hover:bg-primary-hover text-slate-950 font-black text-[11px] uppercase px-4 py-1.5 rounded-lg flex items-center gap-1.5 shadow cursor-pointer disabled:opacity-50"
          >
            {saving ? (
              <div className="h-3 w-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            <span>{saving ? "Guardando..." : "Guardar"}</span>
          </button>
        </div>
      </div>

      {/* Status feedback messages */}
      {error && (
        <div className="bg-rose-500/10 border border-rose-500/40 rounded-xl px-4 py-2 text-xs text-rose-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="text-rose-300 hover:text-white">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {saveSuccess && (
        <div className="bg-emerald-500/10 border border-emerald-500/40 rounded-xl px-4 py-2 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>Cambios guardados correctamente en la base de datos.</span>
        </div>
      )}

      {/* ── 3-STEP WIZARD BAR ── */}
      <div className="bg-slate-900/80 border border-white/10 rounded-xl p-1.5 shadow-md">
        <div className="grid grid-cols-3 gap-1.5">
          <button
            onClick={() => setWizardStep(1)}
            className={`py-2 px-3 rounded-lg border flex items-center gap-2 transition-all cursor-pointer ${
              wizardStep === 1
                ? "bg-indigo-600 text-white border-indigo-500 shadow"
                : "bg-slate-950/60 border-white/5 text-slate-400 hover:text-white"
            }`}
          >
            <div className="h-5 w-5 rounded bg-white/10 flex items-center justify-center font-black text-[10px] shrink-0">
              1
            </div>
            <span className="text-[11px] font-black block leading-none">Paso 1: Vídeo y Partes</span>
          </button>

          <button
            onClick={() => setWizardStep(2)}
            className={`py-2 px-3 rounded-lg border flex items-center gap-2 transition-all cursor-pointer ${
              wizardStep === 2
                ? "bg-indigo-600 text-white border-indigo-500 shadow"
                : "bg-slate-950/60 border-white/5 text-slate-400 hover:text-white"
            }`}
          >
            <div className="h-5 w-5 rounded bg-white/10 flex items-center justify-center font-black text-[10px] shrink-0">
              2
            </div>
            <span className="text-[11px] font-black block leading-none">Paso 2: Edición & Cortes</span>
          </button>

          <button
            onClick={() => setWizardStep(3)}
            className={`py-2 px-3 rounded-lg border flex items-center gap-2 transition-all cursor-pointer ${
              wizardStep === 3
                ? "bg-indigo-600 text-white border-indigo-500 shadow"
                : "bg-slate-950/60 border-white/5 text-slate-400 hover:text-white"
            }`}
          >
            <div className="h-5 w-5 rounded bg-white/10 flex items-center justify-center font-black text-[10px] shrink-0">
              3
            </div>
            <span className="text-[11px] font-black block leading-none">Paso 3: Montaje & Exportar</span>
          </button>
        </div>
      </div>

      {/* ── STEP 1: Cargar Vídeo Local & Delimitar Partes ── */}
      {wizardStep === 1 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start animate-fade-in">
          <div className="lg:col-span-2 space-y-3">
            {/* Video Player OR Upload Dropzone */}
            {activeVideoUrl ? (
              <div className="space-y-2">
                <div className="relative bg-slate-950 border border-white/10 rounded-2xl overflow-hidden shadow-sm p-2 min-h-[360px]">
                  <VideoPlayer
                    ref={playerRef}
                    url={activeVideoUrl}
                    muted={false}
                    onTimeUpdate={(t) => setCurrentTime(t)}
                    onDurationChange={(d) => setVideoDuration(d)}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/70 border border-white/10 rounded-xl px-3 py-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <Video className="h-4 w-4 text-emerald-400 shrink-0" />
                    <span className="font-bold text-slate-200 truncate">
                      {activeVideo?.title || "Vídeo cargado"}
                    </span>
                    {videoDuration > 0 && (
                      <span className="font-mono text-[10px] text-slate-400 shrink-0">
                        ({secondsToMMSS(videoDuration)})
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-[10px] font-bold uppercase text-indigo-300 hover:text-white border border-white/10 px-2.5 py-1 rounded-lg cursor-pointer"
                    >
                      Cambiar archivo
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowExternalUrlInput(!showExternalUrlInput)}
                      className="text-[10px] font-bold uppercase text-slate-400 hover:text-white border border-white/10 px-2.5 py-1 rounded-lg cursor-pointer"
                    >
                      Usar URL
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-slate-950 border-2 border-dashed border-white/15 hover:border-primary/50 rounded-2xl p-10 min-h-[360px] flex flex-col items-center justify-center text-center gap-4 transition-colors">
                <div className="h-14 w-14 rounded-2xl bg-primary/10 border border-primary/30 flex items-center justify-center text-primary">
                  <UploadCloud className="h-7 w-7" />
                </div>
                <div className="space-y-1 max-w-md">
                  <h3 className="text-sm font-black text-white uppercase tracking-wide">
                    Vincular vídeo local del partido
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    El archivo se carga localmente en tu navegador (IndexedDB), sin subirse a Supabase ni consumir almacenamiento.
                    {activeVideo?.title && (
                      <span className="block mt-1 text-amber-300 font-semibold">
                        Archivo esperado: {activeVideo.title}
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={linkingVideo}
                    className="bg-primary hover:bg-primary-hover text-slate-950 font-black text-xs uppercase px-5 py-2.5 rounded-xl shadow cursor-pointer flex items-center gap-2 disabled:opacity-50"
                  >
                    <UploadCloud className="h-4 w-4" />
                    <span>{linkingVideo ? "Cargando vídeo..." : "Seleccionar archivo (.mp4 / .mov / .webm)"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowExternalUrlInput(!showExternalUrlInput)}
                    className="bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-200 font-bold text-xs uppercase px-4 py-2.5 rounded-xl cursor-pointer flex items-center gap-1.5"
                  >
                    <Link2 className="h-4 w-4" />
                    <span>Enlace externo (YouTube/Veo/URL)</span>
                  </button>
                </div>
              </div>
            )}

            {showExternalUrlInput && (
              <div className="bg-slate-900 border border-indigo-500/30 rounded-xl p-3 flex flex-wrap items-center gap-2">
                <input
                  type="url"
                  value={externalUrlDraft}
                  onChange={(e) => setExternalUrlDraft(e.target.value)}
                  placeholder="https://... (URL directa .mp4, Veo, YouTube o Vimeo)"
                  className="flex-1 min-w-[220px] bg-slate-950 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={handleLinkExternalUrl}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[11px] uppercase px-3 py-1.5 rounded-lg cursor-pointer"
                >
                  Vincular URL
                </button>
                <button
                  type="button"
                  onClick={() => setShowExternalUrlInput(false)}
                  className="text-slate-400 hover:text-white px-2 py-1 text-xs"
                >
                  Cancelar
                </button>
              </div>
            )}

            {/* Halves Markers */}
            <div className="bg-slate-900/80 border border-white/10 rounded-xl p-4 space-y-3 shadow-lg">
              <div className="flex flex-wrap items-center justify-between border-b border-white/10 pb-2 gap-2">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-primary" />
                  <h3 className="text-xs font-black uppercase text-white tracking-wider">
                    Marcas de Tiempo del Partido
                  </h3>
                </div>
                <span className="font-mono text-[11px] text-slate-300 bg-slate-950 border border-white/10 px-2.5 py-0.5 rounded-lg">
                  Posición actual: <strong className="text-primary">{secondsToMMSS(currentTime)}</strong>
                </span>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                {[
                  {
                    label: "Inicio 1ª Parte",
                    draft: t1StartDraft,
                    setDraft: setT1StartDraft,
                    commit: (s: number) => setT1Start(s),
                    accent: "border-white/10",
                  },
                  {
                    label: "Final 1ª Parte",
                    draft: t1EndDraft,
                    setDraft: setT1EndDraft,
                    commit: (s: number) => setT1End(s),
                    accent: "border-primary/30",
                  },
                  {
                    label: "Inicio 2ª Parte",
                    draft: t2StartDraft,
                    setDraft: setT2StartDraft,
                    commit: (s: number) => setT2Start(s),
                    accent: "border-white/10",
                  },
                  {
                    label: "Final 2ª Parte",
                    draft: t2EndDraft,
                    setDraft: setT2EndDraft,
                    commit: (s: number) => setT2End(s),
                    accent: "border-primary/30",
                  },
                ].map((marker) => (
                  <div
                    key={marker.label}
                    className={`bg-slate-950 p-2.5 rounded-lg border ${marker.accent} space-y-2`}
                  >
                    <label className="text-[9px] font-bold text-slate-400 uppercase block">
                      {marker.label}
                    </label>
                    <input
                      type="text"
                      value={marker.draft}
                      onChange={(e) => marker.setDraft(e.target.value)}
                      onBlur={() => marker.commit(parseTimeToSeconds(marker.draft))}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          marker.commit(parseTimeToSeconds(marker.draft));
                        }
                      }}
                      placeholder="MM:SS"
                      className="w-full bg-slate-900 border border-white/10 rounded px-2 py-1 text-xs text-white font-mono font-bold text-center"
                    />
                    <button
                      type="button"
                      onClick={() => marker.commit(Math.floor(currentTime))}
                      disabled={!activeVideoUrl}
                      className="w-full bg-indigo-600/20 hover:bg-indigo-600 border border-indigo-500/30 text-indigo-200 hover:text-white font-bold text-[9px] uppercase py-1 rounded transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Marcar actual
                    </button>
                  </div>
                ))}
              </div>

              {/* Clean duration summary */}
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono bg-slate-950/60 border border-white/5 px-3 py-2 rounded-lg">
                <span className="text-slate-400">
                  1ª Parte: <strong className="text-white">{secondsToMMSS(Math.max(0, t1End - t1Start))}</strong>
                </span>
                <span className="text-slate-600">•</span>
                <span className="text-slate-400">
                  2ª Parte: <strong className="text-white">{secondsToMMSS(Math.max(0, t2End - t2Start))}</strong>
                </span>
                <span className="text-slate-600">•</span>
                <span className="text-slate-400">
                  Total limpio:{" "}
                  <strong className="text-emerald-400">
                    {secondsToMMSS(Math.max(0, t1End - t1Start) + Math.max(0, t2End - t2Start))}
                  </strong>
                </span>
              </div>

              {halvesError && (
                <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2 flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{halvesError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400 bg-slate-950/60 p-3 rounded-lg border border-white/5">
                <span>
                  Al avanzar al Paso 2 se descarta cualquier tramo previo al pitido inicial, descanso o pospartido.
                </span>
                <button
                  type="button"
                  onClick={handleConfirmHalves}
                  className="bg-primary hover:bg-primary-hover text-slate-950 font-black text-xs uppercase px-4 py-2 rounded-lg shrink-0 flex items-center gap-1 shadow cursor-pointer"
                >
                  <span>Guardar y Pasar al Paso 2</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          <div className="bg-slate-900/80 border border-white/10 rounded-xl p-4 space-y-3 shadow-lg">
            <h4 className="text-xs font-black uppercase text-white">Flujo del Paso 1</h4>
            <ol className="text-xs text-slate-400 leading-relaxed space-y-2 list-decimal list-inside">
              <li>Selecciona el vídeo local (.mp4/.mov/.webm) o vincula una URL externa.</li>
              <li>Reproduce hasta el pitido inicial de la 1ª parte y pulsa <strong>Marcar actual</strong>.</li>
              <li>Haz lo mismo con el final de la 1ª parte, el inicio de la 2ª y el pitido final.</li>
              <li>También puedes escribir el tiempo manualmente en formato <code className="text-slate-200">MM:SS</code> o <code className="text-slate-200">HH:MM:SS</code>.</li>
            </ol>
            <div className="border-t border-white/10 pt-3 text-[11px] text-slate-400">
              Confirma las marcas de inicio y fin de cada parte. Al avanzar, se descarta cualquier parón y descanso para que los cortes usen el <strong>tiempo efectivo de partido</strong>.
            </div>
          </div>
        </div>
      )}

      {/* ── STEP 2: Edición, Cortes & Pizarra ── */}
      {wizardStep === 2 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start animate-fade-in">
          <div className="lg:col-span-2 space-y-3">
            {renderMissingVideoBanner()}

            <div className="relative bg-slate-950 border border-white/10 rounded-2xl overflow-hidden shadow-sm p-2 min-h-[360px]">
              <VideoPlayer
                ref={playerRef}
                url={activeVideoUrl}
                muted={false}
                onTimeUpdate={(t) => setCurrentTime(t)}
                onDurationChange={(d) => setVideoDuration(d)}
                annotations={activeEditingClip?.annotations ?? draftAnnotations}
                onAnnotationsChange={handleAnnotationsChange}
                isBoardActive={isBoardActive}
                onBoardActiveChange={(active) => setIsBoardActive(active)}
                activeTool={activeTool}
                onActiveToolChange={(tool) => setActiveTool(tool)}
                drawColor={drawColor}
                onDrawColorChange={(c) => setDrawColor(c)}
              />
            </div>

            {/* Step 2 Timeline */}
            <div className="bg-slate-900/90 border border-white/10 rounded-xl p-3.5 space-y-2.5 shadow-sm">
              <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono font-bold">
                <span>00:00 (Inicio 1ª Parte)</span>
                <span className="text-white text-xs font-black">
                  {secondsToMMSS(currentEffectiveSec)} / {secondsToMMSS(totalMatchSec)}
                </span>
                <span>{secondsToMMSS(totalMatchSec)} (Final 2ª Parte)</span>
              </div>

              <div
                ref={timelineRef}
                onClick={handleTimelineClickStep2}
                className="relative h-7 bg-slate-950 border border-white/10 rounded-lg cursor-pointer overflow-hidden group shadow-inner"
              >
                <div
                  className="absolute top-0 bottom-0 bg-indigo-600/60 border-r border-indigo-400/80"
                  style={{ width: `${(dur1 / totalMatchSec) * 100}%` }}
                />
                {dur2 > 0 && (
                  <>
                    <div
                      className="absolute top-0 bottom-0 w-1 bg-amber-400 z-20 flex items-center justify-center shadow-lg"
                      style={{ left: `${(dur1 / totalMatchSec) * 100}%` }}
                    >
                      <span className="text-[7px] font-black uppercase text-amber-950 bg-amber-400 px-1 rounded select-none">
                        DESC
                      </span>
                    </div>
                    <div
                      className="absolute top-0 bottom-0 bg-indigo-700/60 border-l border-indigo-400/80"
                      style={{
                        left: `${(dur1 / totalMatchSec) * 100}%`,
                        width: `${(dur2 / totalMatchSec) * 100}%`,
                      }}
                    />
                  </>
                )}

                {activeVideo?.clips.map((clip) => {
                  const clipStartEff = getEffectiveMatchTime(clip.start);
                  const clipEndEff = getEffectiveMatchTime(clip.end);
                  const startPct = (clipStartEff / totalMatchSec) * 100;
                  const widthPct = Math.max(1.0, ((clipEndEff - clipStartEff) / totalMatchSec) * 100);
                  const isEditing = activeEditingClip?.id === clip.id;

                  return (
                    <div
                      key={clip.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleEditClip(clip, true);
                      }}
                      className={`absolute top-0 bottom-0 cursor-pointer transition-all z-25 ${
                        isEditing
                          ? "bg-rose-500/90 border-2 border-rose-300 shadow-lg scale-y-110"
                          : "bg-emerald-500/70 border-x-2 border-emerald-300 hover:bg-emerald-400"
                      }`}
                      style={{ left: `${startPct}%`, width: `${widthPct}%` }}
                      title={`${clip.title} (${secondsToMMSS(clipStartEff)} - ${secondsToMMSS(clipEndEff)})`}
                    />
                  );
                })}

                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-primary z-40 shadow-lg pointer-events-none"
                  style={{ left: `${(currentEffectiveSec / totalMatchSec) * 100}%` }}
                />
              </div>

              {/* Control Rail */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1 border-t border-white/5">
                <div className="flex items-center gap-1">
                  <button
                    onClick={() =>
                      playerRef.current && playerRef.current.seekTo(Math.max(0, currentTime - 10), true)
                    }
                    className="px-2 py-1 bg-slate-950 border border-white/10 hover:bg-slate-800 text-slate-300 rounded-lg text-[10px] font-bold cursor-pointer"
                  >
                    -10s
                  </button>
                  <button
                    onClick={() =>
                      playerRef.current && playerRef.current.seekTo(Math.max(0, currentTime - 1), true)
                    }
                    className="px-2 py-1 bg-slate-950 border border-white/10 hover:bg-slate-800 text-slate-300 rounded-lg text-[10px] font-bold cursor-pointer"
                  >
                    -1s
                  </button>
                  <button
                    onClick={() => playerRef.current?.togglePlay()}
                    className="w-8 h-8 bg-gradient-to-r from-primary to-emerald-400 text-slate-950 rounded-full flex items-center justify-center shadow font-black cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5 fill-slate-950 translate-x-[1px]" />
                  </button>
                  <button
                    onClick={() =>
                      playerRef.current &&
                      playerRef.current.seekTo(Math.min(videoDuration || currentTime + 1, currentTime + 1), true)
                    }
                    className="px-2 py-1 bg-slate-950 border border-white/10 hover:bg-slate-800 text-slate-300 rounded-lg text-[10px] font-bold cursor-pointer"
                  >
                    +1s
                  </button>
                  <button
                    onClick={() =>
                      playerRef.current &&
                      playerRef.current.seekTo(Math.min(videoDuration || currentTime + 10, currentTime + 10), true)
                    }
                    className="px-2 py-1 bg-slate-950 border border-white/10 hover:bg-slate-800 text-slate-300 rounded-lg text-[10px] font-bold cursor-pointer"
                  >
                    +10s
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="bg-slate-950 border border-white/10 p-0.5 rounded-lg flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setCutMode("manual")}
                      className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase transition-all cursor-pointer ${
                        cutMode === "manual" ? "bg-indigo-600 text-white shadow" : "text-slate-400 hover:text-white"
                      }`}
                    >
                      Rango Manual
                    </button>
                    <button
                      type="button"
                      onClick={() => setCutMode("auto_10s")}
                      className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase transition-all cursor-pointer ${
                        cutMode === "auto_10s" ? "bg-indigo-600 text-white shadow" : "text-slate-400 hover:text-white"
                      }`}
                    >
                      Auto (±5s)
                    </button>
                  </div>

                  <button
                    onClick={() => (isCutting ? handleStopCut() : handleStartCut())}
                    className={`px-3 py-1 rounded-lg text-[10px] font-extrabold uppercase flex items-center gap-1 transition-all cursor-pointer ${
                      isCutting
                        ? "bg-rose-600 text-white animate-pulse"
                        : "bg-rose-600/20 border border-rose-500/40 text-rose-300 hover:bg-rose-600 hover:text-white"
                    }`}
                  >
                    {isCutting ? <Square className="h-3 w-3" /> : <Scissors className="h-3 w-3" />}
                    <span>{isCutting ? "Finalizar Corte" : cutMode === "auto_10s" ? "Cortar ±5s" : "Iniciar Corte"}</span>
                  </button>

                  <button
                    onClick={() => setIsBoardActive(!isBoardActive)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold uppercase flex items-center gap-1 transition-all cursor-pointer ${
                      isBoardActive
                        ? "bg-indigo-600 text-white shadow"
                        : "bg-slate-950 border border-white/10 text-slate-300"
                    }`}
                  >
                    <PenTool className="h-3 w-3 text-indigo-400" />
                    <span>
                      Pizarra{(activeEditingClip?.annotations ?? draftAnnotations).length > 0
                        ? ` (${(activeEditingClip?.annotations ?? draftAnnotations).length})`
                        : ""}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* Experimental CV Tracking collapsed by default */}
            {activeVideo && (
              <div className="bg-slate-900/50 border border-white/5 rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowExperimentalCv(!showExperimentalCv)}
                  className="w-full px-4 py-2.5 flex items-center justify-between text-[11px] font-bold text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <span>Tracking CV automático (En pausa / Experimental)</span>
                  {showExperimentalCv ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>
                {showExperimentalCv && (
                  <div className="p-2 pt-0">
                    <TacticalTrackingPanel
                      matchId={String(match.id)}
                      homeTeam={match.home_team || "Local"}
                      awayTeam={match.away_team || "Visitante"}
                      videoFilename={activeVideo.title || ""}
                      halves={
                        activeVideo.halves || [
                          [t1Start, t1End],
                          [t2Start, t2End],
                        ]
                      }
                      currentTime={currentTime}
                      matchLineups={matchLineups}
                      activeVideo={activeVideo}
                      onTrackingChange={(tracking) => {
                        setVideoData((prev) => ({
                          ...prev,
                          videos: prev.videos.map((v) =>
                            v.id === activeVideo.id ? { ...v, tracking } : v
                          ),
                        }));
                      }}
                      onImportFullPackage={(pkg) => {
                        const updatedVideos = videoData.videos.map((v) => {
                          if (v.id !== activeVideo.id) return v;
                          return {
                            ...v,
                            halves: Array.isArray(pkg?.halves) ? pkg.halves : v.halves,
                            clips: Array.isArray(pkg?.clips) ? pkg.clips : v.clips,
                            tracking: pkg?.tracking || v.tracking,
                          };
                        });
                        const nextData = { ...videoData, videos: updatedVideos };
                        setVideoData(nextData);
                        if (Array.isArray(pkg?.halves) && pkg.halves.length >= 2) {
                          setT1Start(Number(pkg.halves[0][0]) || 0);
                          setT1End(Number(pkg.halves[0][1]) || 0);
                          setT2Start(Number(pkg.halves[1][0]) || 0);
                          setT2End(Number(pkg.halves[1][1]) || 0);
                        }
                        handleSave(nextData);
                      }}
                      onSaveRequested={() => handleSave()}
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Sidebar Form & Saved Clips */}
          <div className="space-y-3">
            <div className="bg-slate-900/90 border border-indigo-500/40 rounded-xl p-3.5 space-y-2.5 shadow-sm">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <h3 className="text-xs font-black uppercase text-white">
                  {activeEditingClip ? "Editando Corte" : "Nuevo Corte Táctico"}
                </h3>
                {(activeEditingClip || clipTitle || clipStart || clipEnd || draftAnnotations.length > 0) && (
                  <button
                    type="button"
                    onClick={resetClipForm}
                    className="text-slate-400 hover:text-white text-[10px] font-bold cursor-pointer"
                  >
                    ✕ Limpiar
                  </button>
                )}
              </div>

              <div className="space-y-2">
                <input
                  type="text"
                  placeholder="Título del corte..."
                  value={clipTitle}
                  onChange={(e) => setClipTitle(e.target.value)}
                  className="w-full bg-slate-950 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white font-bold"
                />

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[8px] font-bold text-slate-400 uppercase block mb-0.5">
                      Inicio (Tiempo Partido)
                    </label>
                    <input
                      type="text"
                      placeholder={secondsToMMSS(Math.max(0, currentEffectiveSec - 5))}
                      value={clipStart}
                      onChange={(e) => setClipStart(e.target.value)}
                      className="w-full bg-slate-950 border border-white/10 rounded px-1.5 py-1 text-[11px] text-white text-center font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[8px] font-bold text-slate-400 uppercase block mb-0.5">
                      Fin (Tiempo Partido)
                    </label>
                    <input
                      type="text"
                      placeholder={secondsToMMSS(Math.min(totalMatchSec, currentEffectiveSec + 5))}
                      value={clipEnd}
                      onChange={(e) => setClipEnd(e.target.value)}
                      className="w-full bg-slate-950 border border-white/10 rounded px-1.5 py-1 text-[11px] text-white text-center font-mono font-bold"
                    />
                  </div>
                </div>

                <div className="space-y-0.5">
                  <label className="text-[8px] font-bold text-slate-400 uppercase block">
                    Tipo de Acción
                  </label>
                  <div className="grid grid-cols-2 gap-1 max-h-28 overflow-y-auto p-1 bg-slate-950 rounded-lg border border-white/5">
                    {DEFAULT_ACTION_TYPES.map((act) => (
                      <button
                        key={act.name}
                        type="button"
                        onClick={() => setClipCategory(act.name)}
                        className={`p-1.5 rounded-lg text-[9px] font-bold flex items-center justify-between border transition-all cursor-pointer ${
                          clipCategory === act.name
                            ? "bg-indigo-950 border-indigo-500 text-white ring-1 ring-indigo-500/50"
                            : "bg-slate-900 border-white/10 text-slate-400 hover:text-white"
                        }`}
                      >
                        <span className="truncate">{act.name}</span>
                        <span className="bg-slate-900 text-indigo-300 text-[8px] font-black px-1.5 py-0.2 rounded-full border border-white/10">
                          {actionCounts[act.name] || 0}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-0.5">
                  <label className="text-[8px] font-bold text-slate-400 uppercase block">
                    Descriptores
                  </label>
                  <div className="flex flex-wrap gap-1 bg-slate-950 p-1.5 rounded-lg border border-white/5">
                    {DEFAULT_DESCRIPTORS.map((desc) => {
                      const isSel = clipDescriptors.includes(desc);
                      return (
                        <button
                          key={desc}
                          type="button"
                          onClick={() => {
                            setClipDescriptors((prev) =>
                              prev.includes(desc) ? prev.filter((d) => d !== desc) : [...prev, desc]
                            );
                          }}
                          className={`px-2 py-0.5 rounded text-[9px] font-extrabold border transition-all flex items-center gap-1 cursor-pointer ${
                            isSel
                              ? "bg-emerald-600 border-emerald-500 text-white"
                              : "bg-slate-900 border-white/10 text-slate-400 hover:text-white"
                          }`}
                        >
                          <span>{desc}</span>
                          <span className="text-[8px] opacity-75 font-mono">
                            ({descriptorCounts[desc] || 0})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {isOwnTeamMatch && matchRoster.length > 0 && (
                  <div className="space-y-0.5">
                    <label className="text-[8px] font-bold text-slate-400 uppercase block">
                      Etiquetar Jugadores ({matchSeason})
                    </label>
                    <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto p-1.5 bg-slate-950 rounded-lg border border-white/5">
                      {matchRoster.map((p) => {
                        const isSel = selectedPlayers.includes(p.id);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setSelectedPlayers((prev) =>
                                prev.includes(p.id)
                                  ? prev.filter((id) => id !== p.id)
                                  : [...prev, p.id]
                              );
                            }}
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold border transition-colors cursor-pointer ${
                              isSel
                                ? "bg-primary border-primary text-slate-950 font-extrabold"
                                : "bg-slate-900 border-white/10 text-slate-400 hover:text-white"
                            }`}
                          >
                            #{p.shirt_number} {p.first_name} {p.last_name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <textarea
                  rows={2}
                  placeholder="Observaciones tácticas (se muestran sobre el vídeo exportado)..."
                  value={clipComment}
                  onChange={(e) => setClipComment(e.target.value)}
                  className="w-full bg-slate-950 border border-white/10 rounded-lg p-1.5 text-[11px] text-white"
                />

                <button
                  type="button"
                  onClick={handleSaveActiveClip}
                  className="w-full bg-gradient-to-r from-primary to-emerald-400 text-slate-950 font-black text-xs uppercase py-2.5 rounded-lg shadow cursor-pointer text-center"
                >
                  {activeEditingClip ? "Actualizar y Guardar Corte" : "Guardar Nuevo Corte"}
                </button>
              </div>
            </div>

            {/* Saved Clips List */}
            <div className="bg-slate-900/80 border border-white/10 rounded-xl p-3.5 space-y-3 shadow-lg">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <h3 className="text-xs font-black uppercase text-white">
                  Cortes Guardados ({activeVideo?.clips.length || 0})
                </h3>
                <button
                  onClick={() => setWizardStep(3)}
                  className="bg-primary hover:bg-primary-hover text-slate-950 font-black text-[9px] uppercase px-2.5 py-1 rounded-lg flex items-center gap-1 shadow cursor-pointer"
                >
                  <span>Ir al Paso 3</span>
                  <ChevronRight className="h-3 w-3 stroke-[3]" />
                </button>
              </div>

              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {(!activeVideo?.clips || activeVideo.clips.length === 0) && (
                  <p className="text-[11px] text-slate-500 italic text-center py-4">
                    Aún no hay cortes. Pulsa <strong>Iniciar Corte</strong> o rellena el formulario para crear el primero.
                  </p>
                )}
                {activeVideo?.clips.map((clip) => {
                  const effStart = getEffectiveMatchTime(clip.start);
                  const effEnd = getEffectiveMatchTime(clip.end);
                  const isEditing = activeEditingClip?.id === clip.id;
                  return (
                    <div
                      key={clip.id}
                      className={`p-2.5 bg-slate-950 border rounded-xl space-y-1.5 ${
                        isEditing ? "border-indigo-400" : "border-white/5 hover:border-indigo-500/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white truncate max-w-[140px]">
                          {clip.title}
                        </span>
                        <span className="bg-slate-900 border border-white/10 text-emerald-400 font-mono text-[9px] px-1.5 py-0.5 rounded font-bold shrink-0">
                          {secondsToMMSS(effStart)} - {secondsToMMSS(effEnd)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        {clip.category && (
                          <span className="bg-indigo-500/15 text-indigo-300 text-[8px] font-bold px-1.5 py-0.2 rounded">
                            {clip.category}
                          </span>
                        )}
                        {clip.annotations && clip.annotations.length > 0 && (
                          <span className="bg-amber-500/15 text-amber-300 text-[8px] font-bold px-1.5 py-0.2 rounded">
                            Pizarra ({clip.annotations.length})
                          </span>
                        )}
                        {clip.descriptors?.map((desc, idx) => (
                          <span
                            key={idx}
                            className="bg-emerald-500/20 text-emerald-300 text-[8px] font-extrabold px-1.5 py-0.2 rounded"
                          >
                            {desc}
                          </span>
                        ))}
                      </div>

                      {clip.comment && (
                        <p className="text-[10px] text-slate-300 italic bg-slate-900/60 p-1 rounded border border-white/5">
                          {clip.comment}
                        </p>
                      )}

                      <div className="flex items-center justify-between pt-1 border-t border-white/5 gap-1">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handlePlayClipInStep2(clip)}
                            className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[9px] px-2 py-0.5 rounded-lg flex items-center gap-1 cursor-pointer"
                          >
                            <Play className="h-2.5 w-2.5 fill-white" />
                            <span>Ver</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditClip(clip, true)}
                            className="bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-200 font-bold text-[9px] px-2 py-0.5 rounded-lg flex items-center gap-1 cursor-pointer"
                          >
                            <Edit2 className="h-2.5 w-2.5" />
                            <span>Editar</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteClip(clip.id)}
                          className="text-slate-500 hover:text-rose-400 p-1 cursor-pointer"
                          title="Eliminar corte"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── STEP 3: Montaje Final & Exportación MP4 ── */}
      {wizardStep === 3 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start animate-fade-in">
          <div className="lg:col-span-2 space-y-3">
            {renderMissingVideoBanner()}

            <div
              className="relative bg-slate-950 border border-white/10 rounded-2xl overflow-hidden shadow-sm p-2 min-h-[380px] flex items-center justify-center"
              style={{
                backgroundColor:
                  showCoverForm || activePreviewItem?.type === "cover"
                    ? activePreviewItem?.bgColor || coverBgColor
                    : undefined,
                backgroundImage:
                  (showCoverForm || activePreviewItem?.type === "cover") &&
                  (activePreviewItem?.bgImage || coverBgImage)
                    ? `url(${activePreviewItem?.bgImage || coverBgImage})`
                    : undefined,
                backgroundSize: "cover",
                backgroundPosition: "center",
              }}
            >
              {showCoverForm || activePreviewItem?.type === "cover" ? (
                <div
                  className="flex flex-col items-center justify-center text-center p-8 space-y-3 animate-fade-in max-w-lg z-20"
                  style={{ color: activePreviewItem?.textColor || coverTextColor }}
                >
                  {(showCoverForm ? true : activePreviewItem?.showBadge !== false) && (
                    <div className="h-16 w-16 bg-white/10 rounded-full flex items-center justify-center border-2 border-white/30 shadow-sm backdrop-blur-sm">
                      {match.home_team_logo ? (
                        <img
                          src={match.home_team_logo}
                          alt="Escudo Club"
                          className="h-12 w-12 object-contain"
                        />
                      ) : (
                        <ShieldCheck className="h-10 w-10 text-amber-400" />
                      )}
                    </div>
                  )}
                  <h1 className="text-xl font-black uppercase tracking-wider drop-shadow-md">
                    {showCoverForm
                      ? coverTitle || `${match.home_team} vs ${match.away_team}`
                      : activePreviewItem?.title || coverTitle}
                  </h1>
                  <p className="text-sm opacity-85 font-medium">
                    {showCoverForm
                      ? coverSubtitle || "Análisis Táctico de Partido"
                      : activePreviewItem?.subtitle || coverSubtitle}
                  </p>
                  <span className="text-[10px] uppercase font-bold tracking-widest bg-white/10 border border-white/20 px-3 py-1 rounded-full">
                    Previsualización de Carátula
                  </span>
                </div>
              ) : (
                <div className="relative w-full h-full">
                  <VideoPlayer
                    ref={playerRef}
                    url={activeVideoUrl}
                    annotations={activeStep3ClipAnnotations}
                    readOnly={true}
                    onTimeUpdate={(t) => setCurrentTime(t)}
                    onDurationChange={(d) => setVideoDuration(d)}
                  />

                  {/* Broadcast TV Scoreboard with REAL score & effective time */}
                  <div className="absolute top-4 left-4 z-20 flex flex-col gap-0.5 shadow-sm pointer-events-none select-none">
                    <div className="bg-white text-slate-950 px-2 py-1 rounded-t-md font-black text-xs flex items-center justify-between gap-2.5 shadow border border-slate-300">
                      <span className="bg-slate-950 text-white font-mono font-black px-1.5 py-0.5 rounded text-[10px]">
                        {liveDisplayScore.home}
                      </span>
                      <span className="tracking-wider uppercase font-black">
                        {getShortAcronym(match.home_team)}
                      </span>
                      <span className="text-slate-400 font-bold text-[10px]">VS</span>
                      <span className="tracking-wider uppercase font-black">
                        {getShortAcronym(match.away_team)}
                      </span>
                      <span className="bg-slate-950 text-white font-mono font-black px-1.5 py-0.5 rounded text-[10px]">
                        {liveDisplayScore.away}
                      </span>
                    </div>
                    <div className="bg-white/90 text-indigo-900 px-2 py-0.5 rounded-b-md font-mono font-black text-[10px] text-center shadow border border-t-0 border-slate-300">
                      {secondsToMMSS(currentEffectiveSec)}
                    </div>
                  </div>

                  {/* Match Date Pill */}
                  <div className="absolute bottom-4 left-4 z-20 bg-slate-950/80 border border-white/10 px-2.5 py-1 rounded-md text-slate-300 text-[10px] font-mono flex items-center gap-1.5 shadow-sm backdrop-blur-sm pointer-events-none">
                    <Calendar className="h-3 w-3 text-primary" />
                    <span>{formattedMatchDate}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Step 3 Timeline Rail */}
            <div className="bg-slate-900/90 border border-white/10 rounded-xl p-3.5 space-y-3 shadow-sm">
              <div className="flex flex-wrap items-center justify-between border-b border-white/10 pb-2 gap-2">
                <div className="flex items-center gap-2">
                  <Film className="h-4 w-4 text-primary" />
                  <h3 className="text-xs font-black uppercase text-white">
                    Línea del Tiempo del Montaje ({montageItems.length})
                  </h3>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowCoverForm(!showCoverForm)}
                    className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[10px] uppercase px-3 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer"
                  >
                    <Layout className="h-3 w-3" />
                    <span>+ Crear Carátula</span>
                  </button>

                  <button
                    onClick={() => setShowPreExportModal(true)}
                    disabled={exportingMp4 || montageItems.length === 0}
                    className="bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-black text-xs uppercase px-4 py-2 rounded-lg flex items-center gap-1.5 shadow cursor-pointer disabled:opacity-50"
                  >
                    <Video className="h-4 w-4" />
                    <span>Exportar Vídeo</span>
                  </button>
                </div>
              </div>

              {showCoverForm && (
                <form
                  onSubmit={handleAddCoverToMontage}
                  className="bg-slate-950 p-3.5 rounded-xl border border-indigo-500/40 space-y-3"
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <input
                      type="text"
                      placeholder="Título principal..."
                      value={coverTitle}
                      onChange={(e) => setCoverTitle(e.target.value)}
                      required
                      className="bg-slate-900 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white font-bold"
                    />
                    <input
                      type="text"
                      placeholder="Subtítulo..."
                      value={coverSubtitle}
                      onChange={(e) => setCoverSubtitle(e.target.value)}
                      className="bg-slate-900 border border-white/10 rounded px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    <div>
                      <label className="text-[8px] font-bold text-slate-400 uppercase block">Fondo</label>
                      <input
                        type="color"
                        value={coverBgColor}
                        onChange={(e) => setCoverBgColor(e.target.value)}
                        className="w-full h-7 rounded border-0 cursor-pointer"
                      />
                    </div>
                    <div>
                      <label className="text-[8px] font-bold text-slate-400 uppercase block">Texto</label>
                      <input
                        type="color"
                        value={coverTextColor}
                        onChange={(e) => setCoverTextColor(e.target.value)}
                        className="w-full h-7 rounded border-0 cursor-pointer"
                      />
                    </div>
                    <div>
                      <label className="text-[8px] font-bold text-slate-400 uppercase block">Duración</label>
                      <select
                        value={coverDuration}
                        onChange={(e) => setCoverDuration(Number(e.target.value))}
                        className="w-full bg-slate-900 border border-white/10 text-white rounded px-1 py-1 text-[10px]"
                      >
                        {[2, 3, 4, 5, 6, 8, 10].map((d) => (
                          <option key={d} value={d}>
                            {d}s
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[8px] font-bold text-slate-400 uppercase block">Posición</label>
                      <select
                        value={coverInsertionPos}
                        onChange={(e) => setCoverInsertionPos(e.target.value as any)}
                        className="w-full bg-slate-900 border border-white/10 text-white rounded px-1 py-1 text-[10px]"
                      >
                        <option value="start">Al principio</option>
                        <option value="end">Al final</option>
                      </select>
                    </div>
                    <div className="pt-3">
                      <label className="bg-slate-900 hover:bg-slate-800 text-indigo-300 font-bold px-2 py-1 rounded text-[9px] border border-white/10 cursor-pointer block text-center">
                        <span>Foto fondo</span>
                        <input type="file" accept="image/*" onChange={handleCoverBgUpload} className="hidden" />
                      </label>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs uppercase py-2 rounded-lg cursor-pointer"
                  >
                    Insertar Carátula en el Montaje
                  </button>
                </form>
              )}

              {/* Interactive Timeline Track with Reorder + Editable Cover Duration */}
              <div className="flex gap-2 overflow-x-auto p-2 bg-slate-950 rounded-xl border border-white/5">
                {montageItems.length === 0 ? (
                  <div className="w-full text-center py-6 text-slate-500 italic text-xs">
                    La línea del tiempo está vacía. Añade carátulas o cortes desde la Librería de la derecha.
                  </div>
                ) : (
                  montageItems.map((item, idx) => (
                    <div
                      key={item.id}
                      onClick={() => handleSelectStep3PreviewItem(item, idx)}
                      className={`shrink-0 w-52 p-2.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between space-y-2 ${
                        activeStep3PreviewIndex === idx && !showCoverForm
                          ? "bg-indigo-950 border-indigo-400 ring-2 ring-indigo-500/50 shadow-lg"
                          : "bg-slate-900 border-white/10 hover:border-white/20"
                      }`}
                    >
                      <div className="flex items-center justify-between text-[9px]">
                        <span className="font-mono text-indigo-400 font-bold">#{idx + 1}</span>
                        <span className="uppercase font-extrabold text-slate-400">
                          {item.type === "cover" ? "Carátula" : "Corte"}
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-white truncate">{item.title}</h4>

                      <div className="flex items-center justify-between pt-1 border-t border-white/5 gap-1">
                        {item.type === "cover" ? (
                          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                            <select
                              value={item.duration || 4}
                              onChange={(e) => handleUpdateCoverDuration(item.id, Number(e.target.value))}
                              className="bg-slate-900 border border-white/10 text-emerald-400 font-bold text-[9px] rounded px-1 py-0.5"
                            >
                              {[2, 3, 4, 5, 6, 8, 10].map((dur) => (
                                <option key={dur} value={dur}>
                                  {dur}s
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <span className="text-[9px] text-slate-400 font-mono">
                            {secondsToMMSS(getEffectiveMatchTime(item.start || 0))} -{" "}
                            {secondsToMMSS(getEffectiveMatchTime(item.end || 0))}
                          </span>
                        )}

                        <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => handleMoveMontageItem(idx, -1)}
                            disabled={idx === 0}
                            className="p-0.5 text-slate-400 hover:text-white disabled:opacity-25 cursor-pointer"
                            title="Mover a la izquierda"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveMontageItem(idx, 1)}
                            disabled={idx === montageItems.length - 1}
                            className="p-0.5 text-slate-400 hover:text-white disabled:opacity-25 cursor-pointer"
                            title="Mover a la derecha"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteMontageItem(item.id)}
                            className="text-slate-500 hover:text-rose-400 p-0.5 cursor-pointer"
                            title="Quitar del montaje"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Right Sidebar: Clip Library Bank */}
          <div className="space-y-3">
            <div className="bg-slate-900/90 border border-white/10 rounded-xl p-3.5 space-y-3 shadow-sm">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <div className="flex items-center gap-1.5">
                  <Archive className="h-4 w-4 text-indigo-400" />
                  <h3 className="text-xs font-black uppercase text-white">Librería de Cortes</h3>
                </div>
                <span className="bg-indigo-600/30 text-indigo-300 text-[10px] font-black px-2 py-0.5 rounded-full border border-indigo-500/30">
                  {filteredStep3Clips.length}
                </span>
              </div>

              <div className="space-y-2 bg-slate-950 p-2.5 rounded-xl border border-white/5">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[8px] font-bold text-slate-400 uppercase block mb-0.5">
                      Acción
                    </label>
                    <select
                      value={step3FilterCategory}
                      onChange={(e) => setStep3FilterCategory(e.target.value)}
                      className="w-full bg-slate-900 border border-white/10 text-white text-[10px] font-bold px-1.5 py-1 rounded"
                    >
                      <option value="Todos">Todas</option>
                      {DEFAULT_ACTION_TYPES.map((a) => (
                        <option key={a.name} value={a.name}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[8px] font-bold text-slate-400 uppercase block mb-0.5">
                      Descriptor
                    </label>
                    <select
                      value={step3FilterDescriptor}
                      onChange={(e) => setStep3FilterDescriptor(e.target.value)}
                      className="w-full bg-slate-900 border border-white/10 text-white text-[10px] font-bold px-1.5 py-1 rounded"
                    >
                      <option value="Todos">Todos</option>
                      {DEFAULT_DESCRIPTORS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[8px] font-bold text-slate-400 uppercase block mb-0.5">
                    Ordenación
                  </label>
                  <select
                    value={step3SortMode}
                    onChange={(e) => setStep3SortMode(e.target.value as any)}
                    className="w-full bg-slate-900 border border-white/10 text-indigo-300 text-[10px] font-bold px-1.5 py-1 rounded"
                  >
                    <option value="chrono">Cronológico (Minuto de Juego)</option>
                    <option value="category">Por Tipología (Categoría)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {filteredStep3Clips.length === 0 && (
                  <p className="text-[11px] text-slate-500 italic text-center py-4">
                    No hay cortes que coincidan con el filtro.
                  </p>
                )}
                {filteredStep3Clips.map((clip) => {
                  const effStart = getEffectiveMatchTime(clip.start);
                  const effEnd = getEffectiveMatchTime(clip.end);
                  const isInMontage = montageItems.some((i) => i.clipId === clip.id);

                  return (
                    <div
                      key={clip.id}
                      className="p-2.5 bg-slate-950 border border-white/5 hover:border-indigo-500/40 rounded-xl space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white truncate max-w-[140px]">
                          {clip.title}
                        </span>
                        <span className="bg-slate-900 border border-white/10 text-emerald-400 font-mono text-[9px] px-1.5 py-0.5 rounded font-bold shrink-0">
                          {secondsToMMSS(effStart)} - {secondsToMMSS(effEnd)}
                        </span>
                      </div>

                      {clip.descriptors && clip.descriptors.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {clip.descriptors.map((desc, idx) => (
                            <span
                              key={idx}
                              className="bg-emerald-500/20 text-emerald-300 text-[8px] font-extrabold px-1.5 py-0.2 rounded"
                            >
                              {desc}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-1 border-t border-white/5">
                        <span className="text-[9px] text-slate-400 font-bold">{clip.category}</span>
                        <button
                          type="button"
                          onClick={() => handleAddSingleClipToMontage(clip)}
                          className={`px-2.5 py-1 rounded-lg text-[9px] font-black uppercase flex items-center gap-1 cursor-pointer transition-all ${
                            isInMontage
                              ? "bg-emerald-600/30 text-emerald-300 border border-emerald-500/30"
                              : "bg-indigo-600 hover:bg-indigo-500 text-white shadow"
                          }`}
                        >
                          <Plus className="h-3 w-3" />
                          <span>{isInMontage ? "Añadido (+1)" : "Añadir"}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── PRE-EXPORT MODAL ── */}
      {showPreExportModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-indigo-500/30 rounded-2xl p-6 max-w-lg w-full space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Tv className="h-5 w-5 text-emerald-400" />
                <h3 className="text-sm font-black text-white uppercase tracking-wider">
                  Configurar Exportación de Vídeo
                </h3>
              </div>
              <button
                onClick={() => setShowPreExportModal(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="bg-slate-950 p-4 rounded-xl border border-white/5 space-y-3 text-xs text-slate-300">
              <div className="flex justify-between">
                <span>Elementos a compilar:</span>
                <strong className="text-white">{montageItems.length} (Carátulas + Cortes)</strong>
              </div>
              <div className="flex items-center justify-between">
                <span>Resolución Final:</span>
                <select
                  value={exportResolution}
                  onChange={(e) => setExportResolution(e.target.value as "1080p" | "720p")}
                  className="bg-slate-900 border border-white/10 text-indigo-300 font-bold text-xs rounded-lg px-2 py-1"
                >
                  <option value="1080p">1080p Full HD (1920×1080)</option>
                  <option value="720p">720p HD (1280×720 — más rápido)</option>
                </select>
              </div>
              <div className="flex justify-between">
                <span>Fecha del Partido:</span>
                <strong className="text-emerald-400 font-mono">{formattedMatchDate}</strong>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-white/5">
                <span>Audio original del vídeo:</span>
                <button
                  type="button"
                  onClick={() => setExportIncludeSound(!exportIncludeSound)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-black uppercase flex items-center gap-1.5 cursor-pointer border ${
                    exportIncludeSound
                      ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-300"
                      : "bg-slate-900 border-white/10 text-slate-400"
                  }`}
                >
                  {exportIncludeSound ? (
                    <>
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>Audio ON</span>
                    </>
                  ) : (
                    <>
                      <VolumeX className="h-3.5 w-3.5" />
                      <span>Silenciado</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {!activeVideoUrl && montageItems.some((i) => i.type === "clip") && (
              <div className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
                No tienes ningún archivo de vídeo vinculado en este navegador. Los cortes de vídeo se omitirán si continúas.
              </div>
            )}

            <p className="text-[11px] text-slate-400 leading-relaxed">
              El navegador renderizará en tiempo real el montaje incluyendo carátulas, marcador real, anotaciones de pizarra y fecha. Mantén esta pestaña abierta hasta que finalice la descarga.
            </p>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowPreExportModal(false)}
                className="flex-1 bg-slate-950 hover:bg-slate-800 text-slate-300 font-bold text-xs uppercase py-2.5 rounded-xl border border-white/10 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmExportFinalVideo}
                className="flex-1 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs uppercase py-2.5 rounded-xl shadow cursor-pointer text-center"
              >
                Confirmar y Exportar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── LIVE EXPORT PROGRESS OVERLAY ── */}
      {exportingMp4 && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-emerald-500/30 rounded-2xl p-6 max-w-md w-full space-y-4 shadow-2xl text-center">
            <div className="h-10 w-10 mx-auto border-4 border-emerald-400 border-t-transparent rounded-full animate-spin" />
            <div className="space-y-1">
              <h3 className="text-sm font-black uppercase text-white tracking-wider">
                Renderizando Vídeo ({exportProgress}%)
              </h3>
              <p className="text-xs text-slate-300">{exportMessage}</p>
            </div>
            <div className="w-full h-2.5 bg-slate-950 rounded-full overflow-hidden border border-white/10">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, exportProgress))}%` }}
              />
            </div>
            <p className="text-[10px] text-slate-500">
              No cierres ni minimices esta pestaña mientras se compila el montaje.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
