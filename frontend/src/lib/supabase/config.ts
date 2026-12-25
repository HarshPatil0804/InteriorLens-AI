// Server-side validation of public Supabase client settings. No secret or
// service-role key is ever read. Values are read at runtime, not build time.
export type SupabaseConfig = { url: string; publishableKey: string };

export type SupabaseConfigResult =
  | { status: "configured"; config: SupabaseConfig }
  | { status: "unconfigured" }
  | { status: "invalid" };

const PUBLISHABLE_KEY = /^sb_publishable_[A-Za-z0-9_-]{10,246}$/;
const HOSTNAME = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;

export function validateSupabaseConfig(
  rawUrl: string | undefined,
  rawKey: string | undefined,
  options: { allowLoopbackHttp?: boolean } = {},
): SupabaseConfigResult {
  const url = typeof rawUrl === "string" ? rawUrl.trim() : "";
  const key = typeof rawKey === "string" ? rawKey.trim() : "";
  if (!url && !key) return { status: "unconfigured" };
  if (!url || !key) return { status: "invalid" };
  if (url.length > 2048 || !PUBLISHABLE_KEY.test(key)) return { status: "invalid" };
  if (/\s/.test(url) || [...url].some((char) => { const code = char.charCodeAt(0); return code < 32 || code === 127; })) {
    return { status: "invalid" };
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { status: "invalid" };
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) return { status: "invalid" };
  if (parsed.pathname !== "/" || parsed.port === "0") return { status: "invalid" };
  const host = parsed.hostname;
  if (parsed.protocol === "https:") {
    if (host === "localhost" || IPV4.test(host) || host.includes(":") || !HOSTNAME.test(host)) {
      return { status: "invalid" };
    }
  } else if (
    !(
      parsed.protocol === "http:" &&
      options.allowLoopbackHttp === true &&
      host === "127.0.0.1" &&
      parsed.port !== ""
    )
  ) {
    return { status: "invalid" };
  }
  return { status: "configured", config: { url: parsed.origin, publishableKey: key } };
}

export function readSupabaseEnv(
  env: Record<string, string | undefined>,
  options: { allowLoopbackHttp?: boolean } = {},
): SupabaseConfigResult {
  // Bracket access keeps the read dynamic on the server. NEXT_PUBLIC_* values
  // are passed to browser components as props, never inlined by the bundler.
  return validateSupabaseConfig(
    env["NEXT_PUBLIC_SUPABASE_URL"],
    env["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"],
    options,
  );
}

export function getSupabaseConfig(): SupabaseConfigResult {
  const env = process.env as Record<string, string | undefined>;
  return readSupabaseEnv(env, { allowLoopbackHttp: env.NODE_ENV !== "production" });
}
