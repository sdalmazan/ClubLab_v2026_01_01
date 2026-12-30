import { initBotId } from "botid/client/core";

try {
  initBotId({
    protect: [
      { path: "/api/auth/otp/*", method: "POST" },
      { path: "/api/auth/reset-password-otp", method: "POST" },
      { path: "/api/scouting/recommendations", method: "GET" },
      { path: "/api/scouting/rival-analysis", method: "GET" },
      { path: "/api/scouting/league-leaders", method: "GET" },
      { path: "/api/export/csv", method: "GET" },
      { path: "/scouting", method: "POST" },
      { path: "/es/scouting", method: "POST" },
      { path: "/en/scouting", method: "POST" },
      { path: "/scouting/*", method: "POST" },
      { path: "/es/scouting/*", method: "POST" },
      { path: "/en/scouting/*", method: "POST" },
    ],
  });
} catch {
  // Graceful fallback outside Vercel runtime
}
