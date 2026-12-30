import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const privatePaths = [
    "/api/",
    "/admin",
    "/dashboard",
    "/scouting",
    "/matches",
    "/performance",
    "/players",
    "/training",
    "/injuries",
    "/academy",
    "/player",
    "/settings",
    "/es/admin",
    "/es/dashboard",
    "/es/scouting",
    "/es/matches",
    "/es/performance",
    "/es/players",
    "/es/training",
    "/es/settings",
    "/en/admin",
    "/en/dashboard",
    "/en/scouting",
    "/en/matches",
    "/en/performance",
    "/en/players",
    "/en/training",
    "/en/settings",
  ];

  return {
    rules: [
      {
        userAgent: [
          "GPTBot",
          "ClaudeBot",
          "CCBot",
          "PerplexityBot",
          "Google-Extended",
          "Bytespider",
          "Amazonbot",
          "anthropic-ai",
        ],
        disallow: ["/"],
      },
      {
        userAgent: "*",
        allow: ["/", "/login", "/register"],
        disallow: privatePaths,
      },
    ],
  };
}
