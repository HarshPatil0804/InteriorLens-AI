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
| Frontend | Next.js, TypeScript, Tailwind CSS, React Konva |
| Backend | FastAPI, Python 3.11, Pydantic, OpenCV, NumPy, Pillow |
| Data | SQLite (dev), PostgreSQL-compatible (future) |
| Testing | Pytest, Vitest, Playwright |

## Project Status

**Phase 03B.1 — Supabase authentication foundation (on branch `feature/phase-03b1-supabase-auth`, PASS — owner-confirmed live verification, 24 December 2026).** The Phase 02D shell, connection indicator and Phase 03A database, migration, private storage and authorization primitives are preserved. The new authentication foundation adds email/password sign-in pages, cookie sessions, callback and sign-out routes, a protected `/workspace` placeholder and FastAPI `GET /auth/me` with independent JWKS token verification. Without owner Supabase settings, sign-in stays unavailable and every protected request returns 401. The owner verified real registration, email confirmation, sign-in, sign-out, session persistence, workspace identity and password recovery with a real Supabase project (owner-observed). Independent live checks confirmed the project's public ES256 JWKS, 401 rejection of missing, malformed, unsigned, HS256, forged and unknown-key tokens, relative auth redirects, explicit SDK token refresh, automatic refresh near expiry through navigation at the expiry margin, two-account identity isolation in separate cookie stores and single-account sign-out isolation. The owner confirmed on 24 December 2026 that the successful post-reset sign-in used the new password and that the rejected sign-in attempt used the old password; both results are owner-confirmed live verification evidence. See `docs/TESTING_STRATEGY.md` for the evidence record. No project, room, upload, catalogue, rendering or AI route exists. A connected indicator does not imply database, GPU, segmentation, catalogue or rendering readiness. No customer data is supported. Further phases, including Phase 03B.2, require owner approval. Zero-cost production research is recorded in `docs/PRODUCTION_FEASIBILITY.md`; Phase 03G in the roadmap is an approved planning checkpoint only, and its implementation and deployment are not approved.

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
- **Contracts**: contract versions are independent under Data contracts §10. The specification is 2.2.0, `GET /health` stays 2.1.0, the frontend connection snapshot stays 2.2.0 and protected operations stay 2.0.0. Phase 03A adds no route and changes no contract.
- **Concurrency**: SQLite allows one writer at a time. WAL allows readers during a write. A writer waits up to `busy_timeout_ms` before it fails. Keep the database on a local disk, not a network share.

### Authentication foundation (Phase 03B.1)

- **Provider**: Supabase Auth for email/password accounts (ADR-019). Application data remains in local SQLite. Do not enable or use a Supabase database, service-role key or secret key for this application.
- **Frontend variables**: `NEXT_PUBLIC_SUPABASE_URL` (project URL such as `https://<project-ref>.supabase.co`) and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (the public `sb_publishable_...` key). They are read at server runtime and passed to browser components as props; they are not baked at build time. HTTPS is required outside local non-production loopback. Legacy anon JWT keys and `sb_secret_...` keys are rejected. When both are absent, authentication is shown as unavailable; invalid values fail closed with a configuration error.
- **Backend variables**: `INTERIORLENS_AUTH_PROVIDER=supabase` enables verification. `SUPABASE_URL` is the project URL, `SUPABASE_JWT_ISSUER` must equal `<SUPABASE_URL>/auth/v1` and `SUPABASE_JWT_AUDIENCE` defaults to `authenticated`. Left unset, `INTERIORLENS_AUTH_PROVIDER=unconfigured` keeps the deny-all authenticator. Invalid Supabase configuration fails at startup without network access.
- **Frontend routes**: `/sign-in`, `/sign-up`, `/forgot-password`, `/check-email`, `/reset-password`, `/auth/error` and the protected `/workspace` placeholder; `GET /auth/callback` exchanges the PKCE code and `POST /auth/signout` clears the local session after a same-origin check. Callback, error and sign-out redirects use relative `Location` headers so the browser stays on the configured host. Post-login redirects are limited to `/workspace` and `/reset-password`. Only an official PKCE recovery exchange (`redirectType === "recovery"`) opens the reset screen; the callback sets a short-lived `HttpOnly`, `SameSite=Lax`, `Secure` on HTTPS `il-recovery` cookie bound to the verified access token `session_id`, and the reset page requires a matching verified session. A normal signed-in session cannot open the reset form. Sign-out clears auth and recovery cookies. Session cookies are `SameSite=Lax`, `Secure` on HTTPS and intentionally not `HttpOnly` because the official browser client reads them. Security headers are set in `next.config.ts`.
- **Backend identity**: `GET /auth/me` with `Authorization: Bearer <access token>` and `Contract-Version: 2.3.0` returns only `{"user":{"id":"<uuid>","email":"<email-or-null>"}}` with `Cache-Control: no-store`. Authentication is checked first; failures use neutral `UNAUTHENTICATED`, `INVALID_REQUEST`, `METHOD_NOT_ALLOWED` or `INTERNAL_ERROR` envelopes. The verified canonical Supabase subject UUID is the owner identifier. Tokens are accepted only with `ES256` or `RS256` signatures from the project's `/auth/v1/.well-known/jwks.json`, exact issuer and audience, valid expiry and `role: authenticated`. HS256, unsigned tokens, anonymous identities and service-role tokens are rejected. Tokens are never logged or stored by the backend.
- **Manual Supabase setup (owner action)**:
  1. Create or select the Supabase project. New projects created since 1 May 2025 use an asymmetric JWT signing key by default. In Project Settings → JWT Signing Keys, confirm that an ECC P-256 or RSA 2048+ key is available; the verifier never accepts HS256 or a shared secret. Existing projects: use Migrate JWT secret, then Rotate keys to an asymmetric key, and allow old access tokens to expire before revoking the legacy secret.
  2. In Authentication → URL Configuration, set the Site URL to `http://127.0.0.1:3000` and add `http://127.0.0.1:3000/auth/callback` to Redirect URLs.
  3. In Authentication → Providers, keep Email enabled, and enable Confirm email. Password sign-up requires at least 8 characters in the forms.
  4. In Project Settings → API Keys, copy the publishable key (`sb_publishable_...`). Older projects can create new API keys without affecting legacy keys. Never use the secret key or legacy `anon` JWT key.
  5. Put `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the ignored `frontend/.env.local`; Next.js loads this file automatically. Set `INTERIORLENS_AUTH_PROVIDER=supabase`, `SUPABASE_URL`, `SUPABASE_JWT_ISSUER=<project-url>/auth/v1` and optional `SUPABASE_JWT_AUDIENCE=authenticated` in the backend process environment. The backend does not load `.env` files automatically.
  6. For email delivery to arbitrary users, configure custom SMTP or a Send Email hook. The built-in sender delivers only to organization team addresses, and its 2-per-hour limit applies on every plan, so upgrading does not raise it. Keep the default auth email templates or make sure customized templates include the confirmation redirect.
- **Google OAuth (not configured)**: the sign-in page shows a disabled “Continue with Google” control and a note. Enabling it later needs a Google Cloud OAuth client, a Supabase provider configuration with the client id and secret, and redirect URL allowlisting. No OAuth code or credentials exist in this phase.
- **Free-tier limits (official Supabase documentation, December 2026)**: 50,000 monthly active users and two projects; free projects pause after seven days without database activity and can be restored from the dashboard; the built-in email sender accepts only organization team addresses and sends 2 messages per hour per project on every plan; custom SMTP or the Send Email hook works on the Free plan and allows raising the limit; sign-in token requests are limited to 150 per five minutes per IP with bursts up to 30; sign-up and recovery are limited to 30 per five minutes per IP with a 60-second per-user cooldown. Review Supabase data-processing terms before any real customer data is used. Access tokens default to a one-hour lifetime; no paid plan, custom SMTP or billing is enabled.
- **Session limitations**: sign-out uses local scope and clears auth and recovery cookies, but an access token already issued stays valid until it expires for offline JWKS verification. Password-reset links need the official PKCE recovery exchange in the same browser that requested the link; the app then requires the recovery marker bound to the verified session. A normal authenticated user can still change their own password through Supabase's API unless the project enables its current-password requirement. Live token issuance, explicit refresh, automatic refresh near expiry on navigation, two-account isolation and single-account sign-out isolation passed against the owner's Supabase project on 24 December 2026. Idle background browser auto-refresh without navigation, email delivery beyond the owner-tested flows and Google OAuth remain unverified.
- **Contracts**: the specification and `GET /auth/me` use 2.3.0. `GET /health` stays 2.1.0, the frontend connection snapshot stays 2.2.0 and protected operations stay 2.0.0.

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

- Backend: `.\\.venv\\Scripts\\python.exe -B -m pytest -c backend/pytest.ini backend/tests -q`, plus `.\\.venv\\Scripts\\python.exe -m pip check`. The suite covers health, database configuration, migrations, sessions, authorization, storage, authentication configuration, JWKS handling, token verification and `GET /auth/me`. On Windows the symlink escape test skips without Developer Mode or administrator rights; junction escape tests still run. Test files go to the ignored project `tmp/` directory.
- Frontend unit and component tests: `npm.cmd run test` in `frontend`. They cover the Phase 02D shell and Phase 03B.1 auth config, redirects, safe errors, callback and sign-out routes, forms and workspace states with mocked provider responses.
- Frontend checks and production build: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build`.
- Browser tests: `npm.cmd run test:e2e` in `frontend` uses the production server. `TEST_DEV=1 npm.cmd run test:e2e` uses the development server. Keep ports 3000 and 8000 free. The connection tests start and stop their own backend process on 127.0.0.1:8000. Auth browser tests run with synthetic runtime Supabase settings and mocked provider responses; no live account or email is used. Screenshots are written to the ignored `frontend/test-results` directory.

### Current limitations

- The connection snapshot proves backend process connectivity only. It does not test readiness, storage, database, GPU, models or rendering.
- The connection check runs once per page load. Use reload to recheck. There is no automatic retry or polling.
- No project, room, catalogue, upload, editor or export features exist yet. Only the authentication foundation and a protected `/workspace` placeholder exist; there is no shared or multi-user workspace.
- Both servers are loopback-only. No public binding or deployment is configured.
- Phase 03A adds internal primitives only. No project or room endpoint, upload, mask, variant or render exists yet.
- Automated tests use only synthetic test identities, synthetic keys and mocked provider responses. The owner manually verified core authentication flows against a real Supabase project; independent live checks verified JWKS retrieval, invalid-token rejection, explicit token refresh, automatic refresh near expiry on navigation, two-account cookie-session isolation and single-account sign-out isolation. Idle background browser auto-refresh without navigation is not verified; the verified automatic path is server-side refresh on the next request within the 90-second expiry margin. The owner confirmed on 24 December 2026 that the successful post-reset sign-in used the new password and that the rejected sign-in attempt used the old password. Without owner Supabase settings, `UnconfiguredAuthenticator` denies all requests and sign-in pages show the unavailable state.
- Google OAuth is not configured. Password recovery needs a configured email sender for non-team recipients. Sign-out clears the local session but does not revoke an already issued access token before its expiry.
- The automated auth tests do not replace owner-run live Supabase verification with a real project and test accounts.
- Owner identifiers are the raw Supabase subject UUIDs and are not bound to the issuer or project. Keep the configured Supabase project stable; switching projects can orphan ownership or misattribute data if another project contains the same user UUID. Adding an issuer namespace needs an approved migration.
- Encrypted client names, key management, deletion, retention, signed URLs and file uploads are not implemented.
- Storage directories do not set Windows ACLs. Reparse-point checks and atomic writes reduce races, but another local process with write access to the storage root can still race path checks.
- SQLite is the development database. Production persistence remains PENDING.

## Documentation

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