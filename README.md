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

**Phase 03A — secure data foundation (on branch `feature/phase-03a-data-foundation`, waiting for owner approval).** The Phase 02D shell and connection indicator are unchanged. The backend now includes local database, migration, private storage and authorization primitives. No HTTP route exposes them; `GET /health` is the only FastAPI route. Only process liveness is exposed. A connected indicator does not imply database, GPU, segmentation, catalogue or rendering readiness. No customer data, accounts, uploads or visualization tools are supported. Further phases require owner approval.

### Integration behavior

- Browser → Next.js `GET /api/connection` → FastAPI `GET /health` on `http://127.0.0.1:8000`.
- The Next.js route accepts no destination, path, query, body or credentials. It rejects queries, bodies and unsupported versions with `400 INVALID_REQUEST`. Non-GET methods return `405` with `Allow: GET` and no payload.
- The route reads the server-only `INTERIORLENS_BACKEND_ORIGIN` variable. If it is absent, the default is `http://127.0.0.1:8000`. Only that exact literal origin is accepted. Any other value fails closed to `{"connected":false}`.
- The route sends `GET /health` with `Contract-Version: 2.1.0`, no credentials, no redirects and no caching. It accepts only HTTP 200, `application/json`, `Cache-Control: no-store`, `Contract-Version: 2.1.0` and exactly `{"status":"ok"}`. The call and body read are bounded to two seconds and 1 KiB. Every failure returns `{"connected":false}`. No upstream error, address or configuration reaches the browser.
- The snapshot response uses `Contract-Version: 2.2.0`, `Cache-Control: no-store` and exactly `{"connected":boolean}`. The page checks once per load. Reload to check again. There is no polling, retry loop or generic proxy.

### Environment configuration

- Frontend settings are server-only. Do not use `NEXT_PUBLIC_*` variables for backend configuration. Do not put credentials in environment files.
- `frontend/.env.example` documents `INTERIORLENS_BACKEND_ORIGIN=http://127.0.0.1:8000`. Copy it to `frontend/.env.local` only if that default is correct. Real environment files are ignored by Git; the example stays trackable.
- No external production service is configured or required. Backend data settings are listed in `backend/.env.example` and the section below.

### Data foundation (Phase 03A)

- **Database**: local SQLite file through SQLAlchemy 2.1.10 and Alembic 1.20.1. `INTERIORLENS_DATABASE_PATH` sets the development file (default `storage/dev.db`). `INTERIORLENS_TEST_DATABASE_PATH` is required for the `test` environment and must differ from the development path. Only file paths ending in `.db`, `.sqlite` or `.sqlite3` are accepted. URLs and in-memory databases are rejected. A test path that names the same physical file as the development database, including through a hard link, is rejected.
- **Connections**: each connection enables foreign keys, WAL journal, `synchronous=NORMAL` and a 5000 ms busy timeout. Transactions start with an explicit `BEGIN`, so a failed migration rolls back its schema changes. Use `Database.session()` or `Database.transaction()`; call `Database.dispose()` at shutdown.
- **Migrations**: from the project root run `.\\.venv\\Scripts\\python.exe -m alembic -c backend/alembic.ini upgrade head`. Revision `0001_foundation` creates `projects`, `rooms`, their constraints and triggers that keep ownership and lineage columns write-once. Tests migrate disposable databases only.
- **Storage**: `PrivateStorage` writes under `INTERIORLENS_STORAGE_ROOT` (default `storage/`). The layout is `projects/{projectId}/{originals|working|masks|renders}/{fileId}` with private staging in `projects/{projectId}/tmp/`. Project and file references are server-generated and validated. Originals are immutable and published once. Derived areas publish atomically. SHA-256 is verified on read. Drive paths, UNC paths, links, junctions and reparse points are rejected. A per-call byte limit can only lower the configured cap. `cleanup_staging(projectId)` removes abandoned staging. No route serves these files. `PrivateStorage` performs no authorization; a caller must first authorize the project for the trusted owner.
- **Authorization**: `OwnerContext` holds the trusted principal. `UnconfiguredAuthenticator` always denies. `create_project`, `get_project`, `list_projects`, `rename_project`, `create_room` and `get_room` require an explicit transaction, reject owner fields in payloads and scope every query by owner. Missing and foreign private resources return the same `404 NOT_FOUND` error. Tests use synthetic identities only.
- **Contracts**: contract versions are independent under Data contracts §10. The specification is 2.2.0, `GET /health` stays 2.1.0, the frontend connection snapshot stays 2.2.0 and protected operations stay 2.0.0. Phase 03A adds no route and changes no contract.
- **Concurrency**: SQLite allows one writer at a time. WAL allows readers during a write. A writer waits up to `busy_timeout_ms` before it fails. Keep the database on a local disk, not a network share.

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

For development use `npm.cmd run dev` instead of build and start. Open http://127.0.0.1:3000. The indicator shows `Checking connection…`, then `Backend connected` or `Backend unavailable. Reload to check again.` Stop each server with Ctrl+C. No background service starts automatically.

### Test commands

- Backend: `.\\.venv\\Scripts\\python.exe -B -m pytest -c backend/pytest.ini backend/tests -q`, plus `.\\.venv\\Scripts\\python.exe -m pip check`. The suite covers health, database configuration, migrations, sessions, authorization and storage. On Windows the symlink escape test skips without Developer Mode or administrator rights; junction escape tests still run. Test files go to the ignored project `tmp/` directory.
- Frontend unit and component tests: `npm.cmd run test` in `frontend`.
- Frontend checks and production build: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build`.
- Browser tests: `npm.cmd run test:e2e` in `frontend` uses the production server. `TEST_DEV=1 npm.cmd run test:e2e` uses the development server. Keep ports 3000 and 8000 free. The connection tests start and stop their own backend process on 127.0.0.1:8000. Screenshots are written to the ignored `frontend/test-results` directory.

### Current limitations

- The connection snapshot proves backend process connectivity only. It does not test readiness, storage, database, GPU, models or rendering.
- The connection check runs once per page load. Use reload to recheck. There is no automatic retry or polling.
- No project, room, catalogue, upload, editor or export features exist yet. No authentication or shared use is supported.
- Both servers are loopback-only. No public binding or deployment is configured.
- Phase 03A adds internal primitives only. No project or room endpoint, upload, mask, variant or render exists yet.
- Production authentication is not implemented. `UnconfiguredAuthenticator` denies all requests; only synthetic test identities are supported.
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

## Development Rules

See [AGENTS.md](AGENTS.md) for permanent development rules and phase approval requirements.