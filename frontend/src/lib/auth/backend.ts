// Server-side forwarding of a verified access token to the fixed FastAPI origin.
// Refresh tokens are never forwarded, and no destination is client-controlled.
const DEFAULT_ORIGIN = "http://127.0.0.1:8000";
const CONTRACT_VERSION = "2.3.0";
const MAX_RESPONSE_BYTES = 4096;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TOKEN_PART = /^[A-Za-z0-9_-]+$/;

export type BackendIdentity =
  | { status: "authenticated"; user: { id: string; email: string | null } }
  | { status: "unauthenticated" }
  | { status: "unavailable" };

export function isForwardableAccessToken(token: unknown): token is string {
  if (typeof token !== "string" || token.length === 0 || token.length > 8192 || /\s/.test(token)) {
    return false;
  }
  const parts = token.split(".");
  return parts.length === 3 && parts.every((part) => TOKEN_PART.test(part));
}

function parseIdentity(text: string): { id: string; email: string | null } | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
  const root = data as Record<string, unknown>;
  if (Object.keys(root).length !== 1 || !("user" in root)) return null;
  const user = root.user;
  if (typeof user !== "object" || user === null || Array.isArray(user)) return null;
  const entry = user as Record<string, unknown>;
  const keys = Object.keys(entry).sort();
  if (keys.length !== 2 || keys[0] !== "email" || keys[1] !== "id") return null;
  const { id, email } = entry;
  if (typeof id !== "string" || !UUID.test(id)) return null;
  if (email !== null && (typeof email !== "string" || email.length === 0 || email.length > 320)) {
    return null;
  }
  return { id, email: email as string | null };
}

export async function fetchBackendIdentity(
  accessToken: string,
  options: { origin?: string; signal?: AbortSignal } = {},
): Promise<BackendIdentity> {
  const configured = options.origin ?? process.env.INTERIORLENS_BACKEND_ORIGIN ?? DEFAULT_ORIGIN;
  if (configured !== DEFAULT_ORIGIN || !isForwardableAccessToken(accessToken)) {
    return { status: "unavailable" };
  }
  if (options.signal?.aborted) return { status: "unavailable" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  const cancel = () => controller.abort();
  options.signal?.addEventListener("abort", cancel, { once: true });
  try {
    const response = await fetch(configured + "/auth/me", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Contract-Version": CONTRACT_VERSION,
      },
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: controller.signal,
    });
    if (response.status === 401) return { status: "unauthenticated" };
    if (response.status !== 200) return { status: "unavailable" };
    const contentType = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (
      contentType !== "application/json" ||
      response.headers.get("cache-control") !== "no-store" ||
      response.headers.get("contract-version") !== CONTRACT_VERSION
    ) {
      return { status: "unavailable" };
    }
    if (!response.body) return { status: "unavailable" };
    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let bytes = 0;
    let text = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > MAX_RESPONSE_BYTES) return { status: "unavailable" };
      text += decoder.decode(value, { stream: true });
    }
    const user = parseIdentity(text + decoder.decode());
    return user ? { status: "authenticated", user } : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", cancel);
    controller.abort();
  }
}
