// @vitest-environment node
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { authErrorMessage, callbackErrorReason, safeAuthErrorReason } from "@/lib/auth/messages";
import {
  AUTH_CACHE_HEADERS,
  hasAuthCookie,
  isAuthCookieName,
  isProtectedPath,
  isSameOriginRequest,
  safeNextPath,
  safeSignInReason,
  signInHref,
} from "@/lib/auth/redirect";
import { getSupabaseConfig, readSupabaseEnv, validateSupabaseConfig } from "@/lib/supabase/config";
import { supabaseCookieOptions } from "@/lib/supabase/cookie-options";
import {
  normalizeSessionId,
  RECOVERY_COOKIE_MAX_AGE_SECONDS,
  RECOVERY_COOKIE_NAME,
  recoveryCookieOptions,
  sessionIdFromAccessToken,
} from "@/lib/auth/recovery";

const URL = "https://project-ref.supabase.co";
const KEY = "sb_publishable_test_key_1234567890";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Supabase configuration validation", () => {
  test("empty settings mean unconfigured", () => {
    expect(validateSupabaseConfig(undefined, undefined)).toEqual({ status: "unconfigured" });
    expect(validateSupabaseConfig("", "")).toEqual({ status: "unconfigured" });
    expect(validateSupabaseConfig("  ", "  ")).toEqual({ status: "unconfigured" });
  });

  test("partial settings are invalid", () => {
    expect(validateSupabaseConfig(URL, "")).toEqual({ status: "invalid" });
    expect(validateSupabaseConfig("", KEY)).toEqual({ status: "invalid" });
  });

  test("accepts only HTTPS public origins with a publishable key", () => {
    expect(validateSupabaseConfig(URL + "/", KEY)).toEqual({
      status: "configured",
      config: { url: URL, publishableKey: KEY },
    });
    expect(validateSupabaseConfig("  " + URL + "  ", " " + KEY + " ")).toEqual({
      status: "configured",
      config: { url: URL, publishableKey: KEY },
    });
  });

  test.each([
    // Synthetic invalid fixtures are assembled at runtime so the literal forms are not stored in the repository.
    ["legacy anon JWT key", URL, "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9" + "." + "eyJyb2xlIjoiYW5vbiJ9.signature"],
    ["secret key", URL, "sb_" + "secret_" + "1234567890abcdefghijklmnop"],
    ["publishable prefix missing", URL, "sb_publishable_"],
    ["publishable key too short", URL, "sb_publishable_short"],
    ["publishable key too long", URL, "sb_publishable_" + "a".repeat(300)],
    ["publishable key with spaces", URL, "sb_publishable_abc def ghijkl"],
    ["HTTP external origin", "http://project-ref.supabase.co", KEY],
    ["localhost HTTPS", "https://localhost", KEY],
    ["IP HTTPS", "https://127.0.0.1", KEY],
    ["IP v6 HTTPS", "https://[::1]", KEY],
    ["userinfo", "https://user:pass@project-ref.supabase.co", KEY],
    ["path", URL + "/auth/v1", KEY],
    ["query", URL + "?x=1", KEY],
    ["fragment", URL + "#x", KEY],
    ["port zero", URL + ":0", KEY],
    ["loopback without explicit port", "http://127.0.0.1", KEY],
    ["loopback with port zero", "http://127.0.0.1:0", KEY],
    ["malformed URL", "not a url", KEY],
    ["javascript scheme", "javascript:alert(1)", KEY],
    ["underscore host", "https://project_ref.supabase.co", KEY],
    ["whitespace inside URL", "https://project-ref.supabase.co/pa th", KEY],
  ])("rejects %s", (_name, url, key) => {
    expect(validateSupabaseConfig(url, key)).toEqual({ status: "invalid" });
  });

  test("loopback HTTP is allowed only when explicitly enabled for local CLI", () => {
    const local = "http://127.0.0.1:54321";
    expect(validateSupabaseConfig(local, KEY)).toEqual({ status: "invalid" });
    expect(validateSupabaseConfig(local, KEY, { allowLoopbackHttp: true })).toEqual({
      status: "configured",
      config: { url: local, publishableKey: KEY },
    });
    expect(validateSupabaseConfig("http://localhost:54321", KEY, { allowLoopbackHttp: true })).toEqual({ status: "invalid" });
    expect(validateSupabaseConfig("http://127.0.0.1", KEY, { allowLoopbackHttp: true })).toEqual({ status: "invalid" });
    expect(validateSupabaseConfig("http://127.0.0.1:0", KEY, { allowLoopbackHttp: true })).toEqual({ status: "invalid" });
  });

  test("reads the documented runtime environment names only", () => {
    const env = {
      NEXT_PUBLIC_SUPABASE_URL: URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: KEY,
      SUPABASE_SERVICE_ROLE_KEY: "ignored-service-role",
    };
    expect(readSupabaseEnv(env)).toEqual({ status: "configured", config: { url: URL, publishableKey: KEY } });
    expect(JSON.stringify(readSupabaseEnv(env))).not.toContain("ignored");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", URL);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", KEY);
    expect(getSupabaseConfig()).toEqual({ status: "configured", config: { url: URL, publishableKey: KEY } });
  });

  test("cookie options keep SameSite Lax, non-HttpOnly browser access and Secure on HTTPS", () => {
    expect(supabaseCookieOptions(true)).toEqual({ path: "/", sameSite: "lax", httpOnly: false, secure: true });
    expect(supabaseCookieOptions(false)).toEqual({ path: "/", sameSite: "lax", httpOnly: false, secure: false });
  });
});

describe("redirect safety", () => {
  test("only allowlisted internal destinations are accepted", () => {
    expect(safeNextPath("/workspace")).toBe("/workspace");
    expect(safeNextPath("/reset-password")).toBe("/reset-password");
    for (const value of [
      "https://evil.invalid",
      "//evil.invalid",
      "/workspace/../admin",
      "/admin",
      "javascript:alert(1)",
      "/workspace?x=1",
      "",
      null,
      undefined,
      ["/workspace"],
    ]) {
      expect(safeNextPath(value)).toBe("/workspace");
    }
    expect(safeNextPath("https://evil.invalid", "/reset-password")).toBe("/reset-password");
  });

  test("sign-in links use only allowlisted reasons and next paths", () => {
    expect(signInHref("session-expired", "/workspace")).toBe("/sign-in?next=%2Fworkspace&reason=session-expired");
    expect(signInHref("unavailable", "/workspace")).toBe("/sign-in?next=%2Fworkspace&reason=unavailable");
    expect(signInHref("session-expired", "https://evil.invalid")).toBe("/sign-in?next=%2Fworkspace&reason=session-expired");
    expect(safeSignInReason("signed-out")).toBe("signed-out");
    expect(safeSignInReason("external")).toBeNull();
    expect(safeSignInReason(["signed-out"])).toBeNull();
  });

  test("same-origin check compares Origin host with the Host header", () => {
    expect(isSameOriginRequest("http://127.0.0.1:3000", "127.0.0.1:3000", "localhost:3000")).toBe(true);
    expect(isSameOriginRequest("https://app.example.test", "app.example.test", "localhost:3000")).toBe(true);
    expect(isSameOriginRequest("http://127.0.0.1:3000", null, "127.0.0.1:3000")).toBe(true);
    // Next.js can normalize a loopback request host to localhost.
    expect(isSameOriginRequest("http://127.0.0.1:3000", null, "localhost:3000")).toBe(true);
    expect(isSameOriginRequest("http://localhost:3000", "127.0.0.1:3000", "")).toBe(true);
    expect(isSameOriginRequest("http://127.0.0.1:3000", "localhost:3000", "")).toBe(true);
    expect(isSameOriginRequest("http://127.0.0.1:3001", "localhost:3000", "")).toBe(false);
    expect(isSameOriginRequest("https://app.example.test", "localhost", "")).toBe(false);
    for (const [origin, host] of [
      [null, "127.0.0.1:3000"],
      ["null", "127.0.0.1:3000"],
      ["https://evil.invalid", "127.0.0.1:3000"],
      ["http://127.0.0.1:3001", "127.0.0.1:3000"],
      ["http://127.0.0.1:3000", "127.0.0.1:3000.evil.invalid"],
      ["http://user:pass@127.0.0.1:3000", "127.0.0.1:3000"],
      ["http://127.0.0.1:3000/path", "127.0.0.1:3000"],
      ["javascript:alert(1)", "127.0.0.1:3000"],
      ["http://127.0.0.1:3000", "127.0.0.1:3000, evil.invalid"],
      ["http://127.0.0.1:3000", ""],
    ] as const) {
      expect(isSameOriginRequest(origin, host, "")).toBe(false);
    }
  });

  test("protected paths and auth cookie detection", () => {
    expect(isProtectedPath("/workspace")).toBe(true);
    expect(isProtectedPath("/workspace/")).toBe(true);
    expect(isProtectedPath("/workspace/settings")).toBe(true);
    expect(isProtectedPath("/sign-in")).toBe(false);
    expect(isProtectedPath("/workspace-public")).toBe(false);
    expect(isAuthCookieName("sb-project-auth-token")).toBe(true);
    expect(isAuthCookieName("sb-project-auth-token.0")).toBe(true);
    expect(isAuthCookieName("other")).toBe(false);
    expect(hasAuthCookie(["prefs", "sb-x-auth-token"])).toBe(true);
    expect(hasAuthCookie(["prefs"])).toBe(false);
    expect(AUTH_CACHE_HEADERS["Cache-Control"]).toBe("private, no-store");
  });
});

describe("password recovery context helpers", () => {
  const SESSION_ID = "8a1c2b3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
  function token(payload: unknown): string {
    const part = Buffer.from(JSON.stringify(payload)).toString("base64url");
    return `header.${part}.signature`;
  }

  test("reads only a canonical session id from an access token payload", () => {
    expect(sessionIdFromAccessToken(token({ sub: "user", session_id: SESSION_ID }))).toBe(SESSION_ID);
    expect(sessionIdFromAccessToken(token({ sub: "user", session_id: SESSION_ID.toUpperCase() }))).toBe(SESSION_ID);
    expect(sessionIdFromAccessToken(token({ sub: "user" }))).toBeNull();
    expect(sessionIdFromAccessToken(token({ session_id: "not-a-uuid" }))).toBeNull();
    expect(sessionIdFromAccessToken(token(["array"]))).toBeNull();
    expect(sessionIdFromAccessToken("not.a.jwt")).toBeNull();
    expect(sessionIdFromAccessToken("a." + "x".repeat(9000) + ".c")).toBeNull();
    expect(sessionIdFromAccessToken(undefined)).toBeNull();
    expect(normalizeSessionId(SESSION_ID.toUpperCase())).toBe(SESSION_ID);
    expect(normalizeSessionId("../" + SESSION_ID)).toBeNull();
  });

  test("recovery cookie is HttpOnly, Lax, root-scoped and bounded", () => {
    expect(RECOVERY_COOKIE_NAME).toBe("il-recovery");
    expect(recoveryCookieOptions(true)).toEqual({
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: true,
      maxAge: RECOVERY_COOKIE_MAX_AGE_SECONDS,
    });
    expect(recoveryCookieOptions(false).secure).toBe(false);
    expect(RECOVERY_COOKIE_MAX_AGE_SECONDS).toBeLessThanOrEqual(3600);
  });
});

describe("safe provider messages", () => {
  test("maps errors to generic messages without provider text", () => {
    expect(authErrorMessage({ code: "invalid_credentials", status: 400 }, "signin")).toBe("Email or password is incorrect.");
    expect(authErrorMessage({ code: "email_not_confirmed", status: 400 }, "signin")).toBe("Confirm your email address before signing in.");
    expect(authErrorMessage({ code: "over_request_rate_limit", status: 429 }, "signin")).toBe("Too many attempts. Wait a minute and try again.");
    expect(authErrorMessage({ code: "weak_password", status: 422 }, "signup")).toBe("Choose a stronger password with at least 8 characters.");
    expect(authErrorMessage({ code: "same_password", status: 422 }, "password-update")).toBe("Choose a password different from your current one.");
    expect(authErrorMessage({ code: "session_not_found", status: 401 }, "password-update")).toBe("Your reset session has expired. Request a new reset link.");
    expect(authErrorMessage({ name: "AuthRetryableFetchError", status: 0 }, "signin")).toBe("Authentication is unavailable right now. Try again later.");
    expect(authErrorMessage({ code: "unexpected", status: 500 }, "signin")).toBe("Authentication is unavailable right now. Try again later.");
    expect(authErrorMessage({ code: "signup_disabled", status: 422 }, "signup")).toBe("Email sign-in is unavailable right now.");
    expect(authErrorMessage(null, "signin")).toBe("Authentication could not be completed. Try again.");
    expect(authErrorMessage({ code: "provider_text", status: 400 }, "signin")).not.toContain("provider_text");
  });

  test("callback error classification and allowlisting", () => {
    expect(callbackErrorReason("otp_expired")).toBe("link-expired");
    expect(callbackErrorReason("access_denied")).toBe("link-invalid");
    expect(callbackErrorReason("invalid_request")).toBe("link-invalid");
    expect(callbackErrorReason("something_else")).toBe("callback-failed");
    expect(callbackErrorReason(undefined)).toBe("callback-failed");
    expect(safeAuthErrorReason("link-expired")).toBe("link-expired");
    expect(safeAuthErrorReason("<script>alert(1)</script>")).toBeNull();
  });
});

describe("public repository secret scan for frontend source", () => {
  test("no secret key names or private provider settings appear in source", () => {
    const root = path.resolve(process.cwd(), "src");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const full = path.join(dir, entry);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx|css|mjs)$/.test(entry)) files.push(full);
      }
    };
    walk(root);
    const forbidden = [
      "SUPABASE_SERVICE_ROLE_KEY",
      "SUPABASE_SECRET_KEY",
      "SUPABASE_JWT_SECRET",
      "service_role",
      "sb_secret_",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "localStorage",
    ];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const marker of forbidden) {
        expect(text, `${path.relative(root, file)} contains ${marker}`).not.toContain(marker);
      }
    }
  });
});
