"use client";

import { useMemo, useState, type FormEvent } from "react";
import { authErrorMessage } from "@/lib/auth/messages";
import { createBrowserSupabase } from "@/lib/supabase/client";
import type { SupabaseConfig } from "@/lib/supabase/config";
import { AuthMessage } from "./auth-message";
import Link from "next/link";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ForgotPasswordForm({ config }: { config: SupabaseConfig }) {
  const client = useMemo(() => createBrowserSupabase(config), [config]);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const address = email.trim();
    if (!EMAIL_PATTERN.test(address)) {
      setError("Enter a valid email address.");
      return;
    }
    setError(null);
    setPending(true);
    try {
      const { error: failure } = await client.auth.resetPasswordForEmail(address, {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/reset-password")}`,
      });
      const status = typeof failure?.status === "number" ? failure.status : 0;
      if (failure && (status === 429 || status >= 500 || failure.name === "AuthRetryableFetchError")) {
        setError(authErrorMessage(failure, "reset-request"));
        return;
      }
      // Unknown addresses and provider obfuscation get the same neutral response.
      setSent(true);
    } catch {
      setError(authErrorMessage(null, "reset-request"));
    } finally {
      setPending(false);
    }
  }

  if (sent) {
    return (
      <div className="auth-notice" role="status" data-state="reset-sent">
        <h2>Check your email</h2>
        <p>
          If an account exists for that email address, a password reset link has been sent. Open the
          link to choose a new password.
        </p>
        <p className="auth-links">
          <button type="button" className="link-button" onClick={() => setSent(false)}>
            Use a different email
          </button>
          <Link className="auth-link" href="/sign-in">Back to sign in</Link>
        </p>
      </div>
    );
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit} noValidate aria-busy={pending}>
      {error ? <AuthMessage tone="error" id="forgot-error">{error}</AuthMessage> : null}
      <div className="field">
        <label htmlFor="forgot-email">Email</label>
        <input
          id="forgot-email"
          name="email"
          type="email"
          className="input"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          disabled={pending}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "forgot-error" : undefined}
        />
      </div>
      <button type="submit" className="button button-primary" disabled={pending}>
        {pending ? "Sending…" : "Send reset link"}
      </button>
    </form>
  );
}
