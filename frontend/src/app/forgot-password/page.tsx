import { AuthShell } from "@/components/auth/auth-shell";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { ProviderUnavailable } from "@/components/auth/provider-unavailable";
import { getSupabaseConfig } from "@/lib/supabase/config";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function ForgotPasswordPage() {
  const result = getSupabaseConfig();
  return (
    <AuthShell
      title="Reset your password"
      intro="Enter your email and we will send a reset link if an account exists."
    >
      {result.status === "configured" ? (
        <>
          <ForgotPasswordForm config={result.config} />
          <p className="auth-links">
            <Link className="auth-link" href="/sign-in">Back to sign in</Link>
          </p>
        </>
      ) : (
        <ProviderUnavailable />
      )}
    </AuthShell>
  );
}
