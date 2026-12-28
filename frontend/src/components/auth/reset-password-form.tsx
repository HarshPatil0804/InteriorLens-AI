"use client";

import { useMemo, useState, type FormEvent } from "react";
import { authErrorMessage } from "@/lib/auth/messages";
import { createBrowserSupabase } from "@/lib/supabase/client";
import type { SupabaseConfig } from "@/lib/supabase/config";
import { AuthMessage } from "./auth-message";
import { PasswordField } from "./password-field";
import Link from "next/link";

export function ResetPasswordForm({ config }: { config: SupabaseConfig }) {
  const client = useMemo(() => createBrowserSupabase(config), [config]);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (password.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }
    if (password.length > 72) {
      setError("Use a password with 72 characters or fewer.");
      return;
    }
    if (password !== confirmation) {
      setError("Passwords do not match.");
      return;
    }
    setError(null);
    setPending(true);
    try {
      const { error: failure } = await client.auth.updateUser({ password });
      if (failure) {
        setError(authErrorMessage(failure, "password-update"));
        return;
      }
      setPassword("");
      setConfirmation("");
      // End the recovery session so the new password must be used to sign in.
      await client.auth.signOut({ scope: "local" }).catch(() => undefined);
      // Clear the HttpOnly recovery marker and any remaining auth cookies on the server.
      try {
        await fetch("/auth/signout", { method: "POST", credentials: "same-origin" });
      } catch {
        // The recovery marker expires within one hour and no auth session remains.
      }
      setDone(true);
    } catch {
      setError(authErrorMessage(null, "password-update"));
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div className="auth-notice" role="status" data-state="password-updated">
        <h2>Password updated</h2>
        <p>Your password has been changed. Sign in with your new password.</p>
        <p className="auth-links">
          <Link className="auth-link" href="/sign-in">Sign in</Link>
        </p>
      </div>
    );
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit} noValidate aria-busy={pending}>
      {error ? <AuthMessage tone="error" id="reset-error">{error}</AuthMessage> : null}
      <PasswordField
        id="reset-password"
        label="New password"
        name="new-password"
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
        disabled={pending}
        describedBy={error ? "reset-error" : "reset-password-hint"}
        invalid={Boolean(error)}
      />
      <p id="reset-password-hint" className="field-hint">Use at least 8 characters.</p>
      <PasswordField
        id="reset-confirm"
        label="Confirm new password"
        name="confirm-password"
        value={confirmation}
        onChange={setConfirmation}
        autoComplete="new-password"
        disabled={pending}
        describedBy={error ? "reset-error" : undefined}
        invalid={Boolean(error)}
      />
      <button type="submit" className="button button-primary" disabled={pending}>
        {pending ? "Updating password…" : "Update password"}
      </button>
    </form>
  );
}
