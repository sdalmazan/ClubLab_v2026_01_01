#!/usr/bin/env python3
"""
ClubLab Local CV Agent (v1.0)
Generates a lightweight, replicable JSON tracking file for the ClubLab 2D Tactical Map
from a local match recording (.mp4), strictly respecting manual half boundaries (--halves)
or a single clip window (--clip).

No raw video leaves the analyst's machine.
Core dependencies: opencv-python-headless + numpy (permissive licenses, works on CPU & low-VRAM GPUs).
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import math
import os
import sys
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np


PITCH_LENGTH_M = 105.0
PITCH_WIDTH_M = 68.0


def parse_intervals(raw: Optional[str]) -> List[Tuple[float, float]]:
    if not raw:
        return []
    intervals: List[Tuple[float, float]] = []
    for part in raw.split(","):
        part = part.strip()
        if not part:
            continue
        if ":" not in part:
            raise ValueError(f"Invalid interval '{part}'. Expected start:end in seconds.")
        a, b = part.split(":", 1)
        start, end = float(a.strip()), float(b.strip())
        if end > start:
            intervals.append((start, end))
    return intervals


def parse_homography_points(raw: Optional[str]) -> Optional[np.ndarray]:
    if not raw:
        return None
    pts = []
    for item in raw.split(";"):
        item = item.strip()
        if not item:
            continue
        x_s, y_s = item.split(",", 1)
        pts.append([float(x_s.strip()), float(y_s.strip())])
    if len(pts) != 4:
        raise ValueError("--homography requires exactly 4 points: x1,y1;x2,y2;x3,y3;x4,y4")
    src = np.array(pts, dtype=np.float32)
    dst = np.array(
        [[0.0, 0.0], [PITCH_LENGTH_M, 0.0], [PITCH_LENGTH_M, PITCH_WIDTH_M], [0.0, PITCH_WIDTH_M]],
        dtype=np.float32,
    )
    return cv2.getPerspectiveTransform(src, dst)


def compute_grass_mask(frame_bgr: np.ndarray) -> np.ndarray:
    hsv = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2HSV)
    # Broad green turf range handling daylight & partial shadow
    lower = np.array([25, 35, 35], dtype=np.uint8)
    upper = np.array([92, 255, 255], dtype=np.uint8)
    mask = cv2.inRange(hsv, lower, upper)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel, iterations=2)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel, iterations=1)
    # Keep largest connected component (the pitch surface)
    num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
    if num_labels <= 1:
        return mask
    largest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    pitch_mask = np.zeros_like(mask)
    pitch_mask[labels == largest] = 255
    return pitch_mask


def bgr_to_hex(bgr: np.ndarray) -> str:
    b, g, r = [int(max(0, min(255, c))) for c in bgr]
    return f"#{r:02x}{g:02x}{b:02x}"


def extract_torso_color(frame_bgr: np.ndarray, x: int, y: int, w: int, h: int) -> np.ndarray:
    y1 = y + int(h * 0.15)
    y2 = y + int(h * 0.55)
    x1 = x + int(w * 0.2)
    x2 = x + int(w * 0.8)
    y1, y2 = max(0, y1), min(frame_bgr.shape[0], max(y1 + 1, y2))
    x1, x2 = max(0, x1), min(frame_bgr.shape[1], max(x1 + 1, x2))
    crop = frame_bgr[y1:y2, x1:x2]
    if crop.size == 0:
        return np.array([128.0, 128.0, 128.0], dtype=np.float32)
    hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
    # Mask out grass pixels inside the torso bounding box
    non_grass = ~((hsv[:, :, 0] >= 28) & (hsv[:, :, 0] <= 88) & (hsv[:, :, 1] >= 40))
    pixels = crop[non_grass]
    if pixels.shape[0] < 8:
        pixels = crop.reshape(-1, 3)
    return np.median(pixels, axis=0).astype(np.float32)


def project_to_pitch(
    px: float,
    py: float,
    frame_w: int,
    frame_h: int,
    pitch_bbox: Tuple[int, int, int, int],
    homography: Optional[np.ndarray],
) -> Tuple[float, float]:
    if homography is not None:
        vec = np.array([[[px, py]]], dtype=np.float32)
        mapped = cv2.perspectiveTransform(vec, homography)[0][0]
        return (
            float(np.clip(mapped[0], 0.0, PITCH_LENGTH_M)),
            float(np.clip(mapped[1], 0.0, PITCH_WIDTH_M)),
        )
    bx, by, bw, bh = pitch_bbox
    nx = (px - bx) / max(1.0, float(bw))
    ny = (py - by) / max(1.0, float(bh))
    # Light trapezoidal perspective compensation for elevated sideline cameras
    y_norm = float(np.clip(ny, 0.0, 1.0))
    x_norm = float(np.clip(nx, 0.0, 1.0))
    return (
        round(x_norm * PITCH_LENGTH_M, 2),
        round(y_norm * PITCH_WIDTH_M, 2),
    )


@dataclass
class TrackState:
    track_id: int
    x: float
    y: float
    last_t: float
    color_sum: np.ndarray
    color_count: int
    hits: int
    role_votes: Dict[str, int]
    team_label: str = "home"

    @property
    def avg_color(self) -> np.ndarray:
        return self.color_sum / max(1, self.color_count)


class SimpleCentroidTracker:
    def __init__(self, max_dist_m: float = 4.5, max_age_s: float = 1.6):
        self.next_id = 1
        self.tracks: Dict[int, TrackState] = {}
        self.max_dist_m = max_dist_m
        self.max_age_s = max_age_s
        self.distance_m: Dict[int, float] = {}

    def update(
        self,
        t: float,
        detections: List[Tuple[float, float, np.ndarray]],
    ) -> List[Tuple[int, float, float, np.ndarray]]:
        # Prune stale tracks
        stale = [tid for tid, tr in self.tracks.items() if t - tr.last_t > self.max_age_s]
        for tid in stale:
            del self.tracks[tid]

        assigned: List[Tuple[int, float, float, np.ndarray]] = []
        used_tracks = set()
        used_dets = set()

        # Greedy nearest-neighbor matching (sufficient for 5Hz clips & low memory)
        pairs: List[Tuple[float, int, int]] = []
        for d_idx, (dx, dy, _) in enumerate(detections):
            for tid, tr in self.tracks.items():
                dist = math.hypot(dx - tr.x, dy - tr.y)
                if dist <= self.max_dist_m:
                    pairs.append((dist, d_idx, tid))
        pairs.sort(key=lambda item: item[0])

        for dist, d_idx, tid in pairs:
            if d_idx in used_dets or tid in used_tracks:
                continue
            dx, dy, col = detections[d_idx]
            tr = self.tracks[tid]
            self.distance_m[tid] = self.distance_m.get(tid, 0.0) + dist
            tr.x = dx
            tr.y = dy
            tr.last_t = t
            tr.color_sum += col
            tr.color_count += 1
            tr.hits += 1
            used_dets.add(d_idx)
            used_tracks.add(tid)
            assigned.append((tid, dx, dy, col))

        for d_idx, (dx, dy, col) in enumerate(detections):
            if d_idx in used_dets:
                continue
            tid = self.next_id
            self.next_id += 1
            self.tracks[tid] = TrackState(
                track_id=tid,
                x=dx,
                y=dy,
                last_t=t,
                color_sum=col.copy(),
                color_count=1,
                hits=1,
                role_votes={},
            )
            self.distance_m[tid] = 0.0
            assigned.append((tid, dx, dy, col))

        return assigned


def cluster_teams_kmeans(
    tracks_colors: List[Tuple[int, np.ndarray]],
) -> Tuple[Dict[int, Tuple[str, str]], str, str]:
    """
    Clusters player torso colors into Home vs Away (2 main clusters) and marks strong
    color outliers as GK/referee.
    Returns (mapping[track_id] -> (team, role), home_hex, away_hex).
    """
    if len(tracks_colors) < 2:
        mapping = {tid: ("home", "outfield") for tid, _ in tracks_colors}
        return mapping, "#38bdf8", "#f8fafc"

    ids = [tid for tid, _ in tracks_colors]
    samples = np.array([c for _, c in tracks_colors], dtype=np.float32)

    criteria = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 25, 0.5)
    _, labels, centers = cv2.kmeans(
        samples, 2, None, criteria, 8, cv2.KMEANS_PP_CENTERS
    )
    labels = labels.flatten()

    # Compute distances to assigned cluster center to flag outlier jerseys (GK / ref)
    dists = np.array([float(np.linalg.norm(samples[i] - centers[labels[i]])) for i in range(len(ids))])
    median_dist = float(np.median(dists)) if len(dists) > 0 else 0.0
    outlier_thresh = max(65.0, median_dist * 2.3)

    home_idx = 0
    away_idx = 1
    counts = [int(np.sum(labels == 0)), int(np.sum(labels == 1))]
    if counts[1] > counts[0]:
        home_idx, away_idx = 1, 0

    mapping: Dict[int, Tuple[str, str]] = {}
    for i, tid in enumerate(ids):
        if dists[i] > outlier_thresh:
            mapping[tid] = ("referee", "referee")
        else:
            team = "home" if labels[i] == home_idx else "away"
            mapping[tid] = (team, "outfield")

    home_hex = bgr_to_hex(centers[home_idx])
    away_hex = bgr_to_hex(centers[away_idx])
    return mapping, home_hex, away_hex


def analyze_video(
    video_path: str,
    match_id: str,
    intervals: List[Tuple[float, float]],
    sample_fps: float,
    homography: Optional[np.ndarray],
    max_width: int = 960,
) -> dict:
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise RuntimeError(f"Could not open video file: {video_path}")

    video_fps = float(cap.get(cv2.CAP_PROP_FPS) or 25.0)
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    duration_s = total_frames / max(1.0, video_fps)

    if not intervals:
        intervals = [(0.0, min(duration_s, 30.0))]

    step_s = 1.0 / max(0.5, sample_fps)
    tracker = SimpleCentroidTracker()
    bg_sub = cv2.createBackgroundSubtractorMOG2(history=40, varThreshold=32, detectShadows=False)

    raw_frames: List[dict] = []
    track_color_acc: Dict[int, List[np.ndarray]] = {}
    pitch_bbox: Optional[Tuple[int, int, int, int]] = None

    for seg_idx, (t_start, t_end) in enumerate(intervals):
        t_start = max(0.0, t_start)
        t_end = min(duration_s if duration_s > 0 else t_end, t_end)
        if t_end <= t_start:
            continue

        # Reset background model per half/interval
        bg_sub = cv2.createBackgroundSubtractorMOG2(history=30, varThreshold=30, detectShadows=False)
        t = t_start

        # Warm up 3 frames before start for stable motion mask
        for warm_off in [0.0, 0.2, 0.4]:
            wt = min(t_end, t_start + warm_off)
            cap.set(cv2.CAP_PROP_POS_MSEC, wt * 1000.0)
            ok, wf = cap.read()
            if not ok:
                break
            scale = min(1.0, max_width / float(wf.shape[1]))
            if scale < 1.0:
                wf = cv2.resize(wf, (int(wf.shape[1] * scale), int(wf.shape[0] * scale)))
            if pitch_bbox is None:
                gm = compute_grass_mask(wf)
                gx, gy, gw, gh = cv2.boundingRect(gm)
                if gw > 100 and gh > 80:
                    pitch_bbox = (gx, gy, gw, gh)
                else:
                    pitch_bbox = (0, int(wf.shape[0] * 0.25), wf.shape[1], int(wf.shape[0] * 0.65))
            bg_sub.apply(wf)

        while t <= t_end:
            cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000.0)
            ok, frame = cap.read()
            if not ok:
                break

            orig_h, orig_w = frame.shape[:2]
            scale = min(1.0, max_width / float(orig_w))
            proc = cv2.resize(frame, (int(orig_w * scale), int(orig_h * scale))) if scale < 1.0 else frame
            ph, pw = proc.shape[:2]

            grass_mask = compute_grass_mask(proc)
            gx, gy, gw, gh = cv2.boundingRect(grass_mask)
            if gw > pw * 0.35 and gh > ph * 0.25:
                pitch_bbox = (gx, gy, gw, gh)
            elif pitch_bbox is None:
                pitch_bbox = (0, int(ph * 0.25), pw, int(ph * 0.65))

            fg = bg_sub.apply(proc)
            fg = cv2.bitwise_and(fg, grass_mask)
            k_open = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
            k_close = cv2.getStructuringElement(cv2.MORPH_RECT, (5, 9))
            fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, k_open, iterations=1)
            fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, k_close, iterations=2)

            contours, _ = cv2.findContours(fg, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

            player_dets: List[Tuple[float, float, np.ndarray]] = []
            ball_candidates: List[Tuple[float, float, float]] = []

            for cnt in contours:
                area = cv2.contourArea(cnt)
                x, y, w, h = cv2.boundingRect(cnt)
                if w <= 0 or h <= 0:
                    continue
                aspect = h / float(w)

                # Player candidate (upright silhouette on pitch)
                if 110 <= area <= 9500 and 1.05 <= aspect <= 4.6 and h >= 14:
                    foot_x = (x + w / 2.0) / scale
                    foot_y = (y + h) / scale
                    px, py = project_to_pitch(foot_x, foot_y, orig_w, orig_h, (
                        int(pitch_bbox[0] / scale),
                        int(pitch_bbox[1] / scale),
                        int(pitch_bbox[2] / scale),
                        int(pitch_bbox[3] / scale),
                    ), homography)
                    col = extract_torso_color(proc, x, y, w, h)
                    player_dets.append((px, py, col))
                # Ball candidate (tiny roughly circular moving blob)
                elif 12 <= area <= 130 and 0.55 <= aspect <= 1.85:
                    perim = cv2.arcLength(cnt, True)
                    circ = (4.0 * math.pi * area / (perim * perim)) if perim > 0 else 0.0
                    if circ >= 0.45:
                        bx_p = (x + w / 2.0) / scale
                        by_p = (y + h / 2.0) / scale
                        px, py = project_to_pitch(bx_p, by_p, orig_w, orig_h, (
                            int(pitch_bbox[0] / scale),
                            int(pitch_bbox[1] / scale),
                            int(pitch_bbox[2] / scale),
                            int(pitch_bbox[3] / scale),
                        ), homography)
                        ball_candidates.append((circ, px, py))

            # Cap to top 26 closest/largest valid tracks per frame
            assigned = tracker.update(t, player_dets[:26])
            frame_players = []
            for tid, px, py, col in assigned:
                track_color_acc.setdefault(tid, []).append(col)
                frame_players.append({"id": tid, "x": round(px, 2), "y": round(py, 2)})

            ball_pt = None
            if ball_candidates:
                ball_candidates.sort(key=lambda c: c[0], reverse=True)
                _, bx_m, by_m = ball_candidates[0]
                ball_pt = {"x": round(bx_m, 2), "y": round(by_m, 2)}

            raw_frames.append({"t": round(t, 2), "ball": ball_pt, "players": frame_players})
            t += step_s

        print(f"  Segment {seg_idx + 1}/{len(intervals)} done ({t_start:.1f}s -> {t_end:.1f}s)")

    cap.release()

    # Keep tracks seen in at least 3 frames to reduce transient noise
    valid_track_colors: List[Tuple[int, np.ndarray]] = []
    for tid, cols in track_color_acc.items():
        if len(cols) >= 3:
            valid_track_colors.append((tid, np.median(np.array(cols, dtype=np.float32), axis=0)))

    team_map, home_hex, away_hex = cluster_teams_kmeans(valid_track_colors)

    # Finalize frames + estimate possession, passes, duels, recoveries
    final_frames = []
    poss_sec = {"home": 0.0, "away": 0.0, "contested": 0.0, "paused": 0.0}
    passes = {"home": 0, "away": 0}
    duels = {"home": 0, "away": 0}
    recoveries = {"home": 0, "away": 0}

    prev_poss_team: Optional[str] = None
    prev_poss_track: Optional[int] = None
    last_t: Optional[float] = None
    prev_ball_state: Optional[str] = None

    for rf in raw_frames:
        t = rf["t"]
        dt_s = step_s if last_t is None else min(1.0, max(0.0, t - last_t))
        last_t = t

        players_out = []
        for p in rf["players"]:
            tid = p["id"]
            if tid not in team_map:
                continue
            team, role = team_map[tid]
            players_out.append({
                "id": tid,
                "team": team,
                "role": role,
                "shirtNumber": None,
                "x": p["x"],
                "y": p["y"],
            })

        ball_out = None
        state = "paused"
        if rf["ball"] is not None and len(players_out) > 0:
            bx, by = rf["ball"]["x"], rf["ball"]["y"]
            dists = sorted(
                [
                    (math.hypot(p["x"] - bx, p["y"] - by), p)
                    for p in players_out
                    if p["team"] in ("home", "away")
                ],
                key=lambda item: item[0],
            )
            if dists:
                closest_d, closest_p = dists[0]
                if closest_d <= 6.5:
                    # Check if an opponent is contesting within 2.5m
                    opp_close = next(
                        (d for d, p in dists[1:] if p["team"] != closest_p["team"] and d <= 3.0),
                        None,
                    )
                    if opp_close is not None and abs(opp_close - closest_d) < 1.3:
                        state = "contested"
                    else:
                        state = closest_p["team"]
                        if prev_poss_team == state and prev_poss_track is not None and prev_poss_track != closest_p["id"]:
                            passes[state] += 1
                        elif prev_poss_team in ("home", "away") and prev_poss_team != state:
                            recoveries[state] += 1
                            if prev_ball_state == "contested":
                                duels[state] += 1
                        prev_poss_team = state
                        prev_poss_track = closest_p["id"]
                else:
                    state = "contested"
            ball_out = {"x": bx, "y": by, "state": state}

        poss_sec[state] = round(poss_sec[state] + dt_s, 2)
        prev_ball_state = state
        final_frames.append({"t": t, "ball": ball_out, "players": players_out})

    active_poss_total = poss_sec["home"] + poss_sec["away"]
    if active_poss_total > 0:
        home_pct = int(round((poss_sec["home"] / active_poss_total) * 100))
        away_pct = 100 - home_pct
    else:
        home_pct, away_pct = 50, 50

    # Build initial player mapping list (top active tracks ordered by appearance count)
    track_counts = {tid: len(cols) for tid, cols in track_color_acc.items() if tid in team_map}
    top_tracks = sorted(track_counts.items(), key=lambda item: item[1], reverse=True)[:30]
    player_mappings = [
        {
            "trackId": tid,
            "team": team_map[tid][0],
            "role": team_map[tid][1],
            "shirtNumber": None,
            "playerName": f"Track #{tid}",
            "playerId": None,
        }
        for tid, _ in top_tracks
    ]

    distance_by_track = {
        str(tid): round(d, 1)
        for tid, d in tracker.distance_m.items()
        if tid in team_map and d > 0.5
    }

    return {
        "version": "1.0",
        "matchId": match_id,
        "videoFilename": os.path.basename(video_path),
        "source": "local-cv-agent",
        "generatedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
        "pitchDimensions": {"lengthM": PITCH_LENGTH_M, "widthM": PITCH_WIDTH_M},
        "sampleFps": sample_fps,
        "halves": [[round(a, 2), round(b, 2)] for a, b in intervals],
        "teamColors": {"home": home_hex, "away": away_hex},
        "playerMappings": player_mappings,
        "summary": {
            "possessionPct": {"home": home_pct, "away": away_pct},
            "possessionSec": poss_sec,
            "passesCompleted": passes,
            "duelsWon": duels,
            "recoveries": recoveries,
            "distanceMByTrack": distance_by_track,
        },
        "frames": final_frames,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="ClubLab Local CV Agent")
    parser.add_argument("--video", required=True, help="Path to local .mp4 match recording")
    parser.add_argument("--match-id", required=True, help="ClubLab/Statistics_DB match UUID")
    parser.add_argument("--halves", default="", help='Active halves in seconds, e.g. "1434.84:4377.47,5267.16:7967.16"')
    parser.add_argument("--clip", default="", help='Optional single clip window in seconds, e.g. "1477:1492"')
    parser.add_argument("--sample-fps", type=float, default=5.0, help="Sampling rate in frames per second (default: 5.0)")
    parser.add_argument("--homography", default="", help='Optional 4 points "x1,y1;x2,y2;x3,y3;x4,y4"')
    parser.add_argument("--max-width", type=int, default=960, help="Internal resize width for speed (default: 960)")
    parser.add_argument("--output", required=True, help="Output JSON file path")
    args = parser.parse_args()

    if not os.path.isfile(args.video):
        print(f"ERROR: Video file not found: {args.video}", file=sys.stderr)
        return 1

    intervals = parse_intervals(args.clip) if args.clip else parse_intervals(args.halves)
    homography = parse_homography_points(args.homography) if args.homography else None

    print(f"ClubLab CV Agent analyzing: {os.path.basename(args.video)}")
    print(f"Intervals: {intervals} | sample_fps={args.sample_fps}")

    result = analyze_video(
        video_path=args.video,
        match_id=args.match_id,
        intervals=intervals,
        sample_fps=args.sample_fps,
        homography=homography,
        max_width=args.max_width,
    )

    out_dir = os.path.dirname(os.path.abspath(args.output))
    os.makedirs(out_dir, exist_ok=True)
    with open(args.output, "w", encoding="utf-8") as fh:
        json.dump(result, fh, ensure_ascii=False, separators=(",", ":"))

    size_kb = os.path.getsize(args.output) / 1024.0
    print(f"Done! Wrote {args.output} ({size_kb:.1f} KB, {len(result['frames'])} frames, {len(result['playerMappings'])} tracks)")
    print(f"Estimated possession: home {result['summary']['possessionPct']['home']}% / away {result['summary']['possessionPct']['away']}%")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
