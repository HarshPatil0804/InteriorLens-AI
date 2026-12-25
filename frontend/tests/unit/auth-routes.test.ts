// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const serverMocks = vi.hoisted(() => ({
  createServerSupabase: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabase: serverMocks.createServerSupabase,
}));

import { GET as callback } from "@/app/auth/callback/route";
import { POST as signout } from "@/app/auth/signout/route";
import { RECOVERY_COOKIE_MAX_AGE_SECONDS, RECOVERY_COOKIE_NAME } from "@/lib/auth/recovery";

const PROVIDER_URL = "https://project-ref.supabase.co";
const KEY = "sb_publishable_test_key_1234567890";
const ORIGIN = "http://localhost:3000";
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

function normalExchange(redirectType: string | null = null) {
  return {
    data: {
      redirectType,
      session: { access_token: accessToken({ sub: USER_ID, session_id: SESSION_ID }) },
    },
    error: null,
  };
}

function recoveryExchange(sessionId: string | null = SESSION_ID) {
  const payload = sessionId === null ? { sub: USER_ID } : { sub: USER_ID, session_id: sessionId };
  return {
    data: { redirectType: "recovery", session: { access_token: accessToken(payload) } },
    error: null,
  };
}

function client() {
  serverMocks.exchangeCodeForSession.mockResolvedValue(normalExchange());
  serverMocks.signOut.mockResolvedValue({ error: null });
  serverMocks.createServerSupabase.mockResolvedValue({
    auth: {
      exchangeCodeForSession: serverMocks.exchangeCodeForSession,
      signOut: serverMocks.signOut,
    },
  });
}

function cookieHeader(...pairs: string[]) {
  return { headers: { cookie: pairs.join("; ") } };
}

beforeEach(() => {
  vi.clearAllMocks();
  configure();
  client();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function locationHeader(response: Response): string {
  return response.headers.get("location") ?? "";
}

function locationOf(response: Response): URL {
  return new URL(locationHeader(response), ORIGIN);
}

function recoveryCookie(response: Response): string {
  return response.headers.getSetCookie().find((cookie) => cookie.startsWith(`${RECOVERY_COOKIE_NAME}=`)) ?? "";
}

describe("GET /auth/callback", () => {
  test("exchanges a PKCE code and redirects with a relative allowlisted Location", async () => {
    const response = await callback(new NextRequest(`${ORIGIN}/auth/callback?code=abc123&next=/workspace`));
    expect(response.status).toBe(303);
    expect(locationHeader(response)).toBe("/workspace");
    expect(locationHeader(response)).not.toContain("localhost");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(serverMocks.exchangeCodeForSession).toHaveBeenCalledWith("abc123");
    expect(serverMocks.createServerSupabase).toHaveBeenCalledWith(
      { url: PROVIDER_URL, publishableKey: KEY },
      { secure: false },
    );
    expect(locationHeader(response)).not.toContain("abc123");
    expect(recoveryCookie(response)).toBe("");
  });

  test("ignores external, protocol-relative and unknown redirect destinations", async () => {
    for (const next of [
      "/workspace",
      "https://evil.invalid",
      "//evil.invalid",
      "/\\evil.invalid",
      "/workspace/../admin",
      "javascript:alert(1)",
      "/admin",
      "",
    ]) {
      const response = await callback(
        new NextRequest(`${ORIGIN}/auth/callback?code=abc123&next=${encodeURIComponent(next)}`),
      );
      expect(locationHeader(response)).toBe("/workspace");
      const target = locationOf(response);
      expect(target.origin).toBe(ORIGIN);
      expect(["/workspace", "/reset-password"]).toContain(target.pathname);
    }
  });

  test("opens the reset screen only for an official recovery PKCE exchange", async () => {
    // A normal code with a crafted next parameter must not open the reset screen.
    const crafted = await callback(new NextRequest(`${ORIGIN}/auth/callback?code=abc123&next=/reset-password`));
    expect(locationHeader(crafted)).toBe("/auth/error?reason=link-invalid");
    expect(recoveryCookie(crafted)).toBe("");

    // Recovery exchanges mark only the matching session id and redirect with a relative path.
    serverMocks.exchangeCodeForSession.mockResolvedValueOnce(recoveryExchange());
    const recovered = await callback(new NextRequest(`${ORIGIN}/auth/callback?code=abc123&next=/reset-password`));
    expect(locationHeader(recovered)).toBe("/reset-password");
    const cookie = recoveryCookie(recovered);
    expect(cookie).toContain(`${RECOVERY_COOKIE_NAME}=${SESSION_ID}`);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=lax");
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain(`Max-Age=${RECOVERY_COOKIE_MAX_AGE_SECONDS}`);
    expect(cookie).not.toContain("Secure");

    // Recovery links always land on the reset screen, even when next asks for the workspace.
    serverMocks.exchangeCodeForSession.mockResolvedValueOnce(recoveryExchange());
    const forced = await callback(new NextRequest(`${ORIGIN}/auth/callback?code=abc123&next=/workspace`));
    expect(locationHeader(forced)).toBe("/reset-password");
    expect(recoveryCookie(forced)).toContain(`${RECOVERY_COOKIE_NAME}=${SESSION_ID}`);

    // HTTPS requests mark the recovery cookie Secure.
    serverMocks.exchangeCodeForSession.mockResolvedValueOnce(recoveryExchange());
    const secure = await callback(new NextRequest("https://app.example.test/auth/callback?code=abc123"));
    expect(locationHeader(secure)).toBe("/reset-password");
    expect(recoveryCookie(secure)).toContain("Secure");
    expect(serverMocks.createServerSupabase).toHaveBeenLastCalledWith(
      { url: PROVIDER_URL, publishableKey: KEY },
      { secure: true },
    );

    // A recovery response without a usable session id fails closed.
    for (const sessionId of [null, "not-a-uuid", "00000000-0000-0000-0000-00000000000"]) {
      serverMocks.exchangeCodeForSession.mockResolvedValueOnce(recoveryExchange(sessionId));
      const broken = await callback(new NextRequest(`${ORIGIN}/auth/callback?code=abc123&next=/reset-password`));
      expect(locationHeader(broken)).toBe("/auth/error?reason=link-invalid");
      expect(recoveryCookie(broken)).toBe("");
    }
  });

  test("maps provider and exchange errors to safe internal error pages", async () => {
    const expired = await callback(new NextRequest(`${ORIGIN}/auth/callback?error_code=otp_expired&error_description=private-canary`));
    expect(locationHeader(expired)).toBe("/auth/error?reason=link-expired");
    expect(locationHeader(expired)).not.toContain("private-canary");
    expect(recoveryCookie(expired)).toBe("");

    const missing = await callback(new NextRequest(`${ORIGIN}/auth/callback?next=/workspace`));
    expect(locationHeader(missing)).toBe("/auth/error?reason=link-invalid");
    expect(serverMocks.exchangeCodeForSession).not.toHaveBeenCalled();

    const malformed = await callback(new NextRequest(`${ORIGIN}/auth/callback?code=${encodeURIComponent("a b")}`));
    expect(locationHeader(malformed)).toBe("/auth/error?reason=link-invalid");

    serverMocks.exchangeCodeForSession.mockResolvedValueOnce({ error: { code: "otp_expired", message: "provider-private" } });
    const exchangeExpired = await callback(new NextRequest(`${ORIGIN}/auth/callback?code=abc123`));
    expect(locationHeader(exchangeExpired)).toBe("/auth/error?reason=link-expired");

    serverMocks.exchangeCodeForSession.mockResolvedValueOnce({ error: { code: "invalid_grant", message: "provider-private" } });
    const exchangeInvalid = await callback(new NextRequest(`${ORIGIN}/auth/callback?code=abc123`));
    expect(locationHeader(exchangeInvalid)).toBe("/auth/error?reason=link-invalid");
    expect(locationHeader(exchangeInvalid)).not.toContain("provider-private");

    serverMocks.exchangeCodeForSession.mockRejectedValueOnce(new Error("network provider-private"));
    const thrown = await callback(new NextRequest(`${ORIGIN}/auth/callback?code=abc123`));
    expect(locationHeader(thrown)).toBe("/auth/error?reason=callback-failed");
    expect(locationHeader(thrown)).not.toContain("provider-private");
  });

  test("fails closed when the provider is not configured", async () => {
    unconfigure();
    const response = await callback(new NextRequest(`${ORIGIN}/auth/callback?code=abc123`));
    expect(locationHeader(response)).toBe("/auth/error?reason=unavailable");
    expect(serverMocks.createServerSupabase).not.toHaveBeenCalled();
  });
});

describe("POST /auth/signout", () => {
  test("requires a same-origin Origin header", async () => {
    const rejected: Array<Record<string, string>> = [
      {},
      { origin: "https://evil.invalid" },
      { origin: "null" },
      { origin: "http://127.0.0.1:3001" },
    ];
    for (const headers of rejected) {
      const response = await signout(new NextRequest(`${ORIGIN}/auth/signout`, { method: "POST", headers }));
      expect(response.status).toBe(403);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      const body = await response.json();
      expect(body.error.code).toBe("FORBIDDEN");
      expect(JSON.stringify(body)).not.toContain("evil");
    }
    expect(serverMocks.signOut).not.toHaveBeenCalled();
  });

  test("signs out the local session, clears auth and recovery cookies and redirects relatively", async () => {
    const response = await signout(
      new NextRequest(`${ORIGIN}/auth/signout`, {
        method: "POST",
        headers: {
          origin: ORIGIN,
          ...cookieHeader(
            "sb-project-auth-token=secret-token",
            "sb-project-auth-token.0=chunk",
            `${RECOVERY_COOKIE_NAME}=${SESSION_ID}`,
            "prefs=light",
          ).headers,
        },
      }),
    );
    expect(response.status).toBe(303);
    expect(locationHeader(response)).toBe("/sign-in?reason=signed-out");
    expect(locationHeader(response)).not.toContain("localhost");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(serverMocks.signOut).toHaveBeenCalledWith({ scope: "local" });
    const cookies = response.headers.getSetCookie().join("\n");
    expect(cookies).toContain("sb-project-auth-token=;");
    expect(cookies).toContain("sb-project-auth-token.0=;");
    expect(cookies).toContain(`${RECOVERY_COOKIE_NAME}=;`);
    expect(cookies).not.toContain("prefs=");
    expect(locationHeader(response)).not.toContain("secret-token");
  });

  test("clears auth cookies even when provider sign-out fails", async () => {
    serverMocks.signOut.mockRejectedValueOnce(new Error("provider-private"));
    const response = await signout(
      new NextRequest(`${ORIGIN}/auth/signout`, {
        method: "POST",
        headers: { origin: ORIGIN, ...cookieHeader("sb-project-auth-token=secret-token").headers },
      }),
    );
    expect(response.status).toBe(303);
    expect(response.headers.getSetCookie().join("\n")).toContain("sb-project-auth-token=;");
    expect(locationHeader(response)).not.toContain("provider-private");
  });

  test("redirects to the unavailable state when not configured", async () => {
    unconfigure();
    const response = await signout(
      new NextRequest(`${ORIGIN}/auth/signout`, { method: "POST", headers: { origin: ORIGIN } }),
    );
    expect(response.status).toBe(303);
    expect(locationHeader(response)).toBe("/sign-in?reason=unavailable");
    expect(serverMocks.createServerSupabase).not.toHaveBeenCalled();
  });
});
