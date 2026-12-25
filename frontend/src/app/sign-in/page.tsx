import { AuthMessage } from "@/components/auth/auth-message";
import { AuthShell } from "@/components/auth/auth-shell";
import { ProviderUnavailable } from "@/components/auth/provider-unavailable";
import { SignInForm } from "@/components/auth/sign-in-form";
import { safeNextPath, safeSignInReason, SIGN_IN_REASON_MESSAGES } from "@/lib/auth/redirect";
import { getSupabaseConfig } from "@/lib/supabase/config";
import Link from "next/link";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function SignInPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const next = safeNextPath(typeof params.next === "string" ? params.next : null);
  const reason = safeSignInReason(typeof params.reason === "string" ? params.reason : null);
  const result = getSupabaseConfig();
  const notice = reason ? SIGN_IN_REASON_MESSAGES[reason] : null;
  return (
    <AuthShell title="Sign in to your workspace" intro="Use your email and password to continue.">
      {notice && reason !== "unavailable" && result.status === "configured" ? (
        <AuthMessage tone={reason === "session-expired" ? "error" : "info"}>
          {notice.title}. {notice.message}
        </AuthMessage>
      ) : null}
      {result.status === "configured" ? (
        <>
          <SignInForm config={result.config} nextPath={next} />
          <div className="auth-oauth">
            <button type="button" className="button button-secondary" disabled aria-describedby="oauth-note">
              Continue with Google
            </button>
            <p id="oauth-note" className="field-hint">Google sign-in is not configured yet.</p>
          </div>
          <p className="auth-links">
            <Link className="auth-link" href="/forgot-password">Forgot password?</Link>
            <Link className="auth-link" href="/sign-up">Create account</Link>
          </p>
        </>
      ) : (
        <ProviderUnavailable />
      )}
    </AuthShell>
  );
}
