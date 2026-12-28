# Authentication email templates (Supabase)

**Status**: prepared on 26 December 2026 for owner review. The assistant did not change the live Supabase templates. The new `/auth/confirm` route is implemented and tested. PB-02 is **CLOSED** by owner approval on 26 December 2026 after the owner reported that all 12 manual live authentication checks passed.

Supabase Auth stays the provider. Email confirmation stays enabled. Custom SMTP (Brevo), sender `no-reply@interiorlens.us.ci`, DNS records and credentials stay unchanged.

## Why these templates change

The previous default `{{ .ConfirmationURL }}` link is verified by Supabase on GET and then redirects to the app with a one-time PKCE code. That flow depends on a PKCE code-verifier cookie in the same browser and host. Opening the link in another browser, or losing the verifier cookie, can produce `pkce_code_verifier_not_found` and `reason=link-invalid`. This was observed in a controlled no-cookie check and in earlier callback timing logs, but was not conclusively reproduced in a live browser with a real email link.

The templates below send `{{ .TokenHash }}` and an allowlisted `type` directly to the app's `/auth/confirm` route instead. GET only shows a confirmation page. The token is verified on an explicit same-origin POST with Supabase `verifyOtp`. This works in any browser and does not use the PKCE verifier cookie. The existing `/auth/callback` PKCE route stays in place for other supported flows.

## Dashboard setup

Do not edit the live templates until the owner approves and the new route is deployed or running locally.

1. Open Supabase Dashboard → **Authentication → Emails**.
2. Select **Confirm signup**. Replace the body with the template below and save.
3. Select **Reset password**. Replace the body with the template below and save.
4. Confirm **Authentication → URL Configuration** has **Site URL** set to `http://127.0.0.1:3000` for local testing. The templates use `{{ .SiteURL }}`, so it must match the host that serves the app. Do not mix `localhost` and `127.0.0.1`.
5. Confirm **Authentication → Providers → Email → Confirm email** stays enabled.
6. Do not change SMTP settings, sender, Brevo tracking settings or DNS.
7. In the local app, open `http://127.0.0.1:3000` and run the fresh live test in the implementation report.

The `/auth/confirm` route allows only `type=email` and `type=recovery`. Unknown types go to `/auth/error?reason=link-invalid`.

## Template 1 — Confirm signup

```html
<h2>Confirm your email address</h2>
<p>Follow this link to confirm your email address and finish signing up for InteriorLens AI.</p>
<p>
  <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email">Confirm email address</a>
</p>
<p>If you did not create this account, you can ignore this email.</p>
```

## Template 2 — Reset password

```html
<h2>Reset your password</h2>
<p>Follow this link to choose a new password for your InteriorLens AI account.</p>
<p>
  <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery">Choose a new password</a>
</p>
<p>If you did not request a password reset, you can ignore this email.</p>
```

## Rollback procedure

1. Before saving either template, keep a copy of the previous template text for that email.
2. If the new flow fails, reopen **Authentication → Emails** for the affected template and restore the saved previous text. If the previous text was never customized, restore the default template with `{{ .ConfirmationURL }}`:

   Confirm signup default-style fallback:

   ```html
   <h2>Confirm your signup</h2>
   <p>Follow this link to confirm your user:</p>
   <p><a href="{{ .ConfirmationURL }}">Confirm your mail</a></p>
   ```

   Reset password default-style fallback:

   ```html
   <h2>Reset Password</h2>
   <p>Follow this link to reset the password for your user:</p>
   <p><a href="{{ .ConfirmationURL }}">Reset Password</a></p>
   ```

3. Save the restored templates. The existing PKCE `/auth/callback` route is preserved and still accepts the code redirects. Old PKCE links have the same-browser requirement again.
4. Keep email confirmation enabled and keep SMTP and DNS unchanged during rollback.
5. Send one fresh signup and one fresh reset email. Older links are not reusable.

## PB-02 browser 403 correction (26 December 2026)

The first live signup confirmation reached `/auth/confirm` but the confirmation button returned `403 FORBIDDEN`. The likely cause was confirmed locally in Chromium (Edge channel, Playwright) against the production Next.js server with a synthetic token and a native HTML form click: the page sent `Referrer-Policy: no-referrer`, so the browser sent `Origin: null` on the form POST and the strict same-origin check rejected it with `403` JSON. A same-origin GET under `no-referrer` behaves this way according to the Fetch and HTML rules used by Chromium.

The fix keeps strict validation and the nonce CSP. The confirmation document now uses `Referrer-Policy: origin` in both the response header and the `<meta name="referrer">` tag. Chromium then sends the real same-origin `Origin` header, and the `Referer` value is only the origin (scheme/host/port) with no path or query, so the token-bearing URL is not disclosed. Rejected browser form submissions now show a safe self-contained HTML error page with the same nonce CSP instead of raw JSON; non-browser clients still get the JSON error envelope. The live Supabase templates, SMTP, DNS and email settings were not changed by this correction. The owner later reported that all 12 manual live authentication checks passed after this correction and approved closing PB-02 on 26 December 2026.

## Token handling notes

- GET `/auth/confirm` renders the confirmation page and sets a short-lived `il-confirm-csrf` cookie. It does not call `verifyOtp` and does not consume the token. The cookie value is `<type>.<nonce>`, and POST must present the same type and nonce, so a signup link cannot be changed into a recovery submission.
- A small inline script removes the query string from the browser address bar as soon as the page loads. Each response uses a fresh random CSP nonce for its single inline script and inline style. The CSP uses `script-src 'nonce-…'` and `style-src 'nonce-…'` with no `unsafe-inline`, no `unsafe-eval` and no external sources. The route sets this CSP per request; `next.config.ts` does not replace it on `/auth/confirm`.
- The page is self-contained. It has no scripts, styles, images, fonts or analytics from another origin. It sends `Referrer-Policy: origin`, `Cache-Control: private, no-store`, `Pragma: no-cache`, `Expires: 0` and `X-Content-Type-Options: nosniff`. `Referrer-Policy: origin` sends only scheme/host/port as `Referer`, never the token-bearing path or query, and lets the browser send the real `Origin` header on the native form POST. Do not change it to `no-referrer`: Chromium then sends `Origin: null` on form submissions, which the strict same-origin check rejects.
- POST requires a matching `Origin`/`Host` and a matching double-submit CSRF cookie and form value compared in constant time. Only `email` and `recovery` types are accepted. The same-origin check runs before body parsing. Missing or mismatched values return `403` with no session changes; browser form submissions receive a safe HTML error page, other clients receive the JSON error envelope.
- Only one confirmation type is active per browser at a time. Opening a link of the other type replaces the CSRF cookie, so the earlier tab fails closed with `403`.
- `next` and other destination fields are ignored. Email confirmation always goes to `/workspace`; recovery always goes to `/reset-password`.
- Recovery success sets the existing `HttpOnly`, `SameSite=Lax`, `Secure` on HTTPS, root-scoped `il-recovery` cookie bound to the verified access token `session_id`. It is valid for one hour, cleared on sign-out and cleared after a successful password reset. The reset page still requires a verified session whose `session_id` matches. A signup confirmation never sets this cookie, and the provider must also accept the token as `type=recovery`.
- The app does not log tokens, token hashes, cookies, passwords or provider messages. Redirects are relative and never include the token.

## Deployment-level logging limitations

The initial `GET /auth/confirm?token_hash=…&type=…` request necessarily carries the token hash in its query string because that is how Supabase delivers it in the email link. The application code does not log it, and local production `next start` does not log request URLs. However, any web server, reverse proxy, load balancer, CDN, WAF or monitoring agent in front of Next.js can record the full URL in access logs. Any local `next dev` console also prints request URLs.

Before any deployed or shared environment uses these templates:

- Disable request-line access logging for `/auth/confirm`, or redact query strings before logs are stored or forwarded.
- Do not enable request-body logging, verbose error overlays or third-party session replay on authentication routes.
- Keep `Referrer-Policy: origin` and the strict CSP intact at the edge. `Referer` then carries only scheme/host/port, never the token-bearing path or query, and native form POSTs keep their real `Origin` header. Do not switch to `no-referrer` on this page.
- Treat email inboxes and mail-provider logs as part of the token trust boundary. The token hash is single-use and short-lived, and a successful or failed verification consumes or expires it.
- A browser may keep the initial URL in history until the page script replaces it. Do not add third-party scripts or browser extensions to the confirmation page.
