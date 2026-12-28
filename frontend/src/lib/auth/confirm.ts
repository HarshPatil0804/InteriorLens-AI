// Server-side email confirmation and password recovery helpers (token-hash
// flow). The emailed link lands on GET /auth/confirm, which renders a page
// without consuming the token. A same-origin POST verifies the token hash with
// Supabase verifyOtp. Only email confirmation and recovery are accepted.
export type ConfirmVerificationType = "email" | "recovery";

export const CONFIRM_VERIFICATION_TYPES: readonly ConfirmVerificationType[] = ["email", "recovery"];
export const CONFIRM_CSRF_COOKIE_NAME = "il-confirm-csrf";
export const CONFIRM_CSRF_COOKIE_MAX_AGE_SECONDS = 600;
export const CONFIRM_TOKEN_PATTERN = /^[A-Za-z0-9_-]{1,512}$/;
export const CONFIRM_CSRF_PATTERN = /^[a-f0-9]{32,128}$/;
export const CONFIRM_NONCE_PATTERN = /^[A-Za-z0-9+/=]{16,64}$/;

export type ConfirmCsrfCookieOptions = {
  path: string;
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  maxAge: number;
};

export function isConfirmVerificationType(value: unknown): value is ConfirmVerificationType {
  return typeof value === "string" && (CONFIRM_VERIFICATION_TYPES as readonly string[]).includes(value);
}

export function isValidConfirmToken(value: unknown): value is string {
  return typeof value === "string" && CONFIRM_TOKEN_PATTERN.test(value);
}

export function isValidConfirmCsrf(value: unknown): value is string {
  return typeof value === "string" && CONFIRM_CSRF_PATTERN.test(value);
}

export function confirmCsrfCookieOptions(secure: boolean): ConfirmCsrfCookieOptions {
  return {
    path: "/auth/confirm",
    httpOnly: true,
    sameSite: "lax",
    secure,
    maxAge: CONFIRM_CSRF_COOKIE_MAX_AGE_SECONDS,
  };
}

export function generateConfirmCsrfToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function generateConfirmNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

// The CSRF cookie carries both the verification type and the nonce. POST must
// present the same type, so a signup link cannot be changed into a recovery
// submission even before the provider checks the token type.
export function confirmCsrfCookieValue(type: ConfirmVerificationType, nonce: string): string {
  return `${type}.${nonce}`;
}

export function parseConfirmCsrfCookie(value: unknown): { type: ConfirmVerificationType; nonce: string } | null {
  if (typeof value !== "string") return null;
  const separator = value.indexOf(".");
  if (separator <= 0) return null;
  const type = value.slice(0, separator);
  const nonce = value.slice(separator + 1);
  if (!isConfirmVerificationType(type) || !isValidConfirmCsrf(nonce)) return null;
  return { type, nonce };
}

export function constantTimeEqual(left: string, right: string): boolean {
  if (typeof left !== "string" || typeof right !== "string" || left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

export function confirmFailureReason(code: unknown): "link-expired" | "link-invalid" {
  return typeof code === "string" && code.toLowerCase().includes("expired") ? "link-expired" : "link-invalid";
}

export function confirmDestination(type: ConfirmVerificationType): "/workspace" | "/reset-password" {
  return type === "recovery" ? "/reset-password" : "/workspace";
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

export function renderConfirmPage(input: {
  tokenHash: string;
  type: ConfirmVerificationType;
  csrf: string;
  nonce: string;
}): string {
  const recovery = input.type === "recovery";
  const title = recovery ? "Continue password reset" : "Confirm your email address";
  const intro = recovery
    ? "Select Continue to choose a new password. You will sign in again after the change."
    : "Select Confirm email to finish creating your account and open your workspace.";
  const action = recovery ? "Continue" : "Confirm email";
  const token = escapeHtml(input.tokenHash);
  const type = escapeHtml(input.type);
  const csrf = escapeHtml(input.csrf);
  const nonce = escapeHtml(input.nonce);
  const heading = escapeHtml(title);
  const copy = escapeHtml(intro);
  const button = escapeHtml(action);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="origin">
<meta name="robots" content="noindex, nofollow">
<title>${heading} | InteriorLens AI</title>
<script nonce="${nonce}">try{if(location.search)history.replaceState(null,"",location.pathname)}catch(e){}</script>
<style nonce="${nonce}">
:root{color-scheme:light;--paper:#f8f7f3;--surface:#fffefa;--ink:#242b27;--secondary:#515952;--line:#d7d6cd;--accent:#784328;--focus:#075d86}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:var(--paper);color:var(--ink);font-family:"Segoe UI",system-ui,sans-serif;line-height:1.5}
header{border-bottom:1px solid var(--line);background:var(--surface);padding:1.25rem clamp(1.5rem,6vw,6rem)}
.brand{font-size:1.25rem;font-weight:600;letter-spacing:-.04em}
main{display:flex;justify-content:center;padding:clamp(2rem,8vw,5rem) 1.5rem}
.panel{width:min(32rem,100%);background:var(--surface);border:1px solid var(--line);border-radius:.75rem;padding:clamp(1.5rem,5vw,2.5rem);box-shadow:0 1px 2px rgba(36,43,39,.08)}
.eyebrow{margin:0 0 .5rem;color:var(--accent);font-size:.875rem;font-weight:600}
h1{margin:0 0 .75rem;font-family:Georgia,"Times New Roman",serif;font-size:clamp(1.6rem,4vw,2rem);line-height:1.2}
p{margin:0 0 1rem;color:var(--secondary)}
button{min-height:2.75rem;width:100%;margin-top:.5rem;border:1px solid var(--accent);border-radius:.375rem;background:var(--accent);color:#fff;font:inherit;font-weight:600;cursor:pointer}
button:hover{filter:brightness(.92)}
button:focus-visible,a:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.note{margin-top:1.25rem;font-size:.875rem}
</style>
</head>
<body>
<header><div class="brand">InteriorLens AI</div></header>
<main id="main">
<section class="panel" aria-labelledby="confirm-title">
<p class="eyebrow">Account</p>
<h1 id="confirm-title">${heading}</h1>
<p>${copy}</p>
<form method="post" action="/auth/confirm">
<input type="hidden" name="token_hash" value="${token}">
<input type="hidden" name="type" value="${type}">
<input type="hidden" name="csrf" value="${csrf}">
<button type="submit">${button}</button>
</form>
<p class="note">If you did not request this, you can close this page.</p>
</section>
</main>
</body>
</html>`;
}

// Safe page for browser form submissions rejected by Origin/CSRF checks. It
// mirrors the confirmation page and never reflects request values, tokens or
// raw JSON errors.
export function renderConfirmErrorPage(input: { nonce: string }): string {
  const nonce = escapeHtml(input.nonce);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="origin">
<meta name="robots" content="noindex, nofollow">
<title>Confirmation could not continue | InteriorLens AI</title>
<style nonce="${nonce}">
:root{color-scheme:light;--paper:#f8f7f3;--surface:#fffefa;--ink:#242b27;--secondary:#515952;--line:#d7d6cd;--accent:#784328;--focus:#075d86}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;background:var(--paper);color:var(--ink);font-family:"Segoe UI",system-ui,sans-serif;line-height:1.5}
header{border-bottom:1px solid var(--line);background:var(--surface);padding:1.25rem clamp(1.5rem,6vw,6rem)}
.brand{font-size:1.25rem;font-weight:600;letter-spacing:-.04em}
main{display:flex;justify-content:center;padding:clamp(2rem,8vw,5rem) 1.5rem}
.panel{width:min(32rem,100%);background:var(--surface);border:1px solid var(--line);border-radius:.75rem;padding:clamp(1.5rem,5vw,2.5rem);box-shadow:0 1px 2px rgba(36,43,39,.08)}
.eyebrow{margin:0 0 .5rem;color:var(--accent);font-size:.875rem;font-weight:600}
h1{margin:0 0 .75rem;font-family:Georgia,"Times New Roman",serif;font-size:clamp(1.6rem,4vw,2rem);line-height:1.2}
p{margin:0 0 1rem;color:var(--secondary)}
a{color:var(--accent);font-weight:600}
a:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.note{margin-top:1.25rem;font-size:.875rem}
</style>
</head>
<body>
<header><div class="brand">InteriorLens AI</div></header>
<main id="main">
<section class="panel" role="alert" aria-labelledby="confirm-error-title">
<p class="eyebrow">Account</p>
<h1 id="confirm-error-title">Confirmation could not continue</h1>
<p>This confirmation request was blocked. Open the email link again and select the button on the confirmation page. No account changes were made.</p>
<p class="note"><a href="/sign-in">Go to sign in</a></p>
</section>
</main>
</body>
</html>`;
}
