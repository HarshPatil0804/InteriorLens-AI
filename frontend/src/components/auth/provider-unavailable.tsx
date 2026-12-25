import Link from "next/link";

export function ProviderUnavailable() {
  return (
    <div className="auth-notice" role="status" data-state="unavailable">
      <h2>Authentication is not available</h2>
      <p>This installation is not connected to an authentication provider yet.</p>
      <p>An administrator must configure the Supabase project settings before accounts can be used.</p>
      <p className="auth-links">
        <Link className="auth-link" href="/">Return to home</Link>
      </p>
    </div>
  );
}
