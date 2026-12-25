import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { fetchBackendIdentity } from "@/lib/auth/backend";
import { signInHref } from "@/lib/auth/redirect";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function WorkspacePage() {
  const result = getSupabaseConfig();
  if (result.status !== "configured") redirect(signInHref("unavailable", "/workspace"));
  const supabase = await createServerSupabase(result.config);
  let accessToken: string | null = null;
  try {
    const { data, error } = await supabase.auth.getClaims();
    if (!error && typeof data?.claims?.sub === "string") {
      const { data: sessionData } = await supabase.auth.getSession();
      const session = sessionData.session;
      if (session && session.user.id === data.claims.sub && typeof session.access_token === "string") {
        accessToken = session.access_token;
      }
    }
  } catch {
    accessToken = null;
  }
  if (!accessToken) redirect(signInHref("session-expired", "/workspace"));
  const identity = await fetchBackendIdentity(accessToken);
  if (identity.status === "unauthenticated") redirect(signInHref("session-expired", "/workspace"));
  return (
    <AuthShell
      title="Your workspace"
      intro="Your account is verified. Project tools will appear here in a later phase."
    >
      {identity.status === "authenticated" ? (
        <div className="workspace-identity" data-state="verified">
          <h2>Signed in</h2>
          <dl className="identity-list">
            <div>
              <dt>Email</dt>
              <dd>{identity.user.email ?? "No email on this account"}</dd>
            </div>
            <div>
              <dt>Account ID</dt>
              <dd><code>{identity.user.id}</code></dd>
            </div>
          </dl>
          <p className="field-hint">The application server independently verified your session.</p>
        </div>
      ) : (
        <div className="auth-notice" role="status" data-state="backend-unavailable">
          <h2>Workspace temporarily unavailable</h2>
          <p>Your sign-in could not be verified by the application server right now. Try again shortly.</p>
        </div>
      )}
      <form method="post" action="/auth/signout" className="auth-form">
        <button type="submit" className="button button-secondary">Sign out</button>
      </form>
    </AuthShell>
  );
}
