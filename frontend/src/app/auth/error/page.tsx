import { AuthShell } from "@/components/auth/auth-shell";
import { AUTH_ERROR_MESSAGES, safeAuthErrorReason } from "@/lib/auth/messages";
import Link from "next/link";

export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function AuthErrorPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const reason = safeAuthErrorReason(typeof params.reason === "string" ? params.reason : null);
  const detail = reason
    ? AUTH_ERROR_MESSAGES[reason]
    : { title: "Authentication error", message: "The request could not be completed. Try again." };
  const offersReset = reason === "link-expired" || reason === "link-invalid";
  return (
    <AuthShell title={detail.title} intro={detail.message}>
      <div className="auth-notice" role="alert" data-state={reason ?? "error"}>
        <p>No account changes were made. Start again from the sign-in page.</p>
        <p className="auth-links">
          <Link className="auth-link" href="/sign-in">Go to sign in</Link>
          {offersReset ? <Link className="auth-link" href="/forgot-password">Request a new link</Link> : null}
        </p>
      </div>
    </AuthShell>
  );
}
