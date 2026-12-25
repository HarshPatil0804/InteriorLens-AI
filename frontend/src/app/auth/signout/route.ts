import { NextResponse, type NextRequest } from "next/server";
import { RECOVERY_COOKIE_NAME } from "@/lib/auth/recovery";
import { AUTH_CACHE_HEADERS, isAuthCookieName, isSameOriginRequest } from "@/lib/auth/redirect";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createServerSupabase } from "@/lib/supabase/server";

function forbidden(): NextResponse {
  const payload = {
    error: {
      code: "FORBIDDEN",
      message: "Sign out request rejected.",
      correlationId: crypto.randomUUID(),
      recoverable: false,
    },
  };
  return NextResponse.json(payload, { status: 403, headers: { ...AUTH_CACHE_HEADERS } });
}

// Cookie-authenticated state change: require a same-origin browser POST.
export async function POST(request: NextRequest): Promise<NextResponse> {
  const requestUrl = new URL(request.url);
  const origin = request.headers.get("origin");
  if (!isSameOriginRequest(origin, request.headers.get("host"), requestUrl.host)) return forbidden();
  const result = getSupabaseConfig();
  let reason = "signed-out";
  if (result.status === "configured") {
    try {
      const supabase = await createServerSupabase(result.config, { secure: requestUrl.protocol === "https:" });
      await supabase.auth.signOut({ scope: "local" });
    } catch {
      // Local auth cookies are still cleared below.
    }
  } else {
    reason = "unavailable";
  }
  // Relative Location keeps the browser on the host it requested even when
  // Next.js normalizes a loopback request URL to localhost.
  const response = new NextResponse(null, {
    status: 303,
    headers: { Location: `/sign-in?reason=${reason}`, ...AUTH_CACHE_HEADERS },
  });
  for (const cookie of request.cookies.getAll()) {
    if (isAuthCookieName(cookie.name)) response.cookies.delete({ name: cookie.name, path: "/" });
  }
  response.cookies.delete({ name: RECOVERY_COOKIE_NAME, path: "/" });
  return response;
}
