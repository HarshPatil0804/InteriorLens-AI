import { NextResponse, type NextRequest } from "next/server";
import {
  CONFIRM_CSRF_COOKIE_NAME,
  confirmCsrfCookieOptions,
  confirmCsrfCookieValue,
  confirmDestination,
  confirmFailureReason,
  constantTimeEqual,
  generateConfirmCsrfToken,
  generateConfirmNonce,
  isConfirmVerificationType,
  isValidConfirmCsrf,
  isValidConfirmToken,
  parseConfirmCsrfCookie,
  renderConfirmErrorPage,
  renderConfirmPage,
} from "@/lib/auth/confirm";
import { RECOVERY_COOKIE_NAME, recoveryCookieOptions, sessionIdFromAccessToken } from "@/lib/auth/recovery";
import { AUTH_CACHE_HEADERS, isSameOriginRequest } from "@/lib/auth/redirect";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createServerSupabase } from "@/lib/supabase/server";

const MAX_BODY_BYTES = 4096;

function htmlHeaders(nonce: string): Record<string, string> {
  return {
    "Content-Type": "text/html; charset=utf-8",
    ...AUTH_CACHE_HEADERS,
    // "origin" keeps the Referer to scheme/host/port (never the token-bearing
    // path or query) while avoiding the browser rule that sends Origin: null
    // for native form POSTs under "no-referrer".
    "Referrer-Policy": "origin",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Content-Security-Policy": `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; img-src 'none'; font-src 'none'; connect-src 'none'; media-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
  };
}

type VerifyOtpData = {
  session?: { access_token?: string } | null;
};

// Relative Location keeps the browser on the host it requested and never
// reflects a token or provider text.
function redirectTo(pathname: "/workspace" | "/reset-password" | "/auth/error", reason?: string): NextResponse {
  const location = reason ? `${pathname}?reason=${encodeURIComponent(reason)}` : pathname;
  return new NextResponse(null, {
    status: 303,
    headers: { Location: location, ...AUTH_CACHE_HEADERS },
  });
}

function clearConfirmCsrf(response: NextResponse, secure: boolean): NextResponse {
  response.cookies.set(CONFIRM_CSRF_COOKIE_NAME, "", {
    ...confirmCsrfCookieOptions(secure),
    maxAge: 0,
  });
  return response;
}

function errorJson(status: number, code: string, message: string): NextResponse {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        correlationId: crypto.randomUUID(),
        recoverable: false,
      },
    },
    { status, headers: { ...AUTH_CACHE_HEADERS } },
  );
}

function prefersHtml(request: NextRequest): boolean {
  const mode = (request.headers.get("sec-fetch-mode") ?? "").toLowerCase();
  const accept = (request.headers.get("accept") ?? "").toLowerCase();
  return mode === "navigate" || accept.includes("text/html");
}

// Rejected browser form submissions get a safe HTML page. Other clients keep
// the JSON error contract. Neither path reflects request values or tokens.
function rejected(request: NextRequest, status: number, code: string, message: string): NextResponse {
  if (!prefersHtml(request)) return errorJson(status, code, message);
  const nonce = generateConfirmNonce();
  return new NextResponse(renderConfirmErrorPage({ nonce }), {
    status,
    headers: htmlHeaders(nonce),
  });
}

// GET shows the confirmation page and sets a short-lived CSRF cookie. It never
// verifies or consumes the token hash, so link scanners and repeated GETs do
// not use the one-time token.
export async function GET(request: NextRequest): Promise<NextResponse> {
  const url = new URL(request.url);
  const result = getSupabaseConfig();
  if (result.status !== "configured") return redirectTo("/auth/error", "unavailable");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  if (!isValidConfirmToken(tokenHash) || !isConfirmVerificationType(type)) {
    return redirectTo("/auth/error", "link-invalid");
  }
  const secure = url.protocol === "https:";
  const existing = parseConfirmCsrfCookie(request.cookies.get(CONFIRM_CSRF_COOKIE_NAME)?.value);
  const csrf = existing && existing.type === type ? existing.nonce : generateConfirmCsrfToken();
  const nonce = generateConfirmNonce();
  const response = new NextResponse(renderConfirmPage({ tokenHash, type, csrf, nonce }), {
    status: 200,
    headers: htmlHeaders(nonce),
  });
  response.cookies.set(
    CONFIRM_CSRF_COOKIE_NAME,
    confirmCsrfCookieValue(type, csrf),
    confirmCsrfCookieOptions(secure),
  );
  return response;
}

// POST is the explicit same-origin user action. Origin/Host and a double-submit
// CSRF cookie protect the state change; the token is verified server-side with
// Supabase verifyOtp and is never logged.
export async function POST(request: NextRequest): Promise<NextResponse> {
  const requestUrl = new URL(request.url);
  const secure = requestUrl.protocol === "https:";
  const origin = request.headers.get("origin");
  if (!isSameOriginRequest(origin, request.headers.get("host"), requestUrl.host)) {
    return rejected(request, 403, "FORBIDDEN", "Confirmation request rejected.");
  }
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.startsWith("application/x-www-form-urlencoded")) {
    return rejected(request, 415, "UNSUPPORTED_MEDIA_TYPE", "Confirmation request rejected.");
  }
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return rejected(request, 413, "INVALID_REQUEST", "Confirmation request rejected.");
  }
  let body: string;
  try {
    body = await request.text();
  } catch {
    return clearConfirmCsrf(redirectTo("/auth/error", "link-invalid"), secure);
  }
  if (body.length > MAX_BODY_BYTES) {
    return rejected(request, 413, "INVALID_REQUEST", "Confirmation request rejected.");
  }
  const form = new URLSearchParams(body);
  const type = form.get("type");
  if (!isConfirmVerificationType(type)) {
    return clearConfirmCsrf(redirectTo("/auth/error", "link-invalid"), secure);
  }
  const csrfField = form.get("csrf") ?? "";
  const csrfCookie = parseConfirmCsrfCookie(request.cookies.get(CONFIRM_CSRF_COOKIE_NAME)?.value);
  if (
    !isValidConfirmCsrf(csrfField) ||
    !csrfCookie ||
    csrfCookie.type !== type ||
    !constantTimeEqual(csrfField, csrfCookie.nonce)
  ) {
    return rejected(request, 403, "FORBIDDEN", "Confirmation request rejected.");
  }
  const result = getSupabaseConfig();
  if (result.status !== "configured") {
    return clearConfirmCsrf(redirectTo("/auth/error", "unavailable"), secure);
  }
  const tokenHash = form.get("token_hash");
  if (!isValidConfirmToken(tokenHash)) {
    return clearConfirmCsrf(redirectTo("/auth/error", "link-invalid"), secure);
  }
  let data: VerifyOtpData | null | undefined;
  try {
    const supabase = await createServerSupabase(result.config, { secure });
    const verified = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (verified.error) {
      return clearConfirmCsrf(
        redirectTo("/auth/error", confirmFailureReason(verified.error.code)),
        secure,
      );
    }
    data = verified.data as VerifyOtpData | null | undefined;
  } catch {
    return clearConfirmCsrf(redirectTo("/auth/error", "callback-failed"), secure);
  }
  if (type === "recovery") {
    const sessionId = sessionIdFromAccessToken(data?.session?.access_token);
    if (!sessionId) {
      return clearConfirmCsrf(redirectTo("/auth/error", "link-invalid"), secure);
    }
    const response = clearConfirmCsrf(redirectTo(confirmDestination(type)), secure);
    response.cookies.set(RECOVERY_COOKIE_NAME, sessionId, recoveryCookieOptions(secure));
    return response;
  }
  return clearConfirmCsrf(redirectTo(confirmDestination(type)), secure);
}
