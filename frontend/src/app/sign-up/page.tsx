import { AuthShell } from "@/components/auth/auth-shell";
import { ProviderUnavailable } from "@/components/auth/provider-unavailable";
import { SignUpForm } from "@/components/auth/sign-up-form";
import { getSupabaseConfig } from "@/lib/supabase/config";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function SignUpPage() {
  const result = getSupabaseConfig();
  return (
    <AuthShell title="Create your account" intro="Use your email address and a password to get started.">
      {result.status === "configured" ? (
        <>
          <SignUpForm config={result.config} />
          <div className="auth-oauth">
            <button type="button" className="button button-secondary" disabled aria-describedby="oauth-note">
              Continue with Google
            </button>
            <p id="oauth-note" className="field-hint">Google sign-in is not configured yet.</p>
          </div>
          <p className="auth-links">
            <Link className="auth-link" href="/sign-in">Already have an account? Sign in</Link>
          </p>
        </>
      ) : (
        <ProviderUnavailable />
      )}
    </AuthShell>
  );
}
