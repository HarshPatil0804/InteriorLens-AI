"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { authErrorMessage } from "@/lib/auth/messages";
import { createBrowserSupabase } from "@/lib/supabase/client";
import type { SupabaseConfig } from "@/lib/supabase/config";
import { AuthMessage } from "./auth-message";
import { PasswordField } from "./password-field";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SignInForm({ config, nextPath }: { config: SupabaseConfig; nextPath: string }) {
  const router = useRouter();
  const client = useMemo(() => createBrowserSupabase(config), [config]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const address = email.trim();
    if (!EMAIL_PATTERN.test(address)) {
      setError("Enter a valid email address.");
      return;
    }
    if (!password) {
      setError("Enter your password.");
      return;
    }
    setError(null);
    setPending(true);
    try {
      const { error: failure } = await client.auth.signInWithPassword({ email: address, password });
      if (failure) {
        setError(authErrorMessage(failure, "signin"));
        return;
      }
      setPassword("");
      router.replace(nextPath);
      router.refresh();
    } catch {
      setError(authErrorMessage(null, "signin"));
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit} noValidate aria-busy={pending}>
      {error ? <AuthMessage tone="error" id="signin-error">{error}</AuthMessage> : null}
      <div className="field">
        <label htmlFor="signin-email">Email</label>
        <input
          id="signin-email"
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
          aria-describedby={error ? "signin-error" : undefined}
        />
      </div>
      <PasswordField
        id="signin-password"
        label="Password"
        name="password"
        value={password}
        onChange={setPassword}
        autoComplete="current-password"
        disabled={pending}
        describedBy={error ? "signin-error" : undefined}
        invalid={Boolean(error)}
      />
      <button type="submit" className="button button-primary" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
