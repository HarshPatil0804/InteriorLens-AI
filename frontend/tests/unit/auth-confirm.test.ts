// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const serverMocks = vi.hoisted(() => ({
  createServerSupabase: vi.fn(),
  verifyOtp: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabase: serverMocks.createServerSupabase,
}));

import { GET, POST } from "@/app/auth/confirm/route";
import {
  CONFIRM_CSRF_COOKIE_MAX_AGE_SECONDS,
  CONFIRM_CSRF_COOKIE_NAME,
  confirmCsrfCookieOptions,
  confirmCsrfCookieValue,
  confirmDestination,
  confirmFailureReason,
  constantTimeEqual,
  escapeHtml,
  generateConfirmCsrfToken,
  generateConfirmNonce,
  isConfirmVerificationType,
  isValidConfirmCsrf,
  isValidConfirmToken,
  parseConfirmCsrfCookie,
  renderConfirmErrorPage,
  renderConfirmPage,
} from "@/lib/auth/confirm";
import { RECOVERY_COOKIE_MAX_AGE_SECONDS, RECOVERY_COOKIE_NAME } from "@/lib/auth/recovery";

const PROVIDER_URL = "https://project-ref.supabase.co";
const KEY = "sb_publishable_test_key_1234567890";
const ORIGIN = "http://localhost:3000";
const TOKEN = "synthetic-token-hash-1234567890abcdef";
const CSRF = "a".repeat(64);
const SESSION_ID = "8a1c2b3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const USER_ID = "3f0c2a9e-8b1d-4c7a-9e2f-1a2b3c4d5e6f";

function configure() {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", PROVIDER_URL);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", KEY);
}

function unconfigure() {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
}

function accessToken(payload: Record<string, unknown>): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${encode({ alg: "RS256", typ: "JWT" })}.${encode(payload)}.synthetic-signature`;
}

function session(sessionId: string | null = SESSION_ID) {
  const payload = sessionId === null ? { sub: USER_ID } : { sub: USER_ID, session_id: sessionId };
  return { access_token: accessToken(payload) };
}

function setCookie(response: Response, name: string): string {
  return response.headers.getSetCookie().find((cookie) => cookie.startsWith(`${name}=`)) ?? "";
}

function pageRequest(search: string, cookie?: string) {
  return new NextRequest(`${ORIGIN}/auth/confirm${search}`, {
    headers: cookie ? { cookie } : {},
  });
}

function formBody(fields: Record<string, string>): string {
  return new URLSearchParams(fields).toString();
}

function postRequest(
  fields: Record<string, string>,
  options: {
    origin?: string | null;
    cookie?: string | null;
    contentType?: string;
    url?: string;
    body?: string;
    contentLength?: string;
    accept?: string;
    secFetchMode?: string;
  } = {},
) {
  const headers: Record<string, string> = {
    "content-type": options.contentType ?? "application/x-www-form-urlencoded",
  };
  if (options.origin !== null) headers.origin = options.origin ?? ORIGIN;
  if (options.accept) headers.accept = options.accept;
  if (options.secFetchMode) headers["sec-fetch-mode"] = options.secFetchMode;
  const cookieType = isConfirmVerificationType(fields.type) ? fields.type : "email";
  if (options.cookie !== null) {
    headers.cookie = options.cookie ?? `${CONFIRM_CSRF_COOKIE_NAME}=${confirmCsrfCookieValue(cookieType, CSRF)}`;
  }
  if (options.contentLength) headers["content-length"] = options.contentLength;
  return new NextRequest(options.url ?? `${ORIGIN}/auth/confirm`, {
    method: "POST",
    headers,
    body: options.body ?? formBody(fields),
  });
}

function validFields(overrides: Record<string, string> = {}) {
  return { token_hash: TOKEN, type: "email", csrf: CSRF, ...overrides };
}

function client() {
  serverMocks.verifyOtp.mockResolvedValue({
    data: { session: session(), user: { id: USER_ID } },
    error: null,
  });
  serverMocks.createServerSupabase.mockResolvedValue({
    auth: { verifyOtp: serverMocks.verifyOtp },
  });
}

function recoveryCookie(response: Response): string {
  return setCookie(response, RECOVERY_COOKIE_NAME);
}

beforeEach(() => {
  vi.clearAllMocks();
  configure();
  client();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("auth confirm helpers", () => {
  test("validates types, tokens, CSRF values and destinations", () => {
    expect(isConfirmVerificationType("email")).toBe(true);
    expect(isConfirmVerificationType("recovery")).toBe(true);
    expect(isConfirmVerificationType("signup")).toBe(false);
    expect(isConfirmVerificationType("magiclink")).toBe(false);
    expect(isConfirmVerificationType(null)).toBe(false);

    expect(isValidConfirmToken(TOKEN)).toBe(true);
    expect(isValidConfirmToken("")).toBe(false);
    expect(isValidConfirmToken("a b")).toBe(false);
    expect(isValidConfirmToken("a".repeat(513))).toBe(false);
    expect(isValidConfirmToken("<script>")).toBe(false);
    expect(isValidConfirmCsrf(CSRF)).toBe(true);
    expect(isValidConfirmCsrf("short")).toBe(false);
    expect(parseConfirmCsrfCookie(confirmCsrfCookieValue("email", CSRF))).toEqual({ type: "email", nonce: CSRF });
    expect(parseConfirmCsrfCookie(confirmCsrfCookieValue("recovery", CSRF))).toEqual({
      type: "recovery",
      nonce: CSRF,
    });
    expect(parseConfirmCsrfCookie(`${CSRF}`)).toBeNull();
    expect(parseConfirmCsrfCookie(`signup.${CSRF}`)).toBeNull();
    expect(parseConfirmCsrfCookie(`email.${CSRF}.extra`)).toBeNull();
    expect(confirmDestination("email")).toBe("/workspace");
    expect(confirmDestination("recovery")).toBe("/reset-password");
    expect(confirmFailureReason("otp_expired")).toBe("link-expired");
    expect(confirmFailureReason("invalid_grant")).toBe("link-invalid");
    expect(confirmFailureReason(null)).toBe("link-invalid");
  });

  test("CSRF cookie options and tokens are strict", () => {
    expect(CONFIRM_CSRF_COOKIE_MAX_AGE_SECONDS).toBe(600);
    expect(CONFIRM_CSRF_COOKIE_MAX_AGE_SECONDS).toBeLessThanOrEqual(RECOVERY_COOKIE_MAX_AGE_SECONDS);
    expect(confirmCsrfCookieOptions(false)).toEqual({
      path: "/auth/confirm",
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      maxAge: 600,
    });
    expect(confirmCsrfCookieOptions(true).secure).toBe(true);
    const token = generateConfirmCsrfToken();
    expect(isValidConfirmCsrf(token)).toBe(true);
    expect(confirmCsrfCookieOptions(false).path).toBe("/auth/confirm");
    const nonce = generateConfirmNonce();
    expect(nonce).toMatch(/^[A-Za-z0-9+/=]{16,64}$/);
    expect(generateConfirmNonce()).not.toBe(nonce);
    expect(constantTimeEqual("abc", "abc")).toBe(true);
    expect(constantTimeEqual("abc", "abd")).toBe(false);
    expect(constantTimeEqual("abc", "abcd")).toBe(false);
  });

  test("renders escaped HTML without external resources", () => {
    expect(escapeHtml(`<&>"'`)).toBe("&lt;&amp;&gt;&quot;&#39;");
    const html = renderConfirmPage({ tokenHash: "a\"b", type: "email", csrf: CSRF, nonce: "test-nonce-value" });
    expect(html).toContain("Confirm your email address");
    expect(html).toContain("Confirm email");
    expect(html).toContain("history.replaceState");
    expect(html).toContain('<script nonce="test-nonce-value">');
    expect(html).toContain('<style nonce="test-nonce-value">');
    expect(html).toContain('<meta name="referrer" content="origin">');
    expect(html).not.toContain("no-referrer");
    expect(html).not.toContain("unsafe-inline");
    expect(html).not.toContain("<script src");
    expect(html).not.toContain('http://');
    expect(html).not.toContain('https://');
    expect(html).not.toContain('a"b');
    expect(html).toContain("a&quot;b");

    const errorHtml = renderConfirmErrorPage({ nonce: "error-nonce-value" });
    expect(errorHtml).toContain("Confirmation could not continue");
    expect(errorHtml).toContain("This confirmation request was blocked.");
    expect(errorHtml).toContain('<meta name="referrer" content="origin">');
    expect(errorHtml).toContain('<style nonce="error-nonce-value">');
    expect(errorHtml).toContain('href="/sign-in"');
    expect(errorHtml).not.toContain("no-referrer");
    expect(errorHtml).not.toContain("unsafe-inline");
    expect(errorHtml).not.toContain("<script");
    expect(errorHtml).not.toContain('src="http');
    expect(errorHtml).not.toContain('href="http');
  });
});

describe("GET /auth/confirm", () => {
  test("shows the email confirmation page without consuming the token", async () => {
    const response = await GET(pageRequest(`?token_hash=${TOKEN}&type=email`));
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("pragma")).toBe("no-cache");
    expect(response.headers.get("expires")).toBe("0");
    expect(response.headers.get("referrer-policy")).toBe("origin");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    const csp = response.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("default-src 'none'");
    expect(csp).not.toContain("unsafe-inline");
    const nonce = csp.match(/script-src 'nonce-([^']+)'/)?.[1];
    expect(nonce).toBeTruthy();
    expect(csp).toContain(`style-src 'nonce-${nonce}'`);
    expect(html).toContain(`<script nonce="${nonce}">`);
    expect(html).toContain(`<style nonce="${nonce}">`);
    expect(html).toContain("Confirm your email address");
    expect(html).toContain('<form method="post" action="/auth/confirm">');
    expect(html).toContain('name="token_hash"');
    expect(html).toContain(`value="${TOKEN}"`);
    expect(html).toContain('name="type" value="email"');
    expect(html).toContain('name="csrf"');
    expect(html).toContain("history.replaceState");
    expect(html.indexOf(TOKEN)).toBe(html.lastIndexOf(TOKEN));
    expect(html).not.toContain("<script src");
    expect(html).not.toContain('href="http');
    expect(serverMocks.verifyOtp).not.toHaveBeenCalled();
    expect(serverMocks.createServerSupabase).not.toHaveBeenCalled();

    const cookie = setCookie(response, CONFIRM_CSRF_COOKIE_NAME);
    expect(cookie).toContain(`${CONFIRM_CSRF_COOKIE_NAME}=email.`);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=lax");
    expect(cookie).toContain("Path=/auth/confirm");
    expect(cookie).toContain(`Max-Age=${CONFIRM_CSRF_COOKIE_MAX_AGE_SECONDS}`);
    expect(cookie).not.toContain("Secure");
    expect(cookie).not.toContain(TOKEN);
    expect(response.headers.getSetCookie().join("\n")).not.toContain("sb-");
  });

  test("shows the recovery confirmation page and marks HTTPS cookies Secure", async () => {
    const response = await GET(
      new NextRequest(`https://app.example.test/auth/confirm?token_hash=${TOKEN}&type=recovery`),
    );
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain("Continue password reset");
    expect(html).toContain("Select Continue to choose a new password.");
    expect(html).toContain('<input type="hidden" name="type" value="recovery">');
    expect(setCookie(response, CONFIRM_CSRF_COOKIE_NAME)).toContain("Secure");
    expect(serverMocks.verifyOtp).not.toHaveBeenCalled();
  });

  test("scanner-style and repeated GET requests never consume the token or set a session", async () => {
    const first = await GET(pageRequest(`?token_hash=${TOKEN}&type=email`));
    const firstCookie = setCookie(first, CONFIRM_CSRF_COOKIE_NAME).split(";")[0];
    const second = await GET(pageRequest(`?token_hash=${TOKEN}&type=email`, firstCookie));
    const third = await GET(pageRequest(`?token_hash=${TOKEN}&type=email`));
    for (const response of [first, second, third]) {
      expect(response.status).toBe(200);
      expect(await response.text()).toContain("Confirm your email address");
      const cookies = response.headers.getSetCookie().join("\n");
      expect(cookies).not.toContain("sb-");
      expect(cookies).not.toContain(`${RECOVERY_COOKIE_NAME}=`);
    }
    expect(serverMocks.verifyOtp).not.toHaveBeenCalled();
    expect(serverMocks.createServerSupabase).not.toHaveBeenCalled();
    // A repeated GET in the same browser reuses the existing CSRF value, so
    // multiple open tabs keep working with the same cookie.
    expect(second.headers.getSetCookie().join("\n")).toContain(firstCookie);
  });

  test("rejects missing, malformed and unsupported tokens and types safely", async () => {
    for (const search of [
      "",
      "?type=email",
      "?token_hash=&type=email",
      "?token_hash=a%20b&type=email",
      `?token_hash=${"a".repeat(513)}&type=email`,
      "?token_hash=%3Cscript%3E&type=email",
      `?token_hash=${TOKEN}`,
      `?token_hash=${TOKEN}&type=signup`,
      `?token_hash=${TOKEN}&type=magiclink`,
      `?token_hash=${TOKEN}&type=email&next=https%3A%2F%2Fevil.invalid`,
    ]) {
      const response = await GET(pageRequest(search));
      if (search.includes("next=https")) {
        expect(response.status).toBe(200);
        continue;
      }
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe("/auth/error?reason=link-invalid");
      expect(response.headers.get("location")).not.toContain("evil");
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(response.headers.getSetCookie()).toEqual([]);
      expect(serverMocks.verifyOtp).not.toHaveBeenCalled();
    }
  });

  test("fails closed when the provider is not configured", async () => {
    unconfigure();
    const response = await GET(pageRequest(`?token_hash=${TOKEN}&type=email`));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/auth/error?reason=unavailable");
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(serverMocks.verifyOtp).not.toHaveBeenCalled();
  });
});

describe("POST /auth/confirm", () => {
  test("confirms a signup with server-side verifyOtp and redirects to the workspace", async () => {
    const response = await POST(postRequest(validFields()));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/workspace");
    expect(response.headers.get("location")).not.toContain("localhost");
    expect(response.headers.get("location")).not.toContain(TOKEN);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(serverMocks.verifyOtp).toHaveBeenCalledWith({ type: "email", token_hash: TOKEN });
    expect(serverMocks.createServerSupabase).toHaveBeenCalledWith(
      { url: PROVIDER_URL, publishableKey: KEY },
      { secure: false },
    );
    expect(recoveryCookie(response)).toBe("");
    const cleared = setCookie(response, CONFIRM_CSRF_COOKIE_NAME);
    expect(cleared).toContain(`${CONFIRM_CSRF_COOKIE_NAME}=;`);
    expect(cleared).toContain("Max-Age=0");
    expect(response.headers.getSetCookie().join("\n")).not.toContain("sb-");
  });

  test("recovers a password and sets the session-bound recovery marker", async () => {
    const response = await POST(postRequest(validFields({ type: "recovery" })));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/reset-password");
    expect(response.headers.get("location")).not.toContain(TOKEN);
    expect(serverMocks.verifyOtp).toHaveBeenCalledWith({ type: "recovery", token_hash: TOKEN });
    const cookie = recoveryCookie(response);
    expect(cookie).toContain(`${RECOVERY_COOKIE_NAME}=${SESSION_ID}`);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=lax");
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain(`Max-Age=${RECOVERY_COOKIE_MAX_AGE_SECONDS}`);
    expect(cookie).not.toContain("Secure");
    expect(setCookie(response, CONFIRM_CSRF_COOKIE_NAME)).toContain("Max-Age=0");
  });

  test("marks recovery cookies Secure on HTTPS", async () => {
    const response = await POST(
      postRequest(validFields({ type: "recovery" }), {
        origin: "https://app.example.test",
        url: "https://app.example.test/auth/confirm",
      }),
    );
    expect(response.headers.get("location")).toBe("/reset-password");
    expect(recoveryCookie(response)).toContain("Secure");
    expect(setCookie(response, CONFIRM_CSRF_COOKIE_NAME)).toContain("Secure");
    expect(serverMocks.createServerSupabase).toHaveBeenLastCalledWith(
      { url: PROVIDER_URL, publishableKey: KEY },
      { secure: true },
    );
  });

  test("fails closed when a recovery session has no usable session id", async () => {
    for (const sessionId of [null, "not-a-uuid", "00000000-0000-0000-0000-00000000000"]) {
      serverMocks.verifyOtp.mockResolvedValueOnce({ data: { session: session(sessionId) }, error: null });
      const response = await POST(postRequest(validFields({ type: "recovery" })));
      expect(response.headers.get("location")).toBe("/auth/error?reason=link-invalid");
      expect(recoveryCookie(response)).toBe("");
    }
  });

  test("signup tokens cannot establish recovery authorization", async () => {
    // A signup confirmation response never sets a recovery marker.
    const confirmed = await POST(postRequest(validFields({ type: "email" })));
    expect(confirmed.headers.get("location")).toBe("/workspace");
    expect(recoveryCookie(confirmed)).toBe("");

    // Swapping the form type to recovery with a signup GET cookie fails CSRF before the provider.
    const swapped = await POST(
      postRequest(validFields({ type: "recovery" }), {
        cookie: `${CONFIRM_CSRF_COOKIE_NAME}=email.${CSRF}`,
      }),
    );
    expect(swapped.status).toBe(403);
    expect(recoveryCookie(swapped)).toBe("");
    expect(serverMocks.verifyOtp).toHaveBeenCalledTimes(1);

    // Even if a recovery request reaches the provider with a signup token, a provider rejection sets no marker.
    serverMocks.verifyOtp.mockResolvedValueOnce({
      data: { session: null },
      error: { code: "otp_expired", message: "provider-private-detail" },
    });
    const rejected = await POST(postRequest(validFields({ type: "recovery" })));
    expect(rejected.headers.get("location")).toBe("/auth/error?reason=link-expired");
    expect(recoveryCookie(rejected)).toBe("");
    expect(rejected.headers.get("location")).not.toContain("provider-private");
  });

  test("rejects missing, malformed and unsupported tokens and types without calling the provider", async () => {
    for (const fields of [
      validFields({ token_hash: "" }),
      validFields({ token_hash: "a b" }),
      validFields({ token_hash: "a".repeat(513) }),
      validFields({ token_hash: "<script>" }),
      validFields({ type: "" }),
      validFields({ type: "signup" }),
      validFields({ type: "invite" }),
      validFields({ type: "magiclink" }),
    ]) {
      const response = await POST(postRequest(fields));
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe("/auth/error?reason=link-invalid");
      if (fields.token_hash) expect(response.headers.get("location")).not.toContain(fields.token_hash);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
    expect(serverMocks.verifyOtp).not.toHaveBeenCalled();
  });

  test("maps expired, invalid and thrown verification failures to safe states", async () => {
    serverMocks.verifyOtp.mockResolvedValueOnce({
      data: { session: null },
      error: { code: "otp_expired", message: "provider-private-detail" },
    });
    const expired = await POST(postRequest(validFields()));
    expect(expired.headers.get("location")).toBe("/auth/error?reason=link-expired");
    expect(expired.headers.get("location")).not.toContain("provider-private");
    expect(recoveryCookie(expired)).toBe("");

    serverMocks.verifyOtp.mockResolvedValueOnce({
      data: { session: null },
      error: { code: "invalid_grant", message: "provider-private-detail" },
    });
    const invalid = await POST(postRequest(validFields()));
    expect(invalid.headers.get("location")).toBe("/auth/error?reason=link-invalid");
    expect(invalid.headers.get("location")).not.toContain("provider-private");
    expect(recoveryCookie(invalid)).toBe("");

    serverMocks.verifyOtp.mockRejectedValueOnce(new Error("network provider-private"));
    const thrown = await POST(postRequest(validFields()));
    expect(thrown.headers.get("location")).toBe("/auth/error?reason=callback-failed");
    expect(thrown.headers.get("location")).not.toContain("provider-private");
  });

  test("supports cross-browser confirmation using only the fresh CSRF cookie", async () => {
    // No signup cookie or PKCE verifier exists in this browser. The link's
    // token hash is self-contained, so a fresh GET then POST succeeds.
    const page = await GET(pageRequest(`?token_hash=${TOKEN}&type=email`));
    const csrfCookie = setCookie(page, CONFIRM_CSRF_COOKIE_NAME);
    const csrfCookieValue = csrfCookie.split(";")[0].split("=")[1];
    expect(csrfCookieValue).toMatch(/^email\.[a-f0-9]{64}$/);
    const csrfValue = csrfCookieValue.split(".")[1];
    expect(csrfCookie).toContain("HttpOnly");
    expect(page.headers.getSetCookie().join("\n")).not.toContain("sb-");

    const response = await POST(
      postRequest(validFields({ csrf: csrfValue }), {
        cookie: `${CONFIRM_CSRF_COOKIE_NAME}=${csrfCookieValue}`,
      }),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/workspace");
    expect(serverMocks.verifyOtp).toHaveBeenCalledWith({ type: "email", token_hash: TOKEN });
  });

  test("requires a same-origin Origin header and a matching CSRF cookie and field", async () => {
    const rejected: Array<ReturnType<typeof postRequest>> = [
      postRequest(validFields(), { origin: null, cookie: null }),
      postRequest(validFields(), { origin: "https://evil.invalid" }),
      postRequest(validFields(), { origin: "null" }),
      postRequest(validFields(), { origin: "http://127.0.0.1:3001" }),
      postRequest(validFields(), { cookie: null }),
      postRequest(validFields(), { cookie: `${CONFIRM_CSRF_COOKIE_NAME}=${"b".repeat(64)}` }),
      postRequest(validFields(), { cookie: `${CONFIRM_CSRF_COOKIE_NAME}=email.${"b".repeat(64)}` }),
      postRequest(validFields({ csrf: "short" })),
      postRequest(validFields({ csrf: "b".repeat(64) })),
      postRequest(validFields({ csrf: "" })),
      // A signup GET cookie cannot authorize a recovery POST, even with the same nonce.
      postRequest(validFields({ type: "recovery" }), {
        cookie: `${CONFIRM_CSRF_COOKIE_NAME}=email.${CSRF}`,
      }),
      postRequest(validFields({ type: "email" }), {
        cookie: `${CONFIRM_CSRF_COOKIE_NAME}=recovery.${CSRF}`,
      }),
    ];
    for (const request of rejected) {
      const response = await POST(request);
      expect(response.status).toBe(403);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      const body = await response.json();
      expect(body.error.code).toBe("FORBIDDEN");
      expect(body.error.recoverable).toBe(false);
      expect(JSON.stringify(body)).not.toContain("evil");
      expect(JSON.stringify(body)).not.toContain(TOKEN);
    }
    expect(serverMocks.verifyOtp).not.toHaveBeenCalled();
    expect(serverMocks.createServerSupabase).not.toHaveBeenCalled();
  });

  test("returns a safe HTML error page for rejected browser form submissions", async () => {
    const browser = {
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      secFetchMode: "navigate",
    };
    const rejectedRequests = [
      // The pre-fix browser behaviour: no-referrer produced Origin: null.
      postRequest(validFields(), { ...browser, origin: "null" }),
      postRequest(validFields(), { ...browser, origin: null }),
      postRequest(validFields(), { ...browser, origin: "https://evil.invalid" }),
      postRequest(validFields(), { ...browser, cookie: null }),
      postRequest(validFields({ csrf: "b".repeat(64) }), browser),
      postRequest(validFields({ type: "recovery" }), {
        ...browser,
        cookie: `${CONFIRM_CSRF_COOKIE_NAME}=email.${CSRF}`,
      }),
    ];
    for (const request of rejectedRequests) {
      const response = await POST(request);
      expect(response.status).toBe(403);
      expect(response.headers.get("content-type")).toContain("text/html");
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(response.headers.get("referrer-policy")).toBe("origin");
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      const csp = response.headers.get("content-security-policy") ?? "";
      expect(csp).toContain("default-src 'none'");
      expect(csp).not.toContain("unsafe-inline");
      const nonce = csp.match(/style-src 'nonce-([^']+)'/)?.[1];
      expect(nonce).toBeTruthy();
      const html = await response.text();
      expect(html).toContain(`<style nonce="${nonce}">`);
      expect(html).toContain("Confirmation could not continue");
      expect(html).toContain("This confirmation request was blocked.");
      expect(html).not.toContain("FORBIDDEN");
      expect(html).not.toContain('"error"');
      expect(html).not.toContain("correlationId");
      expect(html).not.toContain("evil");
      expect(html).not.toContain(TOKEN);
    }
    expect(serverMocks.verifyOtp).not.toHaveBeenCalled();
    expect(serverMocks.createServerSupabase).not.toHaveBeenCalled();
  });

  test("rejects wrong content types and oversized bodies", async () => {
    const json = await POST(
      postRequest(validFields(), {
        contentType: "application/json",
        body: JSON.stringify(validFields()),
      }),
    );
    expect(json.status).toBe(415);
    expect((await json.json()).error.code).toBe("UNSUPPORTED_MEDIA_TYPE");
    expect(json.headers.get("cache-control")).toBe("private, no-store");

    const declared = await POST(
      postRequest(validFields(), { contentLength: "5000", body: "x".repeat(5000) }),
    );
    expect(declared.status).toBe(413);
    expect((await declared.json()).error.code).toBe("INVALID_REQUEST");

    const actual = await POST(
      postRequest(validFields(), { contentLength: "1", body: "x".repeat(5000) }),
    );
    expect(actual.status).toBe(413);
    expect(serverMocks.verifyOtp).not.toHaveBeenCalled();
  });

  test("ignores crafted redirect fields and keeps Location relative and allowlisted", async () => {
    const extras: Array<Record<string, string>> = [
      { next: "https://evil.invalid/steal" },
      { next: "//evil.invalid" },
      { next: "/reset-password" },
      { returnTo: "https://evil.invalid" },
      { redirect: "https://evil.invalid" },
    ];
    for (const extra of extras) {
      serverMocks.verifyOtp.mockResolvedValueOnce({
        data: { session: session(), user: { id: USER_ID } },
        error: null,
      });
      const response = await POST(postRequest(validFields(extra)));
      expect(response.headers.get("location")).toBe("/workspace");
      expect(response.headers.get("location")).not.toContain("evil");
      expect(response.headers.get("location")).not.toContain("reset-password");
      expect(response.headers.get("location")).not.toContain("http");
      expect(recoveryCookie(response)).toBe("");
    }
    serverMocks.verifyOtp.mockResolvedValueOnce({
      data: { session: session(), user: { id: USER_ID } },
      error: null,
    });
    const recovery = await POST(postRequest(validFields({ type: "recovery", next: "/workspace" })));
    expect(recovery.headers.get("location")).toBe("/reset-password");
    expect(recovery.headers.get("location")).not.toContain("http");
  });

  test("expired and reused tokens fail closed and concurrent verification yields one success", async () => {
    serverMocks.verifyOtp
      .mockResolvedValueOnce({ data: { session: session(), user: { id: USER_ID } }, error: null })
      .mockResolvedValueOnce({
        data: { session: null },
        error: { code: "otp_expired", message: "Email link is invalid or has expired" },
      });
    const [first, second] = await Promise.all([
      POST(postRequest(validFields())),
      POST(postRequest(validFields())),
    ]);
    expect(first.status).toBe(303);
    expect(second.status).toBe(303);
    expect(first.headers.get("location")).toBe("/workspace");
    expect(second.headers.get("location")).toBe("/auth/error?reason=link-expired");
    expect(serverMocks.verifyOtp).toHaveBeenCalledTimes(2);
    expect(recoveryCookie(first)).toBe("");
    expect(recoveryCookie(second)).toBe("");
    expect(second.headers.get("location")).not.toContain(TOKEN);

    // A reused recovery token cannot set a second recovery marker.
    serverMocks.verifyOtp.mockResolvedValueOnce({
      data: { session: null },
      error: { code: "otp_expired", message: "Email link is invalid or has expired" },
    });
    const reused = await POST(postRequest(validFields({ type: "recovery" })));
    expect(reused.headers.get("location")).toBe("/auth/error?reason=link-expired");
    expect(recoveryCookie(reused)).toBe("");
  });

  test("concurrent recovery requests set the recovery marker for the successful response only", async () => {
    serverMocks.verifyOtp
      .mockResolvedValueOnce({ data: { session: session(), user: { id: USER_ID } }, error: null })
      .mockResolvedValueOnce({ data: { session: null }, error: { code: "otp_expired" } });
    const [first, second] = await Promise.all([
      POST(postRequest(validFields({ type: "recovery" }))),
      POST(postRequest(validFields({ type: "recovery" }))),
    ]);
    const locations = [first.headers.get("location"), second.headers.get("location")].sort();
    expect(locations).toEqual(["/auth/error?reason=link-expired", "/reset-password"]);
    expect(recoveryCookie(first)).toContain(SESSION_ID);
    const failed = first.headers.get("location") === "/reset-password" ? second : first;
    const succeeded = failed === first ? second : first;
    expect(recoveryCookie(succeeded)).toContain(SESSION_ID);
    expect(recoveryCookie(failed)).toBe("");
  });

  test("fails closed when unconfigured", async () => {
    unconfigure();
    const response = await POST(postRequest(validFields()));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/auth/error?reason=unavailable");
    expect(serverMocks.createServerSupabase).not.toHaveBeenCalled();
    expect(serverMocks.verifyOtp).not.toHaveBeenCalled();
    expect(setCookie(response, CONFIRM_CSRF_COOKIE_NAME)).toContain("Max-Age=0");
  });

  test("never logs or reflects tokens, cookies, passwords or provider messages", async () => {
    const spies = [
      vi.spyOn(console, "log").mockImplementation(() => undefined),
      vi.spyOn(console, "info").mockImplementation(() => undefined),
      vi.spyOn(console, "warn").mockImplementation(() => undefined),
      vi.spyOn(console, "error").mockImplementation(() => undefined),
    ];
    const page = await GET(pageRequest(`?token_hash=${TOKEN}&type=email`));
    const pageHtml = await page.text();
    expect(pageHtml).not.toContain("provider-private");
    expect(pageHtml).not.toContain(KEY);
    expect(page.headers.get("location")).toBeNull();
    const ok = await POST(postRequest(validFields()));
    expect(ok.headers.get("location")).not.toContain(TOKEN);
    expect(await ok.text()).not.toContain(TOKEN);
    serverMocks.verifyOtp.mockResolvedValueOnce({
      data: { session: null },
      error: { code: "otp_expired", message: "provider-private-detail password-value" },
    });
    const failed = await POST(postRequest(validFields()));
    expect(failed.headers.get("location")).not.toContain("provider-private");
    expect(await failed.text()).not.toContain("provider-private");
    expect(failed.headers.getSetCookie().join("\n")).not.toContain(TOKEN);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});
