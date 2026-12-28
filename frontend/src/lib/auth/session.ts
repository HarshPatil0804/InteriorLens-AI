import { getSupabaseConfig } from "@/lib/supabase/config";
import { createServerSupabase } from "@/lib/supabase/server";

// Server-only session verification for pages and route handlers. Tokens stay
// in server memory and are never returned to browser code.
export type VerifiedSession =
  | { status: "authenticated"; accessToken: string; userId: string }
  | { status: "unauthenticated" }
  | { status: "unavailable" };

const TOKEN_PART = /^[A-Za-z0-9_-]+$/;

function isForwardableAccessToken(token: unknown): token is string {
  if (typeof token !== "string" || token.length === 0 || token.length > 8192 || /\s/.test(token)) {
    return false;
  }
  const parts = token.split(".");
  return parts.length === 3 && parts.every((part) => TOKEN_PART.test(part));
}

export async function getVerifiedSession(
  options: { secure?: boolean } = {},
): Promise<VerifiedSession> {
  const result = getSupabaseConfig();
  if (result.status !== "configured") return { status: "unavailable" };
  try {
    const supabase = await createServerSupabase(result.config, { secure: options.secure === true });
    const { data, error } = await supabase.auth.getClaims();
    if (error || typeof data?.claims?.sub !== "string" || data.claims.sub.length === 0) {
      return { status: "unauthenticated" };
    }
    const { data: sessionData } = await supabase.auth.getSession();
    const session = sessionData.session;
    if (
      !session ||
      session.user.id !== data.claims.sub ||
      !isForwardableAccessToken(session.access_token)
    ) {
      return { status: "unauthenticated" };
    }
    return {
      status: "authenticated",
      accessToken: session.access_token,
      userId: data.claims.sub,
    };
  } catch {
    return { status: "unauthenticated" };
  }
}
