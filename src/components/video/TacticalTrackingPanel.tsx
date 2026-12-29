"use client";

import React, { useMemo, useRef, useState } from "react";
import type {
  TrackingPlayerMapping,
  VideoTrackingAnalysis,
  VideoTrackingFrame,
  VideoItem,
} from "@/lib/clublab/types";
import { Upload, Download, Copy, Check, Activity, Users, Terminal } from "lucide-react";

interface LineupEntry {
  team_name: string;
  shirt_number: number | null;
  player_name: string;
  is_starter: boolean;
  substituted_in_min: number | null;
  substituted_out_min: number | null;
}

interface TacticalTrackingPanelProps {
  matchId: string;
  homeTeam: string;
  awayTeam: string;
  videoFilename: string;
  halves: [number, number][];
  currentTime: number;
  matchLineups: LineupEntry[];
  activeVideo: VideoItem;
  onTrackingChange: (tracking: VideoTrackingAnalysis) => void;
  onSaveRequested: () => void;
  onImportFullPackage?: (pkg: any) => void;
}

function findClosestFrame(
  frames: VideoTrackingFrame[],
  t: number
): { frame: VideoTrackingFrame | null; index: number } {
  if (!frames || frames.length === 0) return { frame: null, index: -1 };
  let lo = 0;
  let hi = frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t < t) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(frames[lo - 1].t - t) < Math.abs(frames[lo].t - t)) {
    return { frame: frames[lo - 1], index: lo - 1 };
  }
  return { frame: frames[lo], index: lo };
}

export function TacticalTrackingPanel({
  matchId,
  homeTeam,
  awayTeam,
  videoFilename,
  halves,
  currentTime,
  matchLineups,
  activeVideo,
  onTrackingChange,
  onSaveRequested,
  onImportFullPackage,
}: TacticalTrackingPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [showMapping, setShowMapping] = useState(false);

  const tracking = activeVideo.tracking || null;

  const homeLineup = useMemo(
    () => matchLineups.filter((l) => l.team_name === homeTeam),
    [matchLineups, homeTeam]
  );
  const awayLineup = useMemo(
    () => matchLineups.filter((l) => l.team_name === awayTeam),
    [matchLineups, awayTeam]
  );

  const mappingByTrackId = useMemo(() => {
    const map = new Map<number, TrackingPlayerMapping>();
    for (const m of tracking?.playerMappings || []) {
      map.set(m.trackId, m);
    }
    return map;
  }, [tracking?.playerMappings]);

  const { frame: currentFrame, index: currentFrameIdx } = useMemo(() => {
    return findClosestFrame(tracking?.frames || [], currentTime);
  }, [tracking?.frames, currentTime]);

  const ballTrail = useMemo(() => {
    if (!tracking?.frames || currentFrameIdx < 0) return [];
    const start = Math.max(0, currentFrameIdx - 12);
    const pts: Array<{ x: number; y: number }> = [];
    for (let i = start; i <= currentFrameIdx; i++) {
      const b = tracking.frames[i]?.ball;
      if (b) pts.push({ x: b.x, y: b.y });
    }
    return pts;
  }, [tracking?.frames, currentFrameIdx]);

  const halvesArg = useMemo(() => {
    return (halves || [])
      .filter((h) => Array.isArray(h) && h.length === 2 && h[1] > h[0])
      .map((h) => `${h[0].toFixed(2)}:${h[1].toFixed(2)}`)
      .join(",");
  }, [halves]);

  const cliCommand = useMemo(() => {
    const safeFile = videoFilename || "partido.mp4";
    const halvesFlag = halvesArg ? ` --halves "${halvesArg}"` : "";
    return `scripts\\cv-local-agent\\.venv\\Scripts\\python scripts\\cv-local-agent\\analyze_match.py --video "${safeFile}" --match-id "${matchId}"${halvesFlag} --sample-fps 3 --output "scripts\\cv-local-agent\\output\\tracking_${matchId.slice(0, 8)}.json"`;
  }, [videoFilename, matchId, halvesArg]);

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(cliCommand);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 2500);
    } catch {}
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);

      // Accept either a standalone tracking v1.0 JSON or a full replicable ClubLab analysis package
      const trackingPayload: VideoTrackingAnalysis | null =
        parsed?.version === "1.0" && Array.isArray(parsed?.frames)
          ? parsed
          : parsed?.tracking?.version === "1.0" && Array.isArray(parsed?.tracking?.frames)
          ? parsed.tracking
          : null;

      if (!trackingPayload) {
        setStatusMsg("JSON no válido: se espera un tracking v1.0 con array frames[].");
        return;
      }

      if (parsed?.clublabPackage === true && onImportFullPackage) {
        onImportFullPackage(parsed);
      }
      onTrackingChange(trackingPayload);
      setStatusMsg(
        `Tracking importado: ${trackingPayload.frames.length} frames · ${trackingPayload.playerMappings.length} tracks. Pulsa Guardar para persistir en BD.`
      );
    } catch (err: any) {
      setStatusMsg(`Error leyendo JSON: ${err?.message || "formato inválido"}`);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleExportPackage = () => {
    const pkg = {
      clublabPackage: true,
      exportedAt: new Date().toISOString(),
      matchId,
      homeTeam,
      awayTeam,
      videoFilename: videoFilename || activeVideo.title,
      halves,
      clips: activeVideo.clips || [],
      tracking: activeVideo.tracking || null,
    };
    const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `clublab-analysis-${matchId.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleMapPlayer = (trackId: number, value: string) => {
    if (!tracking) return;
    const nextMappings = tracking.playerMappings.map((m) => {
      if (m.trackId !== trackId) return m;
      if (!value) {
        return { ...m, shirtNumber: null, playerName: `Track #${trackId}` };
      }
      const [teamSide, shirtStr, ...nameParts] = value.split("|");
      const name = nameParts.join("|");
      const shirtNumber = shirtStr ? Number(shirtStr) : null;
      return {
        ...m,
        team: (teamSide === "away" ? "away" : teamSide === "referee" ? "referee" : "home") as
          | "home"
          | "away"
          | "referee",
        shirtNumber: Number.isFinite(shirtNumber) ? shirtNumber : null,
        playerName: name || `Track #${trackId}`,
      };
    });
    onTrackingChange({ ...tracking, playerMappings: nextMappings });
  };

  const pitchL = tracking?.pitchDimensions?.lengthM || 105;
  const pitchW = tracking?.pitchDimensions?.widthM || 68;
  const ballState = currentFrame?.ball?.state || "paused";
  const ballStateLabel =
    ballState === "home"
      ? homeTeam
      : ballState === "away"
      ? awayTeam
      : ballState === "contested"
      ? "Balón dividido"
      : "Pausa / sin detección";

  return (
    <div className="rounded-xl border border-white/10 bg-slate-900 p-4 space-y-4">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div>
          <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-white flex items-center gap-2">
            <Activity className="size-4 text-primary" />
            Mapa Táctico 2D & Tracking Local (v1.0)
          </h3>
          <p className="text-[11px] text-slate-400">
            El vídeo se mantiene en local; solo se sincroniza el JSON de tracking y el mapeo de dorsales en Supabase.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportJson}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 hover:bg-primary/20 px-2.5 py-1.5 text-[11px] font-mono font-bold uppercase text-primary transition-colors cursor-pointer"
          >
            <Upload className="size-3.5" /> Importar Tracking JSON
          </button>
          <button
            type="button"
            onClick={handleExportPackage}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-950 hover:bg-slate-800 px-2.5 py-1.5 text-[11px] font-mono font-bold uppercase text-slate-300 transition-colors cursor-pointer"
          >
            <Download className="size-3.5" /> Exportar Código
          </button>
          {tracking && (
            <button
              type="button"
              onClick={() => setShowMapping((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-950 hover:bg-slate-800 px-2.5 py-1.5 text-[11px] font-mono font-bold uppercase text-slate-300 transition-colors cursor-pointer"
            >
              <Users className="size-3.5" /> Dorsales ({tracking.playerMappings.length})
            </button>
          )}
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-[11px] font-mono text-primary">
          {statusMsg}
        </div>
      )}

      {/* CLI Generator for Local CV Agent */}
      <div className="rounded-lg border border-white/10 bg-slate-950 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Terminal className="size-3.5 text-primary" />
            Comando para tu Agente Local Python (respeta las partes ajustadas en Paso 1)
          </span>
          <button
            type="button"
            onClick={handleCopyCommand}
            className="inline-flex items-center gap-1 rounded border border-white/10 bg-slate-900 hover:bg-slate-800 px-2 py-1 text-[10px] font-mono text-slate-200 cursor-pointer"
          >
            {copiedCmd ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />}
            {copiedCmd ? "Copiado" : "Copiar"}
          </button>
        </div>
        <pre className="text-[10px] font-mono text-slate-300 overflow-x-auto whitespace-pre-wrap break-all bg-black/40 rounded p-2 border border-white/5">
          {cliCommand}
        </pre>
      </div>

      {tracking ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* 2D Pitch Map SVG */}
          <div className="lg:col-span-7 rounded-lg border border-white/10 bg-[#0d261a] p-2.5 space-y-2">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-300">
              <span>{currentFrame ? `t = ${currentFrame.t.toFixed(2)}s` : "Sin frame"}</span>
              <span>{pitchL}×{pitchW} m · {tracking.sampleFps} Hz</span>
            </div>
            <svg viewBox={`0 0 ${pitchL} ${pitchW}`} className="w-full h-auto rounded border border-emerald-500/20 bg-[#103322]">
              {/* Pitch markings */}
              <rect x={0} y={0} width={pitchL} height={pitchW} fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth={0.4} />
              <line x1={pitchL / 2} y1={0} x2={pitchL / 2} y2={pitchW} stroke="rgba(255,255,255,0.28)" strokeWidth={0.4} />
              <circle cx={pitchL / 2} cy={pitchW / 2} r={9.15} fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth={0.4} />
              <rect x={0} y={(pitchW - 40.3) / 2} width={16.5} height={40.3} fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth={0.4} />
              <rect x={pitchL - 16.5} y={(pitchW - 40.3) / 2} width={16.5} height={40.3} fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth={0.4} />
              <rect x={0} y={(pitchW - 18.3) / 2} width={5.5} height={18.3} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth={0.35} />
              <rect x={pitchL - 5.5} y={(pitchW - 18.3) / 2} width={5.5} height={18.3} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth={0.35} />

              {/* Ball trail */}
              {ballTrail.length >= 2 && (
                <polyline
                  points={ballTrail.map((p) => `${p.x},${p.y}`).join(" ")}
                  fill="none"
                  stroke="#facc15"
                  strokeOpacity={0.55}
                  strokeWidth={0.45}
                />
              )}

              {/* Players */}
              {(currentFrame?.players || []).map((p) => {
                const mapped = mappingByTrackId.get(p.id);
                const team = mapped?.team || p.team;
                const label = mapped?.shirtNumber ?? p.shirtNumber ?? p.id;
                const fill =
                  team === "home"
                    ? tracking.teamColors?.home || "#ef4444"
                    : team === "away"
                    ? tracking.teamColors?.away || "#f8fafc"
                    : "#22c55e";
                const textColor = team === "away" ? "#0f172a" : "#ffffff";
                return (
                  <g key={p.id}>
                    <circle cx={p.x} cy={p.y} r={1.85} fill={fill} stroke="#0f172a" strokeWidth={0.35}>
                      <title>{`${mapped?.playerName || `Track #${p.id}`} (#${label})`}</title>
                    </circle>
                    <text
                      x={p.x}
                      y={p.y + 0.6}
                      fontSize={1.55}
                      fontWeight={700}
                      fill={textColor}
                      textAnchor="middle"
                      className="font-mono select-none"
                    >
                      {label}
                    </text>
                  </g>
                );
              })}

              {/* Ball */}
              {currentFrame?.ball && (
                <circle
                  cx={currentFrame.ball.x}
                  cy={currentFrame.ball.y}
                  r={1.0}
                  fill="#facc15"
                  stroke="#0f172a"
                  strokeWidth={0.35}
                />
              )}
            </svg>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-300 pt-1">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full inline-block border border-white/20" style={{ backgroundColor: tracking.teamColors?.home || "#ef4444" }} />
                  {homeTeam}
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full inline-block border border-black/30" style={{ backgroundColor: tracking.teamColors?.away || "#f8fafc" }} />
                  {awayTeam}
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-yellow-400 inline-block" /> Balón
                </span>
              </div>
              <span className="text-slate-400">Estimaciones CV</span>
            </div>
          </div>

          {/* Live Summary Stats */}
          <div className="lg:col-span-5 space-y-3">
            <div className="rounded-lg border border-white/10 bg-slate-950 p-3 space-y-2">
              <div className="flex items-center justify-between text-[10px] font-mono uppercase text-slate-400">
                <span>Posesión Estimada</span>
                <span>{tracking.frames.length} frames</span>
              </div>
              <div className="flex items-baseline justify-between font-mono tabular-nums">
                <span className="text-xl font-black text-white">{tracking.summary.possessionPct.home}%</span>
                <span className="text-xl font-black text-slate-300">{tracking.summary.possessionPct.away}%</span>
              </div>
              <div className="flex h-2 w-full overflow-hidden rounded bg-slate-800">
                <div style={{ width: `${tracking.summary.possessionPct.home}%`, backgroundColor: tracking.teamColors?.home || "var(--primary)" }} />
                <div style={{ width: `${tracking.summary.possessionPct.away}%`, backgroundColor: tracking.teamColors?.away || "#cbd5e1" }} />
              </div>
              <div className="flex justify-between text-[10px] font-mono tabular-nums text-slate-500">
                <span>{tracking.summary.possessionSec.home}s</span>
                <span>Div: {tracking.summary.possessionSec.contested}s</span>
                <span>{tracking.summary.possessionSec.away}s</span>
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-slate-950 p-3">
              <table className="w-full text-[11px] font-mono tabular-nums">
                <thead className="text-[9px] uppercase text-slate-500 border-b border-white/10">
                  <tr>
                    <th className="py-1 text-left">Métrica (est.)</th>
                    <th className="py-1 text-right">Local</th>
                    <th className="py-1 text-right">Rival</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-slate-200">
                  <tr>
                    <td className="py-1.5 font-sans text-slate-400">Pases completados</td>
                    <td className="py-1.5 text-right font-bold">{tracking.summary.passesCompleted.home}</td>
                    <td className="py-1.5 text-right font-bold">{tracking.summary.passesCompleted.away}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 font-sans text-slate-400">Duelos ganados</td>
                    <td className="py-1.5 text-right font-bold">{tracking.summary.duelsWon.home}</td>
                    <td className="py-1.5 text-right font-bold">{tracking.summary.duelsWon.away}</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 font-sans text-slate-400">Recuperaciones</td>
                    <td className="py-1.5 text-right font-bold">{tracking.summary.recoveries.home}</td>
                    <td className="py-1.5 text-right font-bold">{tracking.summary.recoveries.away}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="rounded-lg border border-white/10 bg-slate-950 p-3 flex items-center justify-between text-xs">
              <span className="text-[10px] font-mono uppercase text-slate-500">Estado balón</span>
              <span className="font-mono font-bold text-amber-300 truncate max-w-[180px]">
                {ballStateLabel}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-white/10 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
          Todavía no hay tracking 2D cargado para este vídeo. Ejecuta el comando superior en tu PC y pulsa{" "}
          <span className="text-white font-semibold">Importar Tracking JSON</span>.
        </div>
      )}

      {/* Dorsal <-> Track ID Mapping Table */}
      {tracking && showMapping && (
        <div className="rounded-lg border border-white/10 bg-slate-950 p-3 space-y-2.5">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-300">
              Mapeo Inicial Dorsal ↔ Track ID (pre-cargado del acta oficial)
            </span>
            <button
              type="button"
              onClick={onSaveRequested}
              className="rounded border border-primary/40 bg-primary/10 hover:bg-primary/20 px-2.5 py-1 text-[10px] font-mono font-bold uppercase text-primary cursor-pointer"
            >
              Guardar mapeo en BD
            </button>
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-white/5">
            {tracking.playerMappings.slice(0, 24).map((m) => (
              <div key={m.trackId} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                <span className="font-mono text-slate-400 shrink-0 w-24">
                  Track #{m.trackId}
                </span>
                <select
                  value={
                    m.shirtNumber != null
                      ? `${m.team}|${m.shirtNumber}|${m.playerName}`
                      : ""
                  }
                  onChange={(e) => handleMapPlayer(m.trackId, e.target.value)}
                  className="flex-1 rounded border border-white/10 bg-slate-900 px-2 py-1 text-[11px] font-mono text-slate-200 focus:border-primary focus:outline-none"
                >
                  <option value="">Sin asignar ({m.team})</option>
                  <optgroup label={homeTeam}>
                    {homeLineup.map((l) => (
                      <option
                        key={`h-${l.shirt_number}-${l.player_name}`}
                        value={`home|${l.shirt_number ?? ""}|${l.player_name}`}
                      >
                        #{l.shirt_number ?? "-"} {l.player_name}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={awayTeam}>
                    {awayLineup.map((l) => (
                      <option
                        key={`a-${l.shirt_number}-${l.player_name}`}
                        value={`away|${l.shirt_number ?? ""}|${l.player_name}`}
                      >
                        #{l.shirt_number ?? "-"} {l.player_name}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
