import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { Header } from "@/components/header";
import { ProjectDashboard } from "@/components/projects/project-dashboard";
import { fetchBackendIdentity } from "@/lib/auth/backend";
import { signInHref } from "@/lib/auth/redirect";
import { getVerifiedSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function WorkspacePage() {
  const session = await getVerifiedSession();
  if (session.status === "unavailable") redirect(signInHref("unavailable", "/workspace"));
  if (session.status === "unauthenticated") redirect(signInHref("session-expired", "/workspace"));
  const identity = await fetchBackendIdentity(session.accessToken);
  if (identity.status === "unauthenticated") redirect(signInHref("session-expired", "/workspace"));

  if (identity.status !== "authenticated") {
    return (
      <AuthShell
        title="Your workspace"
        intro="Your account is verified. Project tools need the application server to confirm your session."
      >
        <div className="auth-notice" role="status" data-state="backend-unavailable">
          <h2>Workspace temporarily unavailable</h2>
          <p>Your sign-in could not be verified by the application server right now. Try again shortly.</p>
        </div>
        <form method="post" action="/auth/signout" className="auth-form">
          <button type="submit" className="button button-secondary">Sign out</button>
        </form>
      </AuthShell>
    );
  }

  return (
    <>
      <Header showSignIn={false} />
      <main id="main" tabIndex={-1} className="workspace-main">
        <div className="frame workspace-frame">
          <ProjectDashboard key={identity.user.id} user={identity.user} />
          <section className="account-card account-card-compact" aria-labelledby="account-title">
            <div className="account-summary">
              <div>
                <p className="eyebrow">Account</p>
                <h2 id="account-title">Signed in</h2>
                <p className="account-email">{identity.user.email ?? "No email on this account"}</p>
              </div>
              <details className="account-details">
                <summary>Account details</summary>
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
                <p className="field-hint">Session verified by the application server. Tokens never reach this page.</p>
              </details>
            </div>
            <form method="post" action="/auth/signout">
              <button type="submit" className="button button-secondary">Sign out</button>
            </form>
          </section>
        </div>
      </main>
    </>
  );
}
