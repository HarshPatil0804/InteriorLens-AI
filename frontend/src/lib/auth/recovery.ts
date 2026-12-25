// Password-recovery context helpers. The official Supabase PKCE flow stores a
// recovery marker with the code verifier, and exchangeCodeForSession reports
// redirectType "recovery". The callback records that context in a short-lived
// cookie bound to the verified access token's session_id. A normal sign-in
// session has a different session_id and no matching marker.
export const RECOVERY_COOKIE_NAME = "il-recovery";
export const RECOVERY_COOKIE_MAX_AGE_SECONDS = 3600;

const CANONICAL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_TOKEN_LENGTH = 8192;

export type RecoveryCookieOptions = {
  path: string;
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  maxAge: number;
};

export function normalizeSessionId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const lower = value.toLowerCase();
  return CANONICAL_UUID.test(lower) ? lower : null;
}

export function recoveryCookieOptions(secure: boolean): RecoveryCookieOptions {
  return {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure,
    maxAge: RECOVERY_COOKIE_MAX_AGE_SECONDS,
  };
}

// Reads only the session_id claim from a freshly exchanged access token so the
// marker can be bound to it. The reset page compares it with claims verified
// by getClaims(); this value is never trusted on its own.
export function sessionIdFromAccessToken(token: unknown): string | null {
  if (typeof token !== "string" || token.length === 0 || token.length > MAX_TOKEN_LENGTH) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const payload: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return null;
    return normalizeSessionId((payload as Record<string, unknown>).session_id);
  } catch {
    return null;
  }
}
