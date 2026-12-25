import { cookies } from "next/headers";
import { AuthShell } from "@/components/auth/auth-shell";
import { ProviderUnavailable } from "@/components/auth/provider-unavailable";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { normalizeSessionId, RECOVERY_COOKIE_NAME } from "@/lib/auth/recovery";
import { hasAuthCookie } from "@/lib/auth/redirect";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createServerSupabase } from "@/lib/supabase/server";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage() {
  const result = getSupabaseConfig();
  if (result.status !== "configured") {
    return (
      <AuthShell title="Choose a new password">
        <ProviderUnavailable />
      </AuthShell>
    );
  }
  const store = await cookies();
  const allCookies = store.getAll();
  const marker = normalizeSessionId(allCookies.find((cookie) => cookie.name === RECOVERY_COOKIE_NAME)?.value);
  let verified = false;
  if (marker && hasAuthCookie(allCookies.map((cookie) => cookie.name))) {
    try {
      const supabase = await createServerSupabase(result.config);
      const { data, error } = await supabase.auth.getClaims();
      const sessionId = normalizeSessionId(data?.claims?.session_id);
      // A normal signed-in session has no matching recovery marker.
      verified = !error && Boolean(data?.claims?.sub) && sessionId !== null && sessionId === marker;
    } catch {
      verified = false;
    }
  }
  if (!verified) {
    return (
      <AuthShell title="Reset link problem">
        <div className="auth-notice" role="alert" data-state="link-invalid">
          <h2>This reset link is invalid or has expired</h2>
          <p>Request a new link to choose a new password.</p>
          <p className="auth-links">
            <Link className="auth-link" href="/forgot-password">Request a new reset link</Link>
            <Link className="auth-link" href="/sign-in">Back to sign in</Link>
          </p>
        </div>
      </AuthShell>
    );
  }
  return (
    <AuthShell
      title="Choose a new password"
      intro="Use at least 8 characters. You will sign in again after the change."
    >
      <ResetPasswordForm config={result.config} />
    </AuthShell>
  );
}
