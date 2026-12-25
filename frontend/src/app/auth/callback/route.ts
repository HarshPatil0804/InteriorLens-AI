import { NextResponse, type NextRequest } from "next/server";
import { callbackErrorReason } from "@/lib/auth/messages";
import {
  RECOVERY_COOKIE_NAME,
  recoveryCookieOptions,
  sessionIdFromAccessToken,
} from "@/lib/auth/recovery";
import { AUTH_CACHE_HEADERS, safeNextPath } from "@/lib/auth/redirect";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createServerSupabase } from "@/lib/supabase/server";

const CODE_PATTERN = /^[A-Za-z0-9_-]{1,512}$/;

// auth-js returns redirectType at runtime for PKCE exchanges, but its bundled
// AuthTokenResponse type omits the field.
type ExchangeData = {
  redirectType?: string | null;
  session?: { access_token?: string } | null;
};

// Use a relative Location so the browser stays on the host it requested.
// Next.js can normalize a loopback request URL to localhost, and an absolute
// redirect would move the browser to another host and lose host-only cookies.
function redirectTo(pathname: "/workspace" | "/reset-password" | "/auth/error", reason?: string): NextResponse {
  const location = reason ? `${pathname}?reason=${encodeURIComponent(reason)}` : pathname;
  const headers: Record<string, string> = { Location: location, ...AUTH_CACHE_HEADERS };
  return new NextResponse(null, { status: 303, headers });
}

// PKCE callback for email confirmation and password recovery. Only allowlisted
// internal destinations are used; provider error text is never reflected.
export async function GET(request: NextRequest): Promise<NextResponse> {
  const url = new URL(request.url);
  const next = safeNextPath(url.searchParams.get("next"));
  const result = getSupabaseConfig();
  if (result.status !== "configured") return redirectTo("/auth/error", "unavailable");
  const providerError = url.searchParams.get("error_code") ?? url.searchParams.get("error");
  if (providerError) return redirectTo("/auth/error", callbackErrorReason(providerError));
  const code = url.searchParams.get("code");
  if (!code || !CODE_PATTERN.test(code)) return redirectTo("/auth/error", "link-invalid");
  let data: ExchangeData | null | undefined;
  try {
    const supabase = await createServerSupabase(result.config, { secure: url.protocol === "https:" });
    const exchanged = await supabase.auth.exchangeCodeForSession(code);
    if (exchanged.error) {
      return redirectTo("/auth/error", exchanged.error.code === "otp_expired" ? "link-expired" : "link-invalid");
    }
    data = exchanged.data as ExchangeData | null | undefined;
  } catch {
    return redirectTo("/auth/error", "callback-failed");
  }
  const recovery = data?.redirectType === "recovery";
  // Recovery links always go to the reset screen. A non-recovery code must not
  // open the reset screen, even if a crafted next parameter asks for it.
  if (recovery || next === "/reset-password") {
    if (!recovery) return redirectTo("/auth/error", "link-invalid");
    const sessionId = sessionIdFromAccessToken(data?.session?.access_token);
    if (!sessionId) return redirectTo("/auth/error", "link-invalid");
    const response = redirectTo("/reset-password");
    response.cookies.set(RECOVERY_COOKIE_NAME, sessionId, recoveryCookieOptions(url.protocol === "https:"));
    return response;
  }
  // Only /workspace remains reachable here: the reset path returned above.
  return redirectTo("/workspace");
}
