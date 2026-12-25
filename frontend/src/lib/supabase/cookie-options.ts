// Session cookies must stay readable by the official @supabase/ssr browser
// client, so httpOnly is false. SameSite=Lax limits cross-site sending and
// Secure is applied whenever the page or request uses HTTPS.
export type SupabaseCookieOptions = {
  path: string;
  sameSite: "lax";
  httpOnly: false;
  secure: boolean;
};

export function supabaseCookieOptions(secure: boolean): SupabaseCookieOptions {
  return { path: "/", sameSite: "lax", httpOnly: false, secure };
}
