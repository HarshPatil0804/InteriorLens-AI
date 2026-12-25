"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { authErrorMessage } from "@/lib/auth/messages";
import { createBrowserSupabase } from "@/lib/supabase/client";
import type { SupabaseConfig } from "@/lib/supabase/config";
import { AuthMessage } from "./auth-message";
import { PasswordField } from "./password-field";
import Link from "next/link";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function confirmRedirect(path: "/workspace"): string {
  return `${window.location.origin}/auth/callback?next=${encodeURIComponent(path)}`;
}

export function SignUpForm({ config }: { config: SupabaseConfig }) {
  const client = useMemo(() => createBrowserSupabase(config), [config]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [resendNotice, setResendNotice] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((current) => Math.max(0, current - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  function validate(): string | null {
    const address = email.trim();
    if (!EMAIL_PATTERN.test(address)) return "Enter a valid email address.";
    if (password.length < 8) return "Use a password with at least 8 characters.";
    if (password.length > 72) return "Use a password with 72 characters or fewer.";
    if (password !== confirmation) return "Passwords do not match.";
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setPending(true);
    try {
      const { data, error: failure } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: confirmRedirect("/workspace") },
      });
      if (failure) {
        setError(authErrorMessage(failure, "signup"));
        return;
      }
      if (data.session) {
        // Never accept a session before email confirmation.
        await client.auth.signOut().catch(() => undefined);
      }
      setPassword("");
      setConfirmation("");
      setResendNotice(null);
      setSubmitted(true);
    } catch {
      setError(authErrorMessage(null, "signup"));
    } finally {
      setPending(false);
    }
  }

  async function handleResend() {
    if (pending || cooldown > 0) return;
    setPending(true);
    try {
      await client.auth.resend({
        type: "signup",
        email: email.trim(),
        options: { emailRedirectTo: confirmRedirect("/workspace") },
      });
    } catch {
      // The same generic message is shown either way to avoid account enumeration.
    } finally {
      setPending(false);
      setCooldown(60);
      setResendNotice("If this address still needs confirmation, a new email has been sent.");
    }
  }

  if (submitted) {
    return (
      <div className="auth-notice" role="status" data-state="check-email">
        <h2>Check your email</h2>
        <p>
          We sent a confirmation link to <strong>{email.trim()}</strong>. Open the link in that email to
          confirm your account, then sign in.
        </p>
        <p>The link expires after a short time. You can request a new one if needed.</p>
        {resendNotice ? <AuthMessage tone="info">{resendNotice}</AuthMessage> : null}
        <div className="auth-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={handleResend}
            disabled={pending || cooldown > 0}
          >
            {cooldown > 0 ? `Resend available in ${cooldown}s` : pending ? "Sending…" : "Resend confirmation email"}
          </button>
        </div>
        <p className="auth-links">
          <button type="button" className="link-button" onClick={() => setSubmitted(false)}>
            Use a different email
          </button>
          <Link className="auth-link" href="/sign-in">Go to sign in</Link>
        </p>
      </div>
    );
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit} noValidate aria-busy={pending}>
      {error ? <AuthMessage tone="error" id="signup-error">{error}</AuthMessage> : null}
      <div className="field">
        <label htmlFor="signup-email">Email</label>
        <input
          id="signup-email"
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
          aria-describedby={error ? "signup-error" : undefined}
        />
      </div>
      <PasswordField
        id="signup-password"
        label="Password"
        name="new-password"
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
        disabled={pending}
        describedBy={error ? "signup-error" : "signup-password-hint"}
        invalid={Boolean(error)}
      />
      <p id="signup-password-hint" className="field-hint">Use at least 8 characters.</p>
      <PasswordField
        id="signup-confirm"
        label="Confirm password"
        name="confirm-password"
        value={confirmation}
        onChange={setConfirmation}
        autoComplete="new-password"
        disabled={pending}
        describedBy={error ? "signup-error" : undefined}
        invalid={Boolean(error)}
      />
      <button type="submit" className="button button-primary" disabled={pending}>
        {pending ? "Creating account…" : "Create account"}
      </button>
    </form>
  );
}
