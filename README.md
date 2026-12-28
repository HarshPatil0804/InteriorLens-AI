# InteriorLens AI

**Professional, catalogue-grounded interior visualization for interior decorators.**

InteriorLens AI enables designers to visualize actual manufacturer catalogue products inside photographs of customers' rooms. Unlike unrestricted generative image tools, the application prioritizes exact catalogue product identity, controlled rendering, original room preservation, and explicit user instructions.

## Vision

Interior decorators need to show clients exactly how specific manufacturer products — a particular paint colour, a specific tile SKU, a specific light fixture — will look in their actual room. They don't want AI hallucinations or "similar looking" products. They want the exact catalogue item, correctly placed, with the room's original character preserved.

## MVP Scope (Phase 01)

Three primary visualization categories:

| Category | Description |
|----------|-------------|
| **Wall Colours** | Automatically detect and number individual walls and assign independent manufacturer colours |
| **Flooring / Tiles / Textures** | Apply perspective-correct catalogue textures to detected floor surfaces |
| **Lights and Hanging Items** | Place exact catalogue product assets at user-specified positions |

## Non-Negotiable Principles

- **Deterministic rendering** — Identical inputs produce identical outputs
- **Immutable originals** — Room photographs are never modified
- **No unauthorized changes** — Unselected regions remain untouched
- **No invented products** — Only exact catalogue IDs and assets
- **Strict isolation** — Customer projects, assets, and data are completely isolated
- **Explicit validation** — All AI inputs/outputs are validated
- **Versioned everything** — Models, assets, configurations are versioned
- **No silent fallbacks** — Clear errors, recoverable failures
- **No mandatory paid APIs** — Initial development runs locally

## Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | Next.js, TypeScript, Tailwind CSS, Motion for React, React Konva |
| Backend | FastAPI, Python 3.11, Pydantic, OpenCV, NumPy, Pillow |
| Data | SQLite (dev), PostgreSQL-compatible (future) |
| Testing | Pytest, Vitest, Playwright |

## Project Status

**Phase 03C.1 — Landing motion and verification (on branch `feature/phase-03c-project-dashboard`, after Phase 03C commit `3965996`, implemented and verified, 28 December 2026; not merged or deployed).** Phase 03C.1 adds Motion for React 15.0.3 (MIT, free and local) to the landing page: hero photograph reveal, staggered heading and call-to-action entrance, subtle scroll-linked photographic parallax, scroll-triggered workflow card and visual-direction reveals, card and photograph hover motion, and refined button and navigation interactions. It respects `prefers-reduced-motion` in both Motion and CSS. A mobile header layout fix removes the layout shift caused by the connection label changing length. Updated screenshots and a short motion video are in `docs/screenshots/phase-03c.1/`. A further header fix extends the fixed rows below the 1024 px laptop breakpoint after Linux CI exposed the same connection-label shift at tablet width; `landing-tablet.png` was regenerated. Verification on 28 December 2026: backend pytest 314 passed, 1 skipped; frontend ESLint, `tsc --noEmit`, Vitest 12 files / 172 tests, production build, Playwright 27 tests and `npm audit --audit-level=low` (0 vulnerabilities) passed. The owner confirmed all 12 live dashboard checks passed on 28 December 2026; see `docs/PHASE_03C_LIVE_DASHBOARD_CHECK.md`.

**Phase 03C — Project studio frontend (on branch `feature/phase-03c-project-dashboard`, implemented for owner review, 28 December 2026; not merged or deployed).** Phase 03B.2 merged into `main` at commit `8512552879f9d3135055aadcbd1170b437ff119b`; all five pull-request CI checks passed. Phase 03C adds the original premium design system in `DESIGN.md`, the public landing page, redesigned sign-in and sign-up presentation, and the authenticated `/workspace` project studio on the existing Project API 3.0.0 through server-verified Next.js BFF routes. It supports real project create, list, search, status filter, sort, detail, edit, archive and soft delete, plus room summary display and safe loading, empty, error, session-expired and success states. No backend, contract, database or dependency change is made. Room photograph upload and decoding remain disabled because the ADR-014 decoder resource limits are PENDING. PB-02 remains CLOSED; PB-13 remains OPEN. Screenshots are in `docs/screenshots/phase-03c/`. Verification at the end of Phase 03C: backend pytest 314 passed, 1 skipped; frontend ESLint, `tsc --noEmit`, Vitest 12 files / 172 tests, production build and Playwright 22 tests passed. **Historical Phase 03B.2 status:** owner-confirmed live two-account verification passed on 28 December 2026 (9 passed, 0 failed, 9 checks). Phase 03B.1 (Supabase authentication foundation) and the Phase 03A data primitives are preserved. Phase 03B.2 added authenticated FastAPI project routes (`POST /projects`, `GET /projects`, `GET /projects/{projectId}`, `PATCH /projects/{projectId}`, `DELETE /projects/{projectId}`, contract 3.0.0) with owner scoping from the verified Supabase subject UUID, pagination, search, sort, soft-delete access revocation and room summaries inside `GetProjectResponse`. Project contract 3.0.0 removes the unimplemented `clientName` and `tags` request fields and adds owner-scoped SQL pagination, strict JSON media-type checks and canonical errors for unmatched project paths. Room upload, masks, variants, catalogue, rendering and AI routes do not exist yet. Room upload is not enabled because decoder limits remain PENDING. PB-02 production email is CLOSED by owner approval on 26 December 2026 after the owner reported all 12 manual live authentication checks passed; email confirmation stays enabled and the owner's Brevo custom SMTP is configured. No customer data is supported. The owner ran the live check on 28 December 2026. The first run produced 8 passed, 1 failed because the check script required optional `description` on a create response that omitted it; the script and regression tests were fixed. The owner then reran the two-account Supabase live check successfully: 9 passed, 0 failed, 9 checks. Live Project API 3.0.0 verification is PASSED. PB-02 remains CLOSED; PB-13 (retention, encryption and durable deletion) remains OPEN. See `docs/TESTING_STRATEGY.md` for the Phase 03B.2 verification record. Further phases require owner approval. Zero-cost production research is recorded in `docs/PRODUCTION_FEASIBILITY.md`; Phase 03G in the roadmap is an approved planning checkpoint only, and its implementation and deployment are not approved.

### Integration behavior

- Browser → Next.js `GET /api/connection` → FastAPI `GET /health` on `http://127.0.0.1:8000`.
- The Next.js route accepts no destination, path, query, body or credentials. It rejects queries, bodies and unsupported versions with `400 INVALID_REQUEST`. Non-GET methods return `405` with `Allow: GET` and no payload.
- The route reads the server-only `INTERIORLENS_BACKEND_ORIGIN` variable. If it is absent, the default is `http://127.0.0.1:8000`. Only that exact literal origin is accepted. Any other value fails closed to `{"connected":false}`.
- The route sends `GET /health` with `Contract-Version: 2.1.0`, no credentials, no redirects and no caching. It accepts only HTTP 200, `application/json`, `Cache-Control: no-store`, `Contract-Version: 2.1.0` and exactly `{"status":"ok"}`. The call and body read are bounded to two seconds and 1 KiB. Every failure returns `{"connected":false}`. No upstream error, address or configuration reaches the browser.
- The snapshot response uses `Contract-Version: 2.2.0`, `Cache-Control: no-store` and exactly `{"connected":boolean}`. The page checks once per load. Reload to check again. There is no polling, retry loop or generic proxy.

### Environment configuration

- Backend settings are server-only. Do not use `NEXT_PUBLIC_*` variables for backend configuration. Do not put credentials in environment files.
- `frontend/.env.example` documents `INTERIORLENS_BACKEND_ORIGIN=http://127.0.0.1:8000` and the two optional authentication variables `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Copy it to `frontend/.env.local` only if needed. Real environment files are ignored by Git; the example stays trackable.
- No external production service is configured or required by default. Backend settings are listed in `backend/.env.example` and the sections below.

### Data foundation (Phase 03A)

- **Database**: local SQLite file through SQLAlchemy 2.1.10 and Alembic 1.20.1. `INTERIORLENS_DATABASE_PATH` sets the development file (default `storage/dev.db`). `INTERIORLENS_TEST_DATABASE_PATH` is required for the `test` environment and must differ from the development path. Only file paths ending in `.db`, `.sqlite` or `.sqlite3` are accepted. URLs and in-memory databases are rejected. A test path that names the same physical file as the development database, including through a hard link, is rejected.
- **Connections**: each connection enables foreign keys, WAL journal, `synchronous=NORMAL` and a 5000 ms busy timeout. Transactions start with an explicit `BEGIN`, so a failed migration rolls back its schema changes. Use `Database.session()` or `Database.transaction()`; call `Database.dispose()` at shutdown.
- **Migrations**: from the project root run `.\\.venv\\Scripts\\python.exe -m alembic -c backend/alembic.ini upgrade head`. Revision `0001_foundation` creates `projects`, `rooms`, their constraints and triggers that keep ownership and lineage columns write-once. Tests migrate disposable databases only.
- **Storage**: `PrivateStorage` writes under `INTERIORLENS_STORAGE_ROOT` (default `storage/`). The layout is `projects/{projectId}/{originals|working|masks|renders}/{fileId}` with private staging in `projects/{projectId}/tmp/`. Project and file references are server-generated and validated. Originals are immutable and published once. Derived areas publish atomically. SHA-256 is verified on read. Drive paths, UNC paths, links, junctions and reparse points are rejected. A per-call byte limit can only lower the configured cap. `cleanup_staging(projectId)` removes abandoned staging. No route serves these files. `PrivateStorage` performs no authorization; a caller must first authorize the project for the trusted owner.
- **Authorization**: `OwnerContext` holds the trusted principal. `UnconfiguredAuthenticator` always denies. `create_project`, `get_project`, `list_projects`, `rename_project`, `create_room` and `get_room` require an explicit transaction, reject owner fields in payloads and scope every query by owner. Missing and foreign private resources return the same `404 NOT_FOUND` error. Tests use synthetic identities only.
- **Contracts (current)**: contract versions are independent under Data contracts §10. The specification and Project API are 3.0.0; `GET /auth/me` is 2.3.0, `GET /health` is 2.1.0, the frontend connection snapshot is 2.2.0 and RenderManifest is 2.0.0. Phase 03A itself added no route and changed no contract.
- **Concurrency**: SQLite allows one writer at a time. WAL allows readers during a write. A writer waits up to `busy_timeout_ms` before it fails. Keep the database on a local disk, not a network share.

### Authentication foundation (Phase 03B.1)

- **Provider**: Supabase Auth for email/password accounts (ADR-019). Application data remains in local SQLite. Do not enable or use a Supabase database, service-role key or secret key for this application.
- **Frontend variables**: `NEXT_PUBLIC_SUPABASE_URL` (project URL such as `https://<project-ref>.supabase.co`) and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (the public `sb_publishable_...` key). They are read at server runtime and passed to browser components as props; they are not baked at build time. HTTPS is required outside local non-production loopback. Legacy anon JWT keys and `sb_secret_...` keys are rejected. When both are absent, authentication is shown as unavailable; invalid values fail closed with a configuration error.
- **Backend variables**: `INTERIORLENS_AUTH_PROVIDER=supabase` enables verification. `SUPABASE_URL` is the project URL, `SUPABASE_JWT_ISSUER` must equal `<SUPABASE_URL>/auth/v1` and `SUPABASE_JWT_AUDIENCE` defaults to `authenticated`. Left unset, `INTERIORLENS_AUTH_PROVIDER=unconfigured` keeps the deny-all authenticator. Invalid Supabase configuration fails at startup without network access.
- **Frontend routes**: `/sign-in`, `/sign-up`, `/forgot-password`, `/check-email`, `/reset-password`, `/auth/error`, `/auth/confirm` and the protected `/workspace` project studio; `GET /auth/callback` still exchanges PKCE codes and `POST /auth/signout` clears the local session after a same-origin check. `GET /auth/confirm` renders an email confirmation or recovery confirmation page without consuming the token hash; an explicit same-origin `POST /auth/confirm` verifies `type=email` or `type=recovery` with Supabase server-side `verifyOtp`. POST requires matching Origin/Host and a type-bound double-submit `HttpOnly` CSRF cookie, ignores destination fields, and never reflects tokens. The confirmation page strips the query string from the address bar, uses `Referrer-Policy: origin` so native form POSTs keep the real `Origin` header and `Referer` carries only scheme/host/port (never the token-bearing path or query), a per-request nonce CSP without `unsafe-inline` or `unsafe-eval`, and no third-party resources. Rejected browser form submissions return a safe HTML error page instead of raw JSON. Email confirmation opens `/workspace`; recovery sets the short-lived `HttpOnly`, `SameSite=Lax`, `Secure` on HTTPS `il-recovery` cookie bound to the verified access token `session_id` and opens `/reset-password`, whose page requires a matching verified session. Callback, confirm, error and sign-out redirects use relative `Location` headers so the browser stays on the configured host. Post-login redirects are limited to `/workspace` and `/reset-password`. A normal signed-in session cannot open the reset form. Sign-out and a successful password reset clear auth and recovery cookies. Session cookies are `SameSite=Lax`, `Secure` on HTTPS and intentionally not `HttpOnly` because the official browser client reads them. Security headers are set in `next.config.ts`. See `docs/AUTH_EMAIL_TEMPLATES.md` for the exact Supabase email templates and rollback steps.
- **Backend identity**: `GET /auth/me` with `Authorization: Bearer <access token>` and `Contract-Version: 2.3.0` returns only `{"user":{"id":"<uuid>","email":"<email-or-null>"}}` with `Cache-Control: no-store`. Authentication is checked first; failures use neutral `UNAUTHENTICATED`, `INVALID_REQUEST`, `METHOD_NOT_ALLOWED` or `INTERNAL_ERROR` envelopes. The verified canonical Supabase subject UUID is the owner identifier. Tokens are accepted only with `ES256` or `RS256` signatures from the project's `/auth/v1/.well-known/jwks.json`, exact issuer and audience, valid expiry and `role: authenticated`. HS256, unsigned tokens, anonymous identities and service-role tokens are rejected. Tokens are never logged or stored by the backend.
- **Manual Supabase setup (owner action)**:
  1. Create or select the Supabase project. New projects created since 1 May 2025 use an asymmetric JWT signing key by default. In Project Settings → JWT Signing Keys, confirm that an ECC P-256 or RSA 2048+ key is available; the verifier never accepts HS256 or a shared secret. Existing projects: use Migrate JWT secret, then Rotate keys to an asymmetric key, and allow old access tokens to expire before revoking the legacy secret.
  2. In Authentication → URL Configuration, set the Site URL to `http://127.0.0.1:3000` and add `http://127.0.0.1:3000/auth/callback` to Redirect URLs.
  3. In Authentication → Providers, keep Email enabled, and enable Confirm email. Password sign-up requires at least 8 characters in the forms.
  4. In Project Settings → API Keys, copy the publishable key (`sb_publishable_...`). Older projects can create new API keys without affecting legacy keys. Never use the secret key or legacy `anon` JWT key.
  5. Put `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the ignored `frontend/.env.local`; Next.js loads this file automatically. Set `INTERIORLENS_AUTH_PROVIDER=supabase`, `SUPABASE_URL`, `SUPABASE_JWT_ISSUER=<project-url>/auth/v1` and optional `SUPABASE_JWT_AUDIENCE=authenticated` in the backend process environment. The backend does not load `.env` files automatically.
  6. For email delivery to arbitrary users, custom SMTP is configured by the owner through Brevo (sender `no-reply@interiorlens.us.ci`). The built-in sender delivers only to organization team addresses, and its 2-per-hour limit applies on every plan, so upgrading does not raise it. For the token-hash confirmation and recovery flow, update the Supabase **Confirm signup** and **Reset password** templates as shown in `docs/AUTH_EMAIL_TEMPLATES.md`. Do not change SMTP, sender or DNS settings as part of the template change.
- **Google OAuth (not configured)**: the sign-in page shows a disabled “Continue with Google” control and a note. Enabling it later needs a Google Cloud OAuth client, a Supabase provider configuration with the client id and secret, and redirect URL allowlisting. No OAuth code or credentials exist in this phase.
- **Free-tier limits (official Supabase documentation, December 2026)**: 50,000 monthly active users and two projects; free projects pause after seven days without database activity and can be restored from the dashboard; the built-in email sender accepts only organization team addresses and sends 2 messages per hour per project on every plan; custom SMTP or the Send Email hook works on the Free plan and allows raising the limit; sign-in token requests are limited to 150 per five minutes per IP with bursts up to 30; sign-up and recovery are limited to 30 per five minutes per IP with a 60-second per-user cooldown. Review Supabase data-processing terms before any real customer data is used. Access tokens default to a one-hour lifetime; the owner configured Brevo custom SMTP; no paid plan or billing is enabled.
- **Session limitations**: sign-out uses local scope and clears auth and recovery cookies, but an access token already issued stays valid until it expires for offline JWKS verification. Password-recovery links use `/auth/confirm` with `type=recovery` and the server-side `verifyOtp` token-hash flow, then require the recovery marker bound to the verified session. The old PKCE callback remains for other supported flows. A normal authenticated user can still change their own password through Supabase's API unless the project enables its current-password requirement. Live token issuance, explicit refresh, automatic refresh near expiry on navigation, two-account isolation and single-account sign-out isolation passed against the owner's Supabase project on 24 December 2026. Idle background browser auto-refresh without navigation, live end-to-end delivery through the new `/auth/confirm` route, and Google OAuth remain unverified.
- **Contracts**: the specification and Project API use 3.0.0, and `GET /auth/me` uses 2.3.0. `GET /health` stays 2.1.0, the frontend connection snapshot stays 2.2.0 and RenderManifest stays 2.0.0. Future unimplemented protected operations keep the 2.0.0 baseline.

### Project lifecycle API (Phase 03B.2)

- **Routes**: `POST /projects`, `GET /projects`, `GET /projects/{projectId}`, `PATCH /projects/{projectId}` and `DELETE /projects/{projectId}` use contract 3.0.0. Every route requires a valid Supabase access token verified by the existing backend verifier and an exact `Contract-Version: 3.0.0` header. Authentication is checked before version validation. All responses omit CORS headers and set `Cache-Control: no-store`, `Pragma: no-cache`, `Vary: Authorization` and `Contract-Version: 3.0.0`. Unmatched paths under `/projects` return the canonical 404 envelope with `Contract-Version: 3.0.0`; unrelated routes keep existing behavior.
- **Ownership and isolation**: `createdBy` always comes from the verified Supabase subject UUID. Client-supplied owner fields are rejected. Project lists, reads, updates and deletes query only the trusted owner and hide missing, foreign and deleted projects with the same 404 `NOT_FOUND` error. Room summaries (`id`, `name`, `status`) appear only inside an authorized project response. `GET /projects/{projectId}` returns `variants: []`; no variant table exists.
- **Implemented fields**: create and update accept `name` and `description`, and update accepts `status` as `active` or `archived`. `DELETE` soft-deletes the project, revokes access and returns 204. `Project.metadata` reports the room count with `variantCount: 0` and `tags: []`. `clientName`, `tags`, `thumbnailRef`, variant data, room upload and mask routes are not implemented. Contract 3.0.0 removes `clientName` and `tags` from the request schemas: `clientName` waits for PB-13 encryption and key management, `tags` waits for a future approved scope, and writes that include either field are rejected with 400 `INVALID_REQUEST`, not silently discarded. Request limits are `name` 1–120 characters without control characters, `description` up to 2000 characters, 64 KiB JSON body, a single `application/json` Content-Type for nonempty bodies (415 otherwise), and the canonical `draft`/`rendering`/`ready`/`failed` variant status enum. No database migration was added.
- **List options**: `page` (default 1, range 1–1,000,000), `pageSize` (default 20, range 1–100), `search` (case-insensitive project name substring, maximum 200 characters, rejecting NUL, C0 controls and DEL), `status`, `sortBy` (`createdAt`, `updatedAt`, `name`; name sort is case-insensitive) and `sortOrder` (`asc`, `desc`; default `desc` with `sortBy=createdAt`). Pagination uses owner-scoped SQL `COUNT`, `LIMIT` and `OFFSET` with project `id` ascending as a deterministic tie-break, and `total` counts all matching owner projects. Unknown, duplicate or invalid parameters return 400 `INVALID_REQUEST`.
- **Database wiring**: `create_app` accepts an optional `Database`. Without one it reads development database settings and creates an engine without opening a connection. Run the Alembic migration before local use.

### Project studio frontend (Phase 03C)

- **Scope**: the authenticated project studio on Project API 3.0.0. Create, list, search, status filter, sort, pagination, detail, edit, archive and soft delete work through real FastAPI endpoints. The detail panel lists room summaries from `GetProjectResponse`. Room photograph upload is not enabled and no upload control is shown; material, catalogue, rendering and export features remain future phases.
- **BFF routes**: `/api/projects` (GET list, POST create) and `/api/projects/[projectId]` (GET detail, PATCH update, DELETE soft delete). Each route verifies the Supabase session server-side with `getClaims()` and forwards only the access token to the fixed FastAPI origin `http://127.0.0.1:8000` with `Contract-Version: 3.0.0`. Browser code never receives tokens, the backend origin or raw provider errors. Missing sessions return `401 UNAUTHENTICATED`; unconfigured auth returns `503 SERVICE_UNAVAILABLE`.
- **Request safety**: mutations require a same-origin Origin/Host match before parsing. Query parameters and JSON fields are allowlisted and validated for type, length, control characters, canonical project UUIDs and media type. JSON bodies are bounded to 64 KiB. GET and DELETE treat an empty request stream as bodyless and reject real content. Responses are validated against the Project 3.0.0 runtime contracts before reaching the browser, and all responses use `Cache-Control: private, no-store` with no CORS headers.
- **States and accessibility**: loading, empty, filtered-empty, error with retry, session-expired sign-in link, success notices, delete confirmation and busy/disabled controls are implemented. The design system, colour pairings, typography, motion and imagery provenance are documented in `DESIGN.md`. Original interior images are served locally from `frontend/public/images/`; project cards use palette strips, not fake thumbnails.
- **Verification**: backend pytest 314 passed, 1 skipped; frontend ESLint, `tsc --noEmit`, Vitest 12 files / 172 tests, production build and Playwright 22 tests passed. A synthetic local browser check against a disposable FastAPI process and SQLite database verified create, reload persistence, edit, search, delete, session redirect, 1440px and 390px layouts, no horizontal overflow, no token in the DOM and zero console errors (25 checks). The synthetic check did not use a live Supabase project. The owner confirmed all 12 live dashboard checks passed on 28 December 2026. See [Testing strategy](docs/TESTING_STRATEGY.md) for the Phase 03C verification record.

### Landing motion (Phase 03C.1)

- **Dependency**: `motion` 15.0.3 adds four packages and is MIT-licensed. `npm audit --audit-level=low` reports 0 vulnerabilities. The landing page uses `MotionConfig`, `motion`, `useScroll`, `useTransform` and `useReducedMotion` from `motion/react` in `frontend/src/components/landing/landing-page.tsx`; `frontend/src/app/page.tsx` stays a server entry. No paid Motion+ feature, external animation service or remote asset is used.
- **Behaviour**: the hero image reveals from a slightly larger, softer frame while the copy, calls to action and notes stagger in. The photograph moves ±3% on an oversized layer inside its clipped frame for subtle parallax. Workflow cards and mood photographs reveal once on scroll and lift on hover; photographs zoom slowly inside their frames. Buttons, header links, the brand seal and text-link arrows have small hover refinements. There is no scroll hijacking, pinned section or continuous animation.
- **Reduced motion and layout stability**: `MotionConfig reducedMotion="user"` disables transform and layout animation, parallax is set to zero in code, and a `prefers-reduced-motion: reduce` CSS rule forces full opacity and no transform on animated landing elements while collapsing transition durations. Below the 1024 px laptop breakpoint, the header uses fixed grid rows for the stage, sign-in link and connection label so connection-state text changes cannot reflow the header or shift the page, including tablet widths with wider platform fonts.
- **Verification**: `frontend/e2e/motion.spec.ts` adds 5 Playwright tests: mobile, tablet and desktop reveals with layout-shift measurement and overflow/column checks, reduced-motion behaviour with keyboard access, and hover lift, button interaction and photograph zoom. Playwright now passes 27 tests. Screenshots and the short WebM motion clip are in `docs/screenshots/phase-03c.1/`; the local capture script is kept in ignored `tmp/`.
- **Live check**: the owner manual test is in [Phase 03C live dashboard check](docs/PHASE_03C_LIVE_DASHBOARD_CHECK.md). The owner confirmed all 12 checks passed on 28 December 2026. The assistant did not repeat or observe the live check. The existing `scripts/live_projects_check.py` remains available for API-level cross-account verification.
- **Asset privacy review**: all committed screenshots and the motion video were reviewed on 28 December 2026. No real emails, account IDs, tokens, credentials or personal data were found. Dashboard screenshots show only the synthetic test identity from the fixtures.
- **Unchanged boundaries**: no backend route, contract, schema or BFF change. Room upload stays disabled because the ADR-014 decoder resource budgets remain PENDING. PB-02 remains CLOSED; PB-13 remains OPEN. The BFF target stays the local-only literal `http://127.0.0.1:8000` until production configuration is approved.

### Windows frontend quick start

Use Node 24 and npm 11 (verified with 24.21.0 and 11.19.0). From the project root in PowerShell run the following commands. The telemetry setting applies only to the current shell.

```powershell
Set-Location frontend
$env:NEXT_TELEMETRY_DISABLED = '1'
npm.cmd ci --ignore-scripts --strict-peer-deps --engine-strict
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run test
npm.cmd run build
npm.cmd run test:e2e
```

Playwright starts and stops the production server on 127.0.0.1:3000. Keep the port free. It uses installed Edge with one worker. Set BROWSER_CHANNEL to chrome for installed Chrome. Screenshots under test-results are ignored and replaced by the next run.

For manual local use run `npm.cmd run dev` or, after building, `npm.cmd run start`. Open http://127.0.0.1:3000 and stop with Ctrl+C. Run only one server at a time. Return to the project root before using the backend commands.

### Windows backend quick start

Run from the repository root in PowerShell with the existing isolated x64 CPython 3.11 environment. For a fresh checkout only, create it once with `py -3.11 -m venv .venv`. No shell activation is needed.

```powershell
$python = '.\.venv\Scripts\python.exe'
& $python --version
& $python -m pip install --use-feature=truststore --only-binary=:all: --require-hashes -r backend/bootstrap.lock
& $python -m pip install --only-binary=:all: --require-hashes -r backend/requirements-dev.lock
& $python -m pip check
& $python -B -m pytest -c backend/pytest.ini backend/tests -q
& $python -B -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --no-access-log --no-proxy-headers
```

Use the bootstrap command with the original pip 24.0 only. On patched pip omit `--use-feature=truststore` because system certificates are supported by default. For runtime only substitute `backend/requirements.lock` for the development lock and omit pytest. Keep access logging off to avoid recording query strings.

From another terminal run `Invoke-RestMethod http://127.0.0.1:8000/health`. Expect HTTP 200 and `{"status":"ok"}` with no request body, query or credentials. The optional Contract-Version header must be 2.1.0. This does not test dependency readiness. Interactive docs and remote access are disabled in this setup. Stop with Ctrl+C.

### Linux backend and CI environment

Linux uses CPython 3.11 x86_64 with `backend/requirements-linux.lock` for runtime and `backend/requirements-dev-linux.lock` for development. These files keep the same approved versions as the Windows lockfiles and add hashes for Linux wheels. No package version differs between platforms; only wheel filenames and hashes differ. `colorama` stays pinned in the development lock for package-set parity even though pytest does not need it on Linux. Install with `--only-binary=:all: --require-hashes`; keep the Windows lockfiles unchanged.

`.github/workflows/ci.yml` runs Windows backend and frontend gates, Ubuntu backend with Python 3.11 and Linux lockfiles, Ubuntu frontend with Node 24 and Playwright Chromium, `npm audit --audit-level=low` and an OSV-Scanner job. The OSV job builds a temporary `.osv-scan/requirements.txt` from `backend/bootstrap.lock`, `backend/requirements.lock`, `backend/requirements-dev.lock`, `backend/requirements-linux.lock` and `backend/requirements-dev-linux.lock` because OSV-Scanner requires a recognized filename; the source lockfiles stay authoritative. The scan covers the Python versions and `frontend/package-lock.json`. Jobs use read-only permissions, immutable action pins and no secrets. Local full-gate execution remains limited to Windows plus the Linux backend checks in WSL; CI runs the Linux frontend and GitHub Actions jobs.

AGENTS governs development. Product Requirements owns scope, Architecture Decisions records decisions, System Architecture defines boundaries and Data Contracts defines wire schemas. Rendering Pipeline defines algorithms, Security and Data Isolation owns access and privacy, Testing Strategy defines methods, Quality Gates owns acceptance and Development Roadmap owns sequencing and estimates. This README provides navigation.

### Local startup workflow

Start the backend first and the frontend second in two PowerShell terminals. Bind both to loopback only.

Terminal 1, from the project root:

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --no-access-log --no-proxy-headers
```

Terminal 2, from the `frontend` directory:

```powershell
$env:NEXT_TELEMETRY_DISABLED = '1'
npm.cmd run build
npm.cmd run start
```

For development use `npm.cmd run dev` instead of build and start. Open http://127.0.0.1:3000. The indicator shows `Checking connection…`, then `Backend connected` or `Backend unavailable. Reload to check again.` Stop each server with Ctrl+C. No background service starts automatically. Without the optional Supabase variables, both servers start in unconfigured auth mode: sign-in shows the unavailable message and protected routes fail closed. To try real sign-in, follow the manual Supabase setup above and set the matching env vars in each terminal; never commit them.

### Test commands

- Backend: `.\\.venv\\Scripts\\python.exe -B -m pytest -c backend/pytest.ini backend/tests -q`, plus `.\\.venv\\Scripts\\python.exe -m pip check`. The suite covers health, database configuration, migrations, sessions, authorization, storage, authentication configuration, JWKS handling, token verification, `GET /auth/me` and the Phase 03B.2 project lifecycle API (contract shape, validation, pagination/search/sort, owner isolation, soft deletion, method handling, contract 3.0.0 field removal, search control-character rejection, JSON media-type enforcement, unmatched `/projects` path envelopes and SQL pagination). On Windows the symlink escape test skips without Developer Mode or administrator rights; junction escape tests still run. Test files go to the ignored project `tmp/` directory.
- Frontend unit and component tests: `npm.cmd run test` in `frontend`. They cover the Phase 02D shell and Phase 03C.1 landing structure, Phase 03B.1 auth config, redirects, safe errors, callback and sign-out routes, forms and workspace states, the Phase 03C project BFF routes, runtime contract guards, backend forwarding and dashboard loading, empty, error, session-expired, search, filter, sort, create, edit and delete states with mocked provider or upstream responses.
- Frontend checks and production build: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build`.
- Browser tests: `npm.cmd run test:e2e` in `frontend` uses the production server. `TEST_DEV=1 npm.cmd run test:e2e` uses the development server. Keep ports 3000 and 8000 free. The connection tests start and stop their own backend process on 127.0.0.1:8000. Auth browser tests run with synthetic runtime Supabase settings and mocked provider responses; no live account or email is used. The committed specs cover the landing shell and landing motion (mobile, tablet, desktop, reduced motion, hover and layout stability), authentication, confirmation and connection states. The Phase 03C dashboard workflow is covered by component tests and the local synthetic browser check recorded in Testing Strategy; it has no committed live-provider browser spec. Screenshots are written to the ignored `frontend/test-results` directory.

### Current limitations

- Landing motion is limited to the public landing page. The workspace keeps its restrained CSS transitions and hover lift; no motion was added to data tables, forms or the project detail panel.
- The connection snapshot proves backend process connectivity only. It does not test readiness, storage, database, GPU, models or rendering.
- The connection check runs once per page load. Use reload to recheck. There is no automatic retry or polling.
- Project create, list, get, update and soft delete are available in the authenticated `/workspace` project studio. No room upload, room creation in the UI, mask, variant, catalogue, rendering or export feature exists. Room photograph upload stays disabled because decoder limits are PENDING.
- Both servers are loopback-only. No public binding or deployment is configured.
- Room creation remains a trusted internal primitive. No room upload or `GET /projects/{projectId}/rooms/{roomId}` route is enabled because decoder limits are PENDING and upload belongs to a later approved phase.
- Automated tests use only synthetic test identities, synthetic keys and mocked provider responses. The owner manually verified core authentication flows against a real Supabase project; independent live checks verified JWKS retrieval, invalid-token rejection, explicit token refresh, automatic refresh near expiry on navigation, two-account cookie-session isolation and single-account sign-out isolation. Idle background browser auto-refresh without navigation is not verified; the verified automatic path is server-side refresh on the next request within the 90-second expiry margin. The owner confirmed on 24 December 2026 that the successful post-reset sign-in used the new password and that the rejected sign-in attempt used the old password. Without owner Supabase settings, `UnconfiguredAuthenticator` denies all requests and sign-in pages show the unavailable state.
- Google OAuth is not configured. Password recovery needs a configured email sender for non-team recipients. Sign-out clears the local session but does not revoke an already issued access token before its expiry.
- The automated auth tests do not replace owner-run live Supabase verification with a real project and test accounts.
- Owner identifiers are the raw Supabase subject UUIDs and are not bound to the issuer or project. Keep the configured Supabase project stable; switching projects can orphan ownership or misattribute data if another project contains the same user UUID. Adding an issuer namespace needs an approved migration.
- Encrypted client names, key management, deletion, retention, signed URLs and file uploads are not implemented.
- Storage directories do not set Windows ACLs. Reparse-point checks and atomic writes reduce races, but another local process with write access to the storage root can still race path checks.
- SQLite is the development database. Production persistence remains PENDING.

## Documentation

- [Design Direction](DESIGN.md)
- [Phase 03C live dashboard check (owner-operated)](docs/PHASE_03C_LIVE_DASHBOARD_CHECK.md)
- [Product Requirements](docs/PRODUCT_REQUIREMENTS.md)
- [System Architecture](docs/SYSTEM_ARCHITECTURE.md)
- [Data Contracts](docs/DATA_CONTRACTS.md)
- [Rendering Pipeline](docs/RENDERING_PIPELINE.md)
- [Security & Data Isolation](docs/SECURITY_AND_DATA_ISOLATION.md)
- [Testing Strategy](docs/TESTING_STRATEGY.md)
- [Quality Gates](docs/QUALITY_GATES.md)
- [Development Roadmap](docs/DEVELOPMENT_ROADMAP.md)
- [Architecture Decisions](docs/ARCHITECTURE_DECISIONS.md)
- [Production Feasibility (research; Phase 03G planning approved, implementation not approved)](docs/PRODUCTION_FEASIBILITY.md)

## Development Rules

See [AGENTS.md](AGENTS.md) for permanent development rules and phase approval requirements.