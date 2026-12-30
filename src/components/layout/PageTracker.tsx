"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const TRACK_TTL_MS = 60_000;
const SESSION_IDLE_MS = 30 * 60 * 1000;
const MIN_DURATION_MS = 1_000;
const MAX_DURATION_MS = 30 * 60 * 1000;
const MIN_FLUSH_DELTA_MS = 2_000;

function getOrCreateSessionId(): string {
  try {
    const now = Date.now();
    const lastTs = Number(sessionStorage.getItem("cl_session_last_ts") || "0");
    let sessionId = sessionStorage.getItem("cl_session_id") || "";

    if (!sessionId || !lastTs || now - lastTs > SESSION_IDLE_MS) {
      sessionId =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${now}-${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem("cl_session_id", sessionId);
    }
    sessionStorage.setItem("cl_session_last_ts", String(now));
    return sessionId;
  } catch {
    return "ephemeral";
  }
}

function sendDurationBeacon(viewId: string, durationMs: number) {
  const clamped = Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, Math.round(durationMs)));
  const payload = JSON.stringify({
    type: "page_duration",
    viewId,
    durationMs: clamped,
  });

  try {
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([payload], { type: "application/json" });
      if (navigator.sendBeacon("/api/admin/track", blob)) {
        return;
      }
    }
  } catch {
    // Fallback to keepalive fetch
  }

  fetch("/api/admin/track", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    keepalive: true,
    body: payload,
  }).catch(() => {});
}

export function PageTracker() {
  const pathname = usePathname();
  const activeViewIdRef = useRef<string | null>(null);
  const visibleSinceRef = useRef<number | null>(null);
  const accumulatedMsRef = useRef<number>(0);
  const lastFlushedMsRef = useRef<number>(0);

  useEffect(() => {
    if (!pathname) return;

    // Reset active dwell counters for the new route
    activeViewIdRef.current = null;
    accumulatedMsRef.current = 0;
    lastFlushedMsRef.current = 0;
    visibleSinceRef.current = document.visibilityState === "visible" ? Date.now() : null;

    const getElapsedMs = () => {
      const extra = visibleSinceRef.current ? Date.now() - visibleSinceRef.current : 0;
      return Math.min(MAX_DURATION_MS, accumulatedMsRef.current + extra);
    };

    const flushDuration = () => {
      const viewId = activeViewIdRef.current;
      if (!viewId) return;
      const total = getElapsedMs();
      if (total < MIN_DURATION_MS) return;
      if (total - lastFlushedMsRef.current < MIN_FLUSH_DELTA_MS) return;
      lastFlushedMsRef.current = total;
      sendDurationBeacon(viewId, total);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        if (visibleSinceRef.current) {
          accumulatedMsRef.current += Date.now() - visibleSinceRef.current;
          visibleSinceRef.current = null;
        }
        flushDuration();
      } else {
        visibleSinceRef.current = Date.now();
        try {
          sessionStorage.setItem("cl_session_last_ts", String(Date.now()));
        } catch {
          // ignore
        }
      }
    };

    const onPageHide = () => {
      if (visibleSinceRef.current) {
        accumulatedMsRef.current += Date.now() - visibleSinceRef.current;
        visibleSinceRef.current = null;
      }
      flushDuration();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);

    // Check TTL before creating a new page_view row (keeps Supabase writes light)
    const storageKey = `cl_track:${pathname}`;
    const viewIdKey = `cl_view_id:${pathname}`;
    let skipInsert = false;
    try {
      const lastSent = Number(sessionStorage.getItem(storageKey) || "0");
      if (Date.now() - lastSent < TRACK_TTL_MS) {
        skipInsert = true;
        const cachedId = sessionStorage.getItem(viewIdKey);
        if (cachedId) activeViewIdRef.current = cachedId;
      }
    } catch {
      // sessionStorage may be unavailable
    }

    const sendPageView = () => {
      if (skipInsert) return;
      const sessionId = getOrCreateSessionId();
      try {
        sessionStorage.setItem(storageKey, String(Date.now()));
      } catch {
        // ignore storage errors
      }

      fetch("/api/admin/track", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        keepalive: true,
        body: JSON.stringify({
          path: pathname,
          type: "page_view",
          sessionId,
        }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.id && typeof data.id === "string") {
            activeViewIdRef.current = data.id;
            try {
              sessionStorage.setItem(viewIdKey, data.id);
            } catch {
              // ignore
            }
          }
        })
        .catch(() => {});
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    let idleId: number | null = null;
    let timerId: number | null = null;
    if (!skipInsert) {
      if (typeof win.requestIdleCallback === "function") {
        idleId = win.requestIdleCallback(sendPageView, { timeout: 2500 });
      } else {
        timerId = window.setTimeout(sendPageView, 1500);
      }
    }

    return () => {
      if (idleId !== null && typeof win.cancelIdleCallback === "function") {
        win.cancelIdleCallback(idleId);
      }
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      if (visibleSinceRef.current) {
        accumulatedMsRef.current += Date.now() - visibleSinceRef.current;
        visibleSinceRef.current = null;
      }
      flushDuration();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [pathname]);

  return null;
}
