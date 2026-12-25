import { AuthShell } from "@/components/auth/auth-shell";
import { ProviderUnavailable } from "@/components/auth/provider-unavailable";
import { getSupabaseConfig } from "@/lib/supabase/config";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function CheckEmailPage() {
  const result = getSupabaseConfig();
  return (
    <AuthShell title="Check your email" intro="Confirm your address to finish creating your account.">
      {result.status === "configured" ? (
        <div className="auth-notice" role="status" data-state="check-email">
          <h2>Email confirmation</h2>
          <p>
            Open the confirmation link in the email we sent to you. Then sign in with your email and
            password.
          </p>
          <p>The link expires after a short time. If it has expired, create the account again or sign in to request a new link.</p>
          <p className="auth-links">
            <Link className="auth-link" href="/sign-in">Go to sign in</Link>
            <Link className="auth-link" href="/sign-up">Create account</Link>
          </p>
        </div>
      ) : (
        <ProviderUnavailable />
      )}
    </AuthShell>
  );
}
