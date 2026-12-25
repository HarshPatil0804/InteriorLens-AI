// Pure, allowlisted navigation helpers shared by client, proxy and routes.
export const ALLOWED_NEXT_PATHS = ["/workspace", "/reset-password"] as const;
export const SIGN_IN_REASONS = ["signin-required", "session-expired", "signed-out", "unavailable"] as const;

export type SignInReason = (typeof SIGN_IN_REASONS)[number];

export const SIGN_IN_REASON_MESSAGES: Record<SignInReason, { title: string; message: string }> = {
  "signin-required": { title: "Sign in required", message: "Sign in to open your workspace." },
  "session-expired": { title: "Your session has expired", message: "Sign in again to continue." },
  "signed-out": { title: "You have been signed out", message: "Sign in again to open your workspace." },
  unavailable: {
    title: "Authentication is not configured",
    message: "This installation is not connected to an authentication provider yet.",
  },
};

export const AUTH_CACHE_HEADERS = {
  "Cache-Control": "private, no-store",
  Pragma: "no-cache",
  Expires: "0",
} as const;

export function safeNextPath(value: unknown, fallback = "/workspace"): string {
  return typeof value === "string" && (ALLOWED_NEXT_PATHS as readonly string[]).includes(value)
    ? value
    : fallback;
}

export function safeSignInReason(value: unknown): SignInReason | null {
  return typeof value === "string" && (SIGN_IN_REASONS as readonly string[]).includes(value)
    ? (value as SignInReason)
    : null;
}

export function isProtectedPath(pathname: string): boolean {
  return pathname === "/workspace" || pathname.startsWith("/workspace/");
}

// CSRF check for cookie-authenticated state changes: the Origin host must match
// the request Host. Loopback aliases are equivalent on the same port because
// Next.js can normalize 127.0.0.1 to localhost in the request URL. Other hosts
// require an exact match.
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function isSameOriginRequest(
  origin: string | null,
  hostHeader: string | null,
  fallbackHost: string,
): boolean {
  if (!origin || origin === "null") return false;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) return false;
  const host = (hostHeader?.trim() || fallbackHost).trim().toLowerCase();
  if (!host || /[\s,/]/.test(host)) return false;
  let candidate: URL;
  try {
    candidate = new URL(`${parsed.protocol}//${host}`);
  } catch {
    return false;
  }
  if (candidate.host.toLowerCase() === parsed.host.toLowerCase()) return true;
  return (
    LOOPBACK_HOSTS.has(candidate.hostname) &&
    LOOPBACK_HOSTS.has(parsed.hostname) &&
    candidate.port === parsed.port
  );
}

export function isAuthCookieName(name: string): boolean {
  return name.startsWith("sb-") && name.includes("-auth-token");
}

export function hasAuthCookie(names: readonly string[]): boolean {
  return names.some(isAuthCookieName);
}

export function signInHref(reason: Exclude<SignInReason, "unavailable"> | "unavailable", next = "/workspace"): string {
  const safeReason: SignInReason = SIGN_IN_REASONS.includes(reason) ? reason : "signin-required";
  return `/sign-in?next=${encodeURIComponent(safeNextPath(next))}&reason=${encodeURIComponent(safeReason)}`;
}
