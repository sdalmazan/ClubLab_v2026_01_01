"use client";

import type { VideoMontage, VideoClip, VideoAnnotation } from "./types";

export interface MatchGoalMarker {
  minute: number;
  team: "home" | "away";
}

export interface ExportOptions {
  includeSound: boolean;
  resolution: "1080p" | "720p";
  clubLogoUrl?: string;
  homeTeamName?: string;
  awayTeamName?: string;
  homeScore?: number;
  awayScore?: number;
  halves?: [number, number][];
  matchGoals?: MatchGoalMarker[];
  matchDate?: string;
  isRivalAnalysis?: boolean;
  rivalTeamName?: string;
  seasonName?: string;
}

function getTeamAcronym(name?: string): string {
  if (!name) return "EQP";
  const stopWords = new Set(["de", "del", "la", "las", "los", "el", "en", "a", "y"]);
  const clean = name.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑ\s]/g, " ").trim();
  const words = clean.split(/\s+/).filter((w) => w.length > 0 && !stopWords.has(w.toLowerCase()));

  if (words.length === 0) return name.substring(0, 3).toUpperCase();
  if (words.length === 1) return words[0].substring(0, 4).toUpperCase();
  return words.map((w) => w[0].toUpperCase()).join("").slice(0, 5);
}

function secondsToMMSS(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

function computeEffectiveSeconds(realSec: number, halves?: [number, number][]): number {
  if (!halves || halves.length === 0) return Math.max(0, realSec);
  const [t1Start, t1End] = halves[0];
  const dur1 = Math.max(0, t1End - t1Start);
  if (realSec < t1Start) return 0;
  if (realSec <= t1End) return realSec - t1Start;
  if (halves.length >= 2) {
    const [t2Start, t2End] = halves[1];
    const dur2 = Math.max(0, t2End - t2Start);
    if (realSec < t2Start) return dur1;
    if (realSec <= t2End) return dur1 + (realSec - t2Start);
    return dur1 + dur2;
  }
  return dur1;
}

function computeScoreAtMinute(
  effMinutes: number,
  matchGoals?: MatchGoalMarker[],
  fallbackHome?: number,
  fallbackAway?: number
): { home: number; away: number } {
  if (matchGoals && matchGoals.length > 0) {
    let home = 0;
    let away = 0;
    for (const g of matchGoals) {
      if (g.minute <= effMinutes) {
        if (g.team === "home") home++;
        else away++;
      }
    }
    return { home, away };
  }
  return {
    home: typeof fallbackHome === "number" && fallbackHome >= 0 ? fallbackHome : 0,
    away: typeof fallbackAway === "number" && fallbackAway >= 0 ? fallbackAway : 0,
  };
}

function getInterpolatedPoints(ann: VideoAnnotation, t: number): { x: number; y: number }[] {
  if (!ann.isTracking || !ann.keyframes || ann.keyframes.length === 0 || ann.points.length === 0) {
    return ann.points;
  }
  const sorted = [...ann.keyframes].sort((a, b) => a.time - b.time);
  let targetX = sorted[0].x;
  let targetY = sorted[0].y;
  if (t <= sorted[0].time) {
    targetX = sorted[0].x;
    targetY = sorted[0].y;
  } else if (t >= sorted[sorted.length - 1].time) {
    targetX = sorted[sorted.length - 1].x;
    targetY = sorted[sorted.length - 1].y;
  } else {
    for (let i = 0; i < sorted.length - 1; i++) {
      const k1 = sorted[i];
      const k2 = sorted[i + 1];
      if (t >= k1.time && t <= k2.time) {
        const span = k2.time - k1.time || 1;
        const ratio = (t - k1.time) / span;
        targetX = k1.x + (k2.x - k1.x) * ratio;
        targetY = k1.y + (k2.y - k1.y) * ratio;
        break;
      }
    }
  }
  const dx = targetX - ann.points[0].x;
  const dy = targetY - ann.points[0].y;
  return ann.points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
}

function drawAnnotationsOnCanvas(
  ctx: CanvasRenderingContext2D,
  videoEl: HTMLVideoElement,
  annotations: VideoAnnotation[],
  currentTime: number,
  width: number,
  height: number
) {
  const active = annotations.filter(
    (a) => currentTime >= a.startTime - 0.08 && currentTime <= a.startTime + (a.duration || 0.2) + 0.08
  );
  if (active.length === 0) return;

  const scaleFactor = width / 1280;

  // Spotlight dimming layer first (if any)
  const spotlightAnn = active.find((a) => a.type === "spotlight");
  if (spotlightAnn) {
    const pts = getInterpolatedPoints(spotlightAnn, currentTime);
    if (pts.length > 0) {
      const cx = pts[0].x * width;
      const cy = pts[0].y * height;
      const rX = (spotlightAnn.size || 0.08) * width;
      const aspect = spotlightAnn.aspect !== undefined ? spotlightAnn.aspect : 1.0;
      const rY = rX * aspect;
      ctx.save();
      ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.ellipse(cx, cy, rX, rY, 0, 0, Math.PI * 2, true);
      ctx.fill("evenodd");
      ctx.restore();
    }
  }

  for (const ann of active) {
    const pts = getInterpolatedPoints(ann, currentTime);
    if (!pts || pts.length === 0) continue;

    ctx.save();
    ctx.strokeStyle = ann.color || "#ef4444";
    ctx.fillStyle = ann.color || "#ef4444";
    ctx.lineWidth = (ann.lineWidth || 3) * scaleFactor;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (ann.type === "pencil" && pts.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x * width, pts[0].y * height);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x * width, pts[i].y * height);
      }
      ctx.stroke();
    } else if (ann.type === "arrow" && pts.length >= 2) {
      const p1 = { x: pts[0].x * width, y: pts[0].y * height };
      const p2 = { x: pts[1].x * width, y: pts[1].y * height };
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      const headLen = 14 * scaleFactor;
      ctx.beginPath();
      ctx.moveTo(p2.x, p2.y);
      ctx.lineTo(p2.x - headLen * Math.cos(angle - Math.PI / 6), p2.y - headLen * Math.sin(angle - Math.PI / 6));
      ctx.lineTo(p2.x - headLen * Math.cos(angle + Math.PI / 6), p2.y - headLen * Math.sin(angle + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
    } else if (ann.type === "circle") {
      const cx = pts[0].x * width;
      const cy = pts[0].y * height;
      const rX = (ann.size || 0.06) * width;
      const rY = rX * 0.45;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rX, rY, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = `${ann.color || "#ef4444"}25`;
      ctx.fill();
    } else if (ann.type === "link" && pts.length >= 2) {
      ctx.setLineDash([8 * scaleFactor, 8 * scaleFactor]);
      ctx.beginPath();
      ctx.moveTo(pts[0].x * width, pts[0].y * height);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x * width, pts[i].y * height);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      for (const p of pts) {
        ctx.beginPath();
        ctx.arc(p.x * width, p.y * height, 5 * scaleFactor, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (ann.type === "offside" && pts.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x * width, pts[0].y * height);
      ctx.lineTo(pts[1].x * width, pts[1].y * height);
      ctx.stroke();
      ctx.fillStyle = `${ann.color || "#ef4444"}18`;
      ctx.beginPath();
      ctx.moveTo(pts[0].x * width, pts[0].y * height);
      ctx.lineTo(pts[1].x * width, pts[1].y * height);
      ctx.lineTo(pts[1].x * width, height);
      ctx.lineTo(pts[0].x * width, height);
      ctx.closePath();
      ctx.fill();
    } else if (ann.type === "text") {
      const cx = pts[0].x * width;
      const cy = pts[0].y * height;
      const textVal = ann.text || "Nota Táctica";
      const fontSize = (ann.fontSize || 16) * scaleFactor;
      ctx.font = `bold ${fontSize}px sans-serif`;
      ctx.textBaseline = "middle";
      const tw = ctx.measureText(textVal).width;
      const pad = 10 * scaleFactor;
      const boxW = tw + pad * 2;
      const boxH = fontSize + pad * 2;
      ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
      ctx.strokeStyle = ann.color || "#ef4444";
      ctx.lineWidth = 2 * scaleFactor;
      ctx.beginPath();
      ctx.roundRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH, 8 * scaleFactor);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.fillText(textVal, cx, cy);
    } else if (ann.type === "header") {
      const bannerH = height * 0.085;
      ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
      ctx.fillRect(0, 0, width, bannerH);
      ctx.fillStyle = "#ffffff";
      ctx.font = `bold ${height * 0.028}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(ann.text || "ANÁLISIS TÁCTICO", width / 2, bannerH / 2);
    } else if (ann.type === "sticker") {
      const cx = pts[0].x * width;
      const cy = pts[0].y * height;
      let icon = "⚽";
      if (ann.stickerType === "cone") icon = "📐";
      else if (ann.stickerType === "card_yellow") icon = "🟨";
      else if (ann.stickerType === "card_red") icon = "🟥";
      else if (ann.stickerType === "shield") icon = "🛡️";
      ctx.font = `${width * 0.05}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(icon, cx, cy);
    } else if (ann.type === "spotlight") {
      const cx = pts[0].x * width;
      const cy = pts[0].y * height;
      const rX = (ann.size || 0.08) * width;
      const aspect = spotlightAnn?.aspect !== undefined ? spotlightAnn.aspect : 1.0;
      const rY = rX * aspect;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
      ctx.setLineDash([6 * scaleFactor, 6 * scaleFactor]);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rX, rY, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (ann.type === "magnifier" && videoEl.videoWidth > 0) {
      const cx = pts[0].x * width;
      const cy = pts[0].y * height;
      const r = (ann.size || 0.08) * width;
      const zoom = ann.zoom || 2.0;
      const sourceW = (r * 2) / zoom * (videoEl.videoWidth / width);
      const sourceH = (r * 2) / zoom * (videoEl.videoHeight / height);
      const sourceX = Math.max(0, Math.min(videoEl.videoWidth - sourceW, pts[0].x * videoEl.videoWidth - sourceW / 2));
      const sourceY = Math.max(0, Math.min(videoEl.videoHeight - sourceH, pts[0].y * videoEl.videoHeight - sourceH / 2));
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(videoEl, sourceX, sourceY, sourceW, sourceH, cx - r, cy - r, r * 2, r * 2);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }
}

async function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    try {
      const img = new Image();
      if (!src.startsWith("data:") && !src.startsWith("blob:")) {
        img.crossOrigin = "anonymous";
      }
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    } catch {
      resolve(null);
    }
  });
}

function drawCoverImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, w: number, h: number) {
  const imgRatio = img.width / img.height;
  const canvasRatio = w / h;
  let drawW = w;
  let drawH = h;
  let offsetX = 0;
  let offsetY = 0;
  if (imgRatio > canvasRatio) {
    drawW = h * imgRatio;
    offsetX = (w - drawW) / 2;
  } else {
    drawH = w / imgRatio;
    offsetY = (h - drawH) / 2;
  }
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
}

/**
 * Client-side video montage compilation engine using Canvas 2D & MediaRecorder API.
 * Compiles cover slides (with optional background image), video clips, whiteboard annotations,
 * broadcast TV scoreboards (with real effective time & score), notes overlays, and audio.
 */
export async function compileAndDownloadMontageMP4(
  montage: VideoMontage,
  allClips: VideoClip[],
  options: ExportOptions,
  onProgress: (pct: number, statusMessage: string) => void
): Promise<void> {
  const width = options.resolution === "1080p" ? 1920 : 1280;
  const height = options.resolution === "1080p" ? 1080 : 720;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("No se pudo inicializar el motor gráfico Canvas 2D.");
  }

  const logoImg = options.clubLogoUrl ? await loadImage(options.clubLogoUrl) : null;

  // Build combined video + optional audio stream
  const canvasStream = canvas.captureStream(30);
  const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

  let audioCtx: AudioContext | null = null;
  let audioDest: MediaStreamAudioDestinationNode | null = null;
  if (options.includeSound) {
    try {
      const AudioCtxCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtxCtor) {
        audioCtx = new AudioCtxCtor();
        if (audioCtx.state === "suspended") {
          await audioCtx.resume().catch(() => {});
        }
        audioDest = audioCtx.createMediaStreamDestination();
        const audioTracks = audioDest.stream.getAudioTracks();
        if (audioTracks.length > 0) {
          combinedTracks.push(...audioTracks);
        }
      }
    } catch {
      audioCtx = null;
      audioDest = null;
    }
  }

  const stream = new MediaStream(combinedTracks);

  let mimeType = "video/webm;codecs=vp9";
  if (MediaRecorder.isTypeSupported("video/mp4;codecs=h264")) {
    mimeType = "video/mp4;codecs=h264";
  } else if (MediaRecorder.isTypeSupported("video/mp4")) {
    mimeType = "video/mp4";
  } else if (MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")) {
    mimeType = "video/webm;codecs=vp8,opus";
  } else if (MediaRecorder.isTypeSupported("video/webm")) {
    mimeType = "video/webm";
  }

  const recordedChunks: Blob[] = [];
  const mediaRecorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6000000 });

  mediaRecorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      recordedChunks.push(e.data);
    }
  };

  mediaRecorder.start(100);

  const homeAcronym = getTeamAcronym(options.homeTeamName || "LOCAL");
  const awayAcronym = getTeamAcronym(options.awayTeamName || "VISITA");

  const totalItems = montage.items.length;

  try {
    for (let i = 0; i < totalItems; i++) {
      const item = montage.items[i];
      const itemPctStart = Math.floor((i / Math.max(1, totalItems)) * 90);
      onProgress(itemPctStart, `Procesando elemento ${i + 1}/${totalItems}: ${item.title || "Elemento"}`);

      if (item.type === "cover") {
        const bgImg = item.bgImage ? await loadImage(item.bgImage) : null;
        const durationSec = Math.max(1, item.duration || 4);
        const totalFrames = durationSec * 30;

        for (let f = 0; f < totalFrames; f++) {
          ctx.fillStyle = item.bgColor || "#0f172a";
          ctx.fillRect(0, 0, width, height);

          if (bgImg) {
            drawCoverImage(ctx, bgImg, width, height);
            ctx.fillStyle = "rgba(15, 23, 42, 0.58)";
            ctx.fillRect(0, 0, width, height);
          }

          if (item.showBadge !== false && logoImg) {
            const logoSize = height * 0.18;
            ctx.drawImage(logoImg, (width - logoSize) / 2, height * 0.22, logoSize, logoSize);
          }

          ctx.fillStyle = item.textColor || "#ffffff";
          ctx.font = `900 ${height * 0.045}px sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText((item.title || "ANÁLISIS TÁCTICO").toUpperCase(), width / 2, height * 0.52);

          if (item.subtitle) {
            ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
            ctx.font = `600 ${height * 0.025}px sans-serif`;
            ctx.fillText(item.subtitle, width / 2, height * 0.62);
          }

          if (options.matchDate) {
            ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
            ctx.font = `700 ${height * 0.02}px sans-serif`;
            ctx.fillText(options.matchDate, width / 2, height * 0.88);
          }

          const framePct = itemPctStart + Math.floor((f / totalFrames) * (90 / Math.max(1, totalItems)));
          if (f % 15 === 0) onProgress(Math.min(92, framePct), `Renderizando carátula ${i + 1}/${totalItems}...`);

          await new Promise((r) => setTimeout(r, 1000 / 30));
        }
      } else {
        const clipObj = allClips.find((c) => c.id === item.clipId);
        const videoUrl = clipObj?.videoUrl || item.videoUrl;
        if (!videoUrl) {
          onProgress(itemPctStart, `Saltando corte ${i + 1}/${totalItems} (sin vídeo vinculado)...`);
          continue;
        }

        const hiddenVideo = document.createElement("video");
        hiddenVideo.crossOrigin = "anonymous";
        hiddenVideo.src = videoUrl;
        hiddenVideo.muted = !options.includeSound;
        hiddenVideo.playsInline = true;

        let sourceNode: MediaElementAudioSourceNode | null = null;
        if (options.includeSound && audioCtx && audioDest) {
          try {
            sourceNode = audioCtx.createMediaElementSource(hiddenVideo);
            sourceNode.connect(audioDest);
          } catch {
            sourceNode = null;
          }
        }

        await new Promise((resolve) => {
          hiddenVideo.onloadedmetadata = () => resolve(null);
          hiddenVideo.onerror = () => resolve(null);
          setTimeout(resolve, 4000);
        });

        const startTime = item.start ?? clipObj?.start ?? 0;
        const endTime = item.end ?? clipObj?.end ?? Math.min(hiddenVideo.duration || 10, startTime + 10);

        // Seek and wait for frame readiness
        await new Promise((resolve) => {
          const onSeeked = () => {
            hiddenVideo.removeEventListener("seeked", onSeeked);
            resolve(null);
          };
          hiddenVideo.addEventListener("seeked", onSeeked);
          hiddenVideo.currentTime = startTime;
          setTimeout(resolve, 1200);
        });

        try {
          await hiddenVideo.play();
        } catch {
          // If autoplay with sound is blocked, retry muted
          hiddenVideo.muted = true;
          await hiddenVideo.play().catch(() => {});
        }

        const clipSpan = Math.max(0.5, endTime - startTime);
        const clipAnnotations = clipObj?.annotations || [];

        while (!hiddenVideo.paused && !hiddenVideo.ended && hiddenVideo.currentTime < endTime) {
          // 1. Video frame
          ctx.drawImage(hiddenVideo, 0, 0, width, height);

          // 2. Saved whiteboard annotations for this clip
          if (clipAnnotations.length > 0) {
            drawAnnotationsOnCanvas(ctx, hiddenVideo, clipAnnotations, hiddenVideo.currentTime, width, height);
          }

          // 3. Real effective time & live match score
          const effSec = computeEffectiveSeconds(hiddenVideo.currentTime, options.halves);
          const effMin = effSec / 60;
          const liveScore = computeScoreAtMinute(effMin, options.matchGoals, options.homeScore, options.awayScore);

          // 4. Broadcast TV Scoreboard Overlay
          if (item.showScoreboard !== false && clipObj?.scoreboardOverlay?.show !== false) {
            const sbWidth = width * 0.28;
            const sbHeight = height * 0.065;
            const sbX = width * 0.03;
            const sbY = height * 0.04;

            ctx.fillStyle = "#ffffff";
            ctx.beginPath();
            ctx.roundRect(sbX, sbY, sbWidth, sbHeight, 8);
            ctx.fill();
            ctx.strokeStyle = "rgba(0, 0, 0, 0.2)";
            ctx.lineWidth = 2;
            ctx.stroke();

            const scoreBoxWidth = sbHeight;
            ctx.fillStyle = "#0f172a";
            ctx.fillRect(sbX, sbY, scoreBoxWidth, sbHeight);
            ctx.fillRect(sbX + sbWidth - scoreBoxWidth, sbY, scoreBoxWidth, sbHeight);

            ctx.fillStyle = "#ffffff";
            ctx.font = `900 ${height * 0.032}px sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(String(liveScore.home), sbX + scoreBoxWidth / 2, sbY + sbHeight / 2);
            ctx.fillText(String(liveScore.away), sbX + sbWidth - scoreBoxWidth / 2, sbY + sbHeight / 2);

            ctx.fillStyle = "#0f172a";
            ctx.font = `900 ${height * 0.022}px sans-serif`;
            ctx.textAlign = "left";
            ctx.fillText(homeAcronym, sbX + scoreBoxWidth + 12, sbY + sbHeight / 2);
            ctx.textAlign = "right";
            ctx.fillText(awayAcronym, sbX + sbWidth - scoreBoxWidth - 12, sbY + sbHeight / 2);

            // Effective match clock pill
            const clockPillWidth = sbWidth * 0.45;
            const clockPillHeight = sbHeight * 0.62;
            const clockX = sbX;
            const clockY = sbY + sbHeight + 4;
            ctx.fillStyle = "#ffffff";
            ctx.beginPath();
            ctx.roundRect(clockX, clockY, clockPillWidth, clockPillHeight, 6);
            ctx.fill();
            ctx.strokeStyle = "rgba(0,0,0,0.15)";
            ctx.stroke();

            ctx.fillStyle = "#1e3a8a";
            ctx.font = `900 ${height * 0.021}px sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(secondsToMMSS(effSec), clockX + clockPillWidth / 2, clockY + clockPillHeight / 2);
          }

          // 5. Match Date Badge
          if (options.matchDate) {
            const dateWidth = width * 0.14;
            const dateHeight = height * 0.04;
            const dateX = width * 0.03;
            const dateY = height * 0.92;
            ctx.fillStyle = "rgba(15, 23, 42, 0.75)";
            ctx.beginPath();
            ctx.roundRect(dateX, dateY, dateWidth, dateHeight, 6);
            ctx.fill();
            ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
            ctx.font = `700 ${height * 0.016}px sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(options.matchDate, dateX + dateWidth / 2, dateY + dateHeight / 2);
          }

          // 6. Action Notes Overlay
          const notesObj = item.notesOverlay || clipObj?.notesOverlay;
          if (notesObj?.showInVideo && notesObj.text) {
            ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
            const noteWidth = width * 0.55;
            const noteHeight = height * 0.07;

            let nX = (width - noteWidth) / 2;
            let nY = height * 0.88;
            if (notesObj.position === "top") nY = height * 0.06;
            else if (notesObj.position === "center") nY = (height - noteHeight) / 2;
            else if (notesObj.position === "left") {
              nX = width * 0.04;
              nY = height * 0.4;
            } else if (notesObj.position === "right") {
              nX = width * 0.41;
              nY = height * 0.4;
            }

            ctx.beginPath();
            ctx.roundRect(nX, nY, noteWidth, noteHeight, 8);
            ctx.fill();
            ctx.strokeStyle = "rgba(250, 204, 21, 0.4)";
            ctx.lineWidth = 1.5;
            ctx.stroke();

            ctx.fillStyle = "#facc15";
            ctx.font = `800 ${height * 0.022}px sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(notesObj.text, nX + noteWidth / 2, nY + noteHeight / 2);
          }

          const relProgress = Math.min(1, Math.max(0, (hiddenVideo.currentTime - startTime) / clipSpan));
          const overallPct = Math.min(94, itemPctStart + Math.floor(relProgress * (90 / Math.max(1, totalItems))));
          onProgress(overallPct, `Renderizando corte ${i + 1}/${totalItems}: ${item.title || ""}`);

          await new Promise((r) => setTimeout(r, 1000 / 30));
        }

        hiddenVideo.pause();
        if (sourceNode) {
          try {
            sourceNode.disconnect();
          } catch {}
        }
        hiddenVideo.removeAttribute("src");
        hiddenVideo.load();
      }
    }

    onProgress(97, "Finalizando codificación del archivo...");
    mediaRecorder.stop();

    await new Promise((res) => {
      mediaRecorder.onstop = () => res(null);
    });
  } finally {
    if (audioCtx) {
      await audioCtx.close().catch(() => {});
    }
  }

  const blob = new Blob(recordedChunks, { type: mimeType });
  const downloadUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = downloadUrl;
  const extension = mimeType.includes("mp4") ? "mp4" : "webm";

  if (options.isRivalAnalysis) {
    const rival = options.rivalTeamName || options.awayTeamName || "Rival";
    const seasonClean = (options.seasonName || "2026-2027").replace(/\//g, "-");
    const today = new Date();
    const dd = String(today.getDate()).padStart(2, "0");
    const mm = String(today.getMonth() + 1).padStart(2, "0");
    const yyyy = today.getFullYear();
    a.download = `Análisis ${rival}_${seasonClean}_${dd}${mm}${yyyy}.${extension}`;
  } else {
    const rawDateStr = (options.matchDate || "").replace(/[^0-9]/g, "");
    const home = options.homeTeamName || "Equipo1";
    const away = options.awayTeamName || "Equipo2";
    a.download = `Análisis ${home} vs ${away}_${rawDateStr}.${extension}`;
  }
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(downloadUrl), 60_000);

  onProgress(100, "¡Vídeo descargado con éxito!");
}
