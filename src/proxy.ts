import createMiddleware from "next-intl/middleware";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";
import { checkRateLimit, getClientIp, RATE_LIMIT_PAGE } from "./lib/security/rateLimit";

const intlMiddleware = createMiddleware(routing);

const PROTECTED_PATHS = [
  "/dashboard",
  "/onboarding",
  "/player",
  "/players",
  "/training",
  "/performance",
  "/injuries",
  "/matches",
  "/academy",
  "/scouting",
  "/settings",
  "/admin",
];

const AUTH_PATHS = ["/login", "/register", "/forgot-password"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Lightweight edge rate limit before any Supabase auth roundtrip
  const clientIp = getClientIp(request);
  const pageLimit = checkRateLimit(`page:${clientIp}`, RATE_LIMIT_PAGE);
  if (!pageLimit.allowed) {
    return NextResponse.json(
      { error: "Demasiadas solicitudes. Inténtalo de nuevo en unos segundos." },
      {
        status: 429,
        headers: {
          "Retry-After": String(pageLimit.retryAfterSec),
          "X-RateLimit-Remaining": "0",
        },
      }
    );
  }

  const localeMatch = pathname.match(/^\/(es|en)(?:\/|$)/);
  const localePrefix = localeMatch ? `/${localeMatch[1]}` : "";

  // Strip locale prefix for path matching, ensuring a leading slash remains
  let pathnameWithoutLocale = pathname.replace(/^\/(es|en)(?:\/|$)/, "/");
  if (pathnameWithoutLocale.endsWith("/") && pathnameWithoutLocale !== "/") {
    pathnameWithoutLocale = pathnameWithoutLocale.slice(0, -1);
  }

  const isProtected = PROTECTED_PATHS.some((p) =>
    pathnameWithoutLocale.startsWith(p)
  );

  const isAuthRoute = AUTH_PATHS.some((p) =>
    pathnameWithoutLocale.startsWith(p)
  );

  const hasAuthCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));

  // Skip remote auth roundtrip on public routes with no Supabase auth cookie
  if (!isProtected && !isAuthRoute && !hasAuthCookie) {
    if (pathname.startsWith("/api")) {
      return NextResponse.next({ request });
    }
    return intlMiddleware(request);
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (isProtected && !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = `${localePrefix}/login`;
    loginUrl.searchParams.set("redirectTo", pathnameWithoutLocale);
    return NextResponse.redirect(loginUrl);
  }

  if (isAuthRoute && user) {
    const destUrl = request.nextUrl.clone();
    destUrl.pathname = `${localePrefix}/dashboard`;
    return NextResponse.redirect(destUrl);
  }

  // Bypass i18n routing for API endpoints
  if (pathname.startsWith("/api")) {
    return supabaseResponse;
  }

  const response = intlMiddleware(request);

  const supabaseCookies = supabaseResponse.headers.getSetCookie();
  if (supabaseCookies.length > 0) {
    supabaseCookies.forEach((cookie) => {
      response.headers.append("set-cookie", cookie);
    });
  }

  return response;
}

export const config = {
  matcher: [
    "/",
    "/(es|en)/:path*",
    "/((?!api|_next|_vercel|.*\\..*).*)",
  ],
};
