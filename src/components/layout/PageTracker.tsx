"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

const TRACK_TTL_MS = 60_000;

export function PageTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname) return;

    const storageKey = `cl_track:${pathname}`;
    try {
      const lastSent = Number(sessionStorage.getItem(storageKey) || "0");
      if (Date.now() - lastSent < TRACK_TTL_MS) {
        return;
      }
    } catch {
      // sessionStorage may be unavailable in restricted contexts
    }

    const sendTelemetry = () => {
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
        }),
      }).catch((err) => {
        console.warn("Failed to report telemetry:", err);
      });
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === "function") {
      const idleId = win.requestIdleCallback(sendTelemetry, { timeout: 2500 });
      return () => {
        if (typeof win.cancelIdleCallback === "function") {
          win.cancelIdleCallback(idleId);
        }
      };
    }

    const timerId = window.setTimeout(sendTelemetry, 1500);
    return () => window.clearTimeout(timerId);
  }, [pathname]);

  return null;
}
