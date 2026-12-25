// Safe, provider-independent messages. Raw provider text is never rendered.
export type AuthFlow = "signin" | "signup" | "reset-request" | "password-update" | "resend";

type AuthErrorLike = {
  code?: string | null;
  status?: number | null;
  name?: string | null;
};

const GENERIC = "Authentication could not be completed. Try again.";

export function authErrorMessage(error: AuthErrorLike | null | undefined, flow: AuthFlow): string {
  const code = typeof error?.code === "string" ? error.code : "";
  const status = typeof error?.status === "number" ? error.status : 0;
  if (status === 429 || code === "over_request_rate_limit" || code === "over_email_send_rate_limit") {
    return "Too many attempts. Wait a minute and try again.";
  }
  if (
    status >= 500 ||
    error?.name === "AuthRetryableFetchError" ||
    code === "request_timeout" ||
    code === "unexpected_failure"
  ) {
    return "Authentication is unavailable right now. Try again later.";
  }
  if (flow === "signin") {
    if (code === "email_not_confirmed") return "Confirm your email address before signing in.";
    if (code === "invalid_credentials" || status === 400) return "Email or password is incorrect.";
  }
  if (flow === "signup" && code === "weak_password") {
    return "Choose a stronger password with at least 8 characters.";
  }
  if (flow === "password-update") {
    if (code === "same_password") return "Choose a password different from your current one.";
    if (code === "weak_password") return "Choose a stronger password with at least 8 characters.";
    if (code === "session_not_found" || code === "reauthentication_needed" || status === 401) {
      return "Your reset session has expired. Request a new reset link.";
    }
  }
  if (code === "signup_disabled" || code === "email_provider_disabled" || code === "provider_disabled") {
    return "Email sign-in is unavailable right now.";
  }
  return GENERIC;
}

export type CallbackErrorReason = "link-expired" | "link-invalid" | "callback-failed";

export function callbackErrorReason(code: unknown): CallbackErrorReason {
  if (typeof code !== "string" || !code.trim()) return "callback-failed";
  const lower = code.toLowerCase();
  if (lower.includes("expired")) return "link-expired";
  if (["invalid", "otp", "access_denied", "denied"].some((part) => lower.includes(part))) {
    return "link-invalid";
  }
  return "callback-failed";
}

export const AUTH_ERROR_MESSAGES: Record<
  CallbackErrorReason | "session-expired" | "unavailable",
  { title: string; message: string }
> = {
  "link-expired": {
    title: "This link has expired",
    message: "Request a new link and try again.",
  },
  "link-invalid": {
    title: "This link is not valid",
    message: "Check that you opened the full link, or request a new one.",
  },
  "callback-failed": {
    title: "Sign-in could not be completed",
    message: "Try again, or request a new link.",
  },
  "session-expired": {
    title: "Your session has expired",
    message: "Sign in again to continue.",
  },
  unavailable: {
    title: "Authentication is not configured",
    message: "This installation is not connected to an authentication provider yet.",
  },
};

export function safeAuthErrorReason(value: unknown): keyof typeof AUTH_ERROR_MESSAGES | null {
  return typeof value === "string" && value in AUTH_ERROR_MESSAGES
    ? (value as keyof typeof AUTH_ERROR_MESSAGES)
    : null;
}
