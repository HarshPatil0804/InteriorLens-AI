import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  AUTH_CACHE_HEADERS,
  hasAuthCookie,
  isProtectedPath,
  signInHref,
} from "@/lib/auth/redirect";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { supabaseCookieOptions } from "@/lib/supabase/cookie-options";

function applyAuthHeaders(response: NextResponse): NextResponse {
  for (const [key, value] of Object.entries(AUTH_CACHE_HEADERS)) {
    response.headers.set(key, value);
  }
  return response;
}

function redirectToSignIn(request: NextRequest, reason: "signin-required" | "session-expired" | "unavailable") {
  const target = new URL(signInHref(reason, request.nextUrl.pathname), request.url);
  return applyAuthHeaders(NextResponse.redirect(target));
}

// Next.js 16 proxy: refreshes sessions with the official Supabase SSR client.
// It never exposes a generic proxy and never acts on unverified claims.
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  const result = getSupabaseConfig();
  if (result.status !== "configured") {
    if (isProtectedPath(pathname)) return redirectToSignIn(request, "unavailable");
    return applyAuthHeaders(NextResponse.next({ request }));
  }
  if (!hasAuthCookie(request.cookies.getAll().map((cookie) => cookie.name))) {
    if (isProtectedPath(pathname)) return redirectToSignIn(request, "signin-required");
    return applyAuthHeaders(NextResponse.next({ request }));
  }
  const secure = request.nextUrl.protocol === "https:";
  let response = NextResponse.next({ request });
  const extraHeaders: Record<string, string> = {};
  const supabase = createServerClient(result.config.url, result.config.publishableKey, {
    cookieOptions: supabaseCookieOptions(secure),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers)) {
          response.headers.set(key, value);
          extraHeaders[key] = value;
        }
      },
    },
  });
  let verified = false;
  try {
    const { data, error } = await supabase.auth.getClaims();
    verified = !error && typeof data?.claims?.sub === "string" && data.claims.sub.length > 0;
  } catch {
    // Unverifiable claims fail closed.
  }
  if (!verified && isProtectedPath(pathname)) {
    const redirect = NextResponse.redirect(new URL(signInHref("session-expired", pathname), request.url));
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    for (const [key, value] of Object.entries(extraHeaders)) redirect.headers.set(key, value);
    return applyAuthHeaders(redirect);
  }
  return applyAuthHeaders(response);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|elevation.svg|api/connection).*)"],
};
