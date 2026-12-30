import { NextResponse } from "next/server";

export interface RateLimitPolicy {
  limit: number;
  windowMs: number;
  maxConcurrent?: number;
}

export const RATE_LIMIT_AUTH: RateLimitPolicy = {
  limit: 10,
  windowMs: 60_000,
  maxConcurrent: 2,
};

export const RATE_LIMIT_HEAVY: RateLimitPolicy = {
  limit: 25,
  windowMs: 60_000,
  maxConcurrent: 3,
};

export const RATE_LIMIT_ACTION: RateLimitPolicy = {
  limit: 40,
  windowMs: 60_000,
  maxConcurrent: 4,
};

export const RATE_LIMIT_TELEMETRY: RateLimitPolicy = {
  limit: 60,
  windowMs: 60_000,
  maxConcurrent: 4,
};

export const RATE_LIMIT_PAGE: RateLimitPolicy = {
  limit: 120,
  windowMs: 60_000,
  maxConcurrent: 12,
};

interface ConcurrencyEntry {
  count: number;
  expiresAt: number;
}

const MAX_BUCKETS = 5000;
const CONCURRENCY_TTL_MS = 90_000;

interface RateLimitStore {
  windows: Map<string, number[]>;
  active: Map<string, ConcurrencyEntry>;
  lastPrune: number;
}

const globalForRateLimit = globalThis as unknown as {
  __clublabRateLimitStore?: RateLimitStore;
};

function getStore(): RateLimitStore {
  if (!globalForRateLimit.__clublabRateLimitStore) {
    globalForRateLimit.__clublabRateLimitStore = {
      windows: new Map<string, number[]>(),
      active: new Map<string, ConcurrencyEntry>(),
      lastPrune: Date.now(),
    };
  }
  return globalForRateLimit.__clublabRateLimitStore;
}

function pruneStore(store: RateLimitStore, now: number) {
  if (now - store.lastPrune < 30_000 && store.windows.size < MAX_BUCKETS && store.active.size < MAX_BUCKETS) {
    return;
  }
  store.lastPrune = now;

  // Prune stale sliding windows
  for (const [k, timestamps] of store.windows.entries()) {
    const recent = timestamps.filter((t) => now - t < 120_000);
    if (recent.length === 0) {
      store.windows.delete(k);
    } else {
      store.windows.set(k, recent);
    }
  }

  // Enforce bounded size
  if (store.windows.size > MAX_BUCKETS) {
    const overflow = store.windows.size - MAX_BUCKETS;
    let deleted = 0;
    for (const k of store.windows.keys()) {
      store.windows.delete(k);
      deleted++;
      if (deleted >= overflow) break;
    }
  }

  // Prune expired concurrency slots
  for (const [k, entry] of store.active.entries()) {
    if (entry.expiresAt <= now || entry.count <= 0) {
      store.active.delete(k);
    }
  }

  if (store.active.size > MAX_BUCKETS) {
    const overflow = store.active.size - MAX_BUCKETS;
    let deleted = 0;
    for (const k of store.active.keys()) {
      store.active.delete(k);
      deleted++;
      if (deleted >= overflow) break;
    }
  }
}

/**
 * Extracts best-effort client IP from a Request or Headers instance.
 */
export function getClientIp(source: Request | Headers): string {
  const headers = source instanceof Headers ? source : source.headers;
  const xff = headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;
  return "unknown";
}

/**
 * Lightweight sliding-window rate limiter backed by bounded in-memory Maps.
 * Zero DB overhead, safe for serverless warm instances.
 */
export function checkRateLimit(
  key: string,
  opts: { limit: number; windowMs: number }
): { allowed: boolean; remaining: number; resetAt: number; retryAfterSec: number } {
  const now = Date.now();
  const store = getStore();
  pruneStore(store, now);

  const windowStart = now - opts.windowMs;
  const prev = store.windows.get(key) || [];
  const activeTimestamps = prev.filter((ts) => ts > windowStart);

  if (activeTimestamps.length >= opts.limit) {
    const oldest = activeTimestamps[0] ?? now;
    const resetAt = oldest + opts.windowMs;
    const retryAfterSec = Math.max(1, Math.ceil((resetAt - now) / 1000));
    store.windows.set(key, activeTimestamps);
    return {
      allowed: false,
      remaining: 0,
      resetAt,
      retryAfterSec,
    };
  }

  activeTimestamps.push(now);
  store.windows.set(key, activeTimestamps);

  const oldest = activeTimestamps[0] ?? now;
  const resetAt = oldest + opts.windowMs;
  return {
    allowed: true,
    remaining: Math.max(0, opts.limit - activeTimestamps.length),
    resetAt,
    retryAfterSec: 0,
  };
}

/**
 * Guards against automated agents firing many expensive requests concurrently.
 * Always invoke `release()` inside a `finally` block.
 */
export function acquireConcurrencySlot(
  key: string,
  maxConcurrent: number
): { allowed: boolean; release: () => void } {
  const now = Date.now();
  const store = getStore();
  pruneStore(store, now);

  const current = store.active.get(key);
  const currentCount = current && current.expiresAt > now ? current.count : 0;

  if (currentCount >= maxConcurrent) {
    return {
      allowed: false,
      release: () => {},
    };
  }

  store.active.set(key, {
    count: currentCount + 1,
    expiresAt: now + CONCURRENCY_TTL_MS,
  });

  let released = false;
  return {
    allowed: true,
    release: () => {
      if (released) return;
      released = true;
      const entry = store.active.get(key);
      if (!entry) return;
      const nextCount = entry.count - 1;
      if (nextCount <= 0 || entry.expiresAt <= Date.now()) {
        store.active.delete(key);
      } else {
        store.active.set(key, {
          count: nextCount,
          expiresAt: entry.expiresAt,
        });
      }
    },
  };
}

export function rateLimitResponse(
  retryAfterSec: number,
  message?: string
): NextResponse {
  const safeRetry = Math.max(1, Math.round(retryAfterSec || 5));
  return NextResponse.json(
    {
      error:
        message ||
        "Demasiadas solicitudes simultáneas. Espera unos segundos e inténtalo de nuevo.",
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(safeRetry),
        "X-RateLimit-Remaining": "0",
      },
    }
  );
}
