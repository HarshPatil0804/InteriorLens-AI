# System Architecture — InteriorLens AI

**Version**: 1.0.0  
**Phase**: 01 — Requirements & Architecture  
**Status** — Phase 01E.1 design specification only

---

## 1. High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                            CLIENT (Next.js / React)                          │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌──────────────────┐  │
│  │  Project    │  │  Room       │  │  Catalogue  │  │  Rendering       │  │
│  │  Dashboard  │  │  Canvas     │  │  Browser    │  │  Preview         │  │
│  └──────┬──────┘  └──────┬──────┘  └──────┬──────┘  └────────┬─────────┘  │
└─────────┼────────────────┼────────────────┼─────────────────┼────────────┘
          │                │                │                 │
          ▼                ▼                ▼                 ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                           API GATEWAY (FastAPI)                              │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌──────────────────┐  │
│  │  Projects   │  │  Rooms      │  │  Catalogue  │  │  Rendering       │  │
│  │  API        │  │  API        │  │  API        │  │  API             │  │
│  └──────┬──────┘  └──────┬──────┘  └──────┬──────┘  └────────┬─────────┘  │
└─────────┼────────────────┼────────────────┼─────────────────┼────────────┘
          │                │                │                 │
          ▼                ▼                ▼                 ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                            SERVICE LAYER                                     │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────────────────┐  │
│  │  Segmentation   │  │  Catalogue      │  │  Rendering Pipelines        │  │
│  │  Service        │  │  Service        │  │  (Category-Specific)        │  │
│  │                 │  │                 │  │  ┌─────┐ ┌─────┐ ┌───────┐  │  │
│  │  • Wall Detect  │  │  • CRUD         │  │  │Wall │ │Floor│ │Light  │  │  │
│  │  • Floor Detect │  │  • Versioning   │  │  │Col. │ │Tex. │ │/Hang  │  │  │
│  │  • Cache/Version│  │  • Validation   │  │  └─────┘ └─────┘ └───────┘  │  │
│  └────────┬────────┘  └────────┬────────┘  └──────────────┬──────────────┘  │
└───────────┼────────────────────┼──────────────────────────┼──────────────────┘
            │                    │                          │
            ▼                    ▼                          ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                            DATA LAYER                                        │
│  ┌─────────────┐  ┌──────────────────┐  ┌────────────────────────────────┐  │
│  │  SQLite /   │  │  File Storage    │  │  Model Registry                │  │
│  │  PostgreSQL │  │  (Local/S3)      │  │  (Versioned Weights/Configs)   │  │
│  │             │  │                  │  │                                │  │
│  │  • Projects │  │  • Originals     │  │  • Segmentation Models         │  │
│  │  • Rooms    │  │  • Masks         │  │  • Rendering Configs           │  │
│  │  • Variants │  │  • Renders       │  │  • Catalogue Assets            │  │
│  │  • Catalogue│  │  • Assets        │  │                                │  │
│  └─────────────┘  └──────────────────┘  └────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Component Breakdown

### 2.1 Frontend (Next.js 14+, TypeScript, Tailwind, React Konva)

| Component | Responsibility |
|-----------|----------------|
| **Project Dashboard** | Project CRUD, listing, search, thumbnail grid |
| **Room Canvas** | Photo upload, mask overlay, click selection, zoom/pan (Konva) |
| **Catalogue Browser** | Search/filter by brand, category, colour; asset preview |
| **Rendering Preview** | Real-time parameter adjustment, before/after compare, export |
| **Variant Manager** | Version tree, diff view, revert, naming |
| **Export Panel** | PNG/JPEG/PDF generation with metadata injection |

**State Management**: React Query (server state) + Zustand (UI state)  
**Routing**: Next.js App Router with project-scoped route groups

### 2.2 Backend (FastAPI, Python 3.11, Pydantic v2)

| Module | Responsibility |
|--------|----------------|
| **Projects API** | CRUD, access control, variant management |
| **Rooms API** | Upload, EXIF handling, immutable storage, mask association |
| **Catalogue API** | Product CRUD, versioning, asset validation, search |
| **Rendering API** | Pipeline orchestration, job queue, status polling, result delivery |
| **Segmentation Service** | Model inference, caching, versioning, confidence scoring |
| **Rendering Pipelines** | Category-specific deterministic engines (see Section 4) |

**Async Runtime**: FastAPI + Uvicorn; CPU-bound work via `run_in_threadpool` or Celery (future)

### 2.3 Data Layer

| Store | Purpose | Isolation |
|-------|---------|-----------|
| **SQLite (dev) / PostgreSQL-compatible (future)** | Project and room records | Server checks owner and parent chain in scoped transactions. Foreign keys enforce integrity only. |
| **File Storage** | Private files under `storage/projects/{projectId}/` | Immutable catalogue bundles in separate read-only registry keyed by (brand_id, product_id, asset_version) |
| **Model Registry** | Versioned segmentation models, rendering configs | `storage/models/{name}/{version}/` |

### 2.4 AI/ML Layer

| Component | Technology | Determinism Strategy |
|-----------|------------|---------------------|
| **Wall Segmentation** | Candidate evaluation pending | Cache numbered masks by project, room, source digest, model ID/version, weights and preprocessing digest |
| **Floor Segmentation** | Evaluate independently | Same private scope plus plane estimation settings and calibration |
| **Rendering Configs** | JSON schemas per category | Versioned; hash included in render cache key |

---

## 3. API Contracts Overview

**Local integration** — The browser checks GET /api/connection once per page load. The Next.js route reads server-only INTERIORLENS_BACKEND_ORIGIN. Absent configuration defaults to http://127.0.0.1:8000. Accept only that literal origin, fail closed otherwise. Build the fixed /health path internally. No generic proxy, shared cache, CORS change or automatic retry. Bind both servers to loopback. See Data contracts §§9.1–9.2.

All contracts defined in `docs/DATA_CONTRACTS.md`. Key endpoints:

| Domain | Endpoints |
|--------|-----------|
| **Authentication** | `GET /auth/me` (Phase 03B.1, contract 2.3.0) |
| **Projects** | `POST /projects`, `GET /projects`, `GET /projects/{projectId}`, `PATCH /projects/{projectId}`, `DELETE /projects/{projectId}` (Phase 03B.2, contract 3.0.0; Phase 03C frontend, room summaries only) |
| **Rooms** | `POST /projects/{projectId}/rooms` and `GET /projects/{projectId}/rooms/{roomId}/preview` (Phase 03D multipart photograph upload and authenticated working-JPEG preview, Room contract 2.2.0; upload also accepts legacy 2.1.0; local/controlled testing pending PB-13). `GET /projects/{projectId}/rooms/{roomId}` and `GET /projects/{projectId}/rooms/{roomId}/masks` remain unimplemented and belong to later phases. |
| **Catalogue** | `GET /catalogue/search`, `GET /catalogue/{brand_id}/{product_id}`, `POST /catalogue` (admin) |
| **Rendering** | `POST /projects/{projectId}/variants`, `POST /projects/{projectId}/variants/{variantId}/render`, `GET /render/jobs/{jobId}` |

CreateVariantRequest freezes typed operations. RenderVariantRequest carries optional priority only. Both use one dispatcher, separate category engines and shared errors per [Data contracts](DATA_CONTRACTS.md) §§6,9. Reauthorize before loading data, checking private manifestHash caches, executing or serving results. Use 401 for missing authentication, indistinguishable 404 for hidden or absent private resources and 403 only for a forbidden action on a visible resource.

Local development uses one trusted synthetic owner on loopback with negative test identities. Production requires authenticated sessions. No anonymous project access.

**Authentication boundary (Phase 03B.1)** — Supabase Auth is the approved identity provider (ADR-019). The Next.js frontend uses the official `@supabase/ssr` cookie session and Next.js 16 `proxy.ts` session refresh. It exposes only sign-in, sign-up, confirmation status, password recovery, reset, error, callback, confirm, sign-out and a minimal protected `/workspace` placeholder. Signup confirmation and password-recovery email links use `/auth/confirm` with a token hash: GET renders a confirmation page without consuming the token, and an explicit same-origin POST verifies `type=email` or `type=recovery` server-side with Supabase `verifyOtp`, Origin/Host checks and a type-bound double-submit CSRF cookie. The confirmation document uses `Referrer-Policy: origin` so native form POSTs keep the real `Origin` header while `Referer` carries only scheme/host/port, never the token-bearing path or query. Rejected browser form submissions render a safe nonce-CSP HTML error page. Reset access requires a successful recovery verification and a short-lived recovery marker bound to the verified session id and cleared on sign-out or password reset. The PKCE `/auth/callback` route remains for other supported flows. Callback and sign-out redirects are relative so cookies stay on the requested host. Server components forward only the verified access token to the fixed loopback FastAPI origin; refresh tokens never leave the cookie session and no client-controlled destination exists. FastAPI independently verifies access tokens against the configured asymmetric JWKS and exposes `GET /auth/me` (contract 2.3.0) for identity plus the Phase 03B.2 authenticated project lifecycle routes (contract 3.0.0). `GET /health` remains 2.1.0. Unconfigured authentication fails closed. The application database remains local SQLite; Supabase PostgreSQL is not used. Google OAuth remains unconfigured and disabled in the UI.

---

## 4. Data Flow per Category

These diagrams show dependencies. A draft can start with either product or photo. Before dispatch persist validated numbered instances, geometry and permission masks. A render always consumes frozen inputs, never launches segmentation. Invert canvas transforms per Data contracts §4.2.

### 4.1 Wall Colours
```
Upload Room Photo
       │
       ▼
Store Immutable Original ──▶ Segmentation Service (Wall Detect)
       │                           │
       │                           ▼
       │                      Polygon Masks + Confidence
       │                           │
       ▼                           ▼
User Selects Wall + Catalogue Colour (validated)
       │                           │
       ▼                           ▼
Rendering Pipeline: Colour Application
  - Load original + mask
  - Apply colour with finish/opacity params
  - Preserve lighting/texture via blend mode
  - Output deterministic render
       │
       ▼
Store Render + RenderManifest (AssetPin per numbered wall)
```

### 4.2 Flooring / Tiles / Textures
```
Upload Room Photo
       │
       ▼
Store Immutable Original ──▶ Segmentation Service (Floor Detect + Plane Est.)
       │                           │
       │                           ▼
       │                      Floor Masks + Homography + Scale
       │                           │
       ▼                           ▼
User Selects Floor Region + Catalogue Texture
       │                           │
       ▼                           ▼
Rendering Pipeline: Perspective Texture Mapping
  - Load original + mask + homography
  - Warp texture to floor plane
  - Tile at real-world scale (mm/px from catalogue)
  - Apply grout pattern, layout
  - Output deterministic render
       │
       ▼
Store Render + Metadata
```

### 4.3 Lights and Hanging Items
```
Upload Room Photo
       │
       ▼
Store Immutable Original ──▶ (Optional) Room Geometry Estimation
       │                           │
       ▼                           ▼
User Clicks Position + Selects Catalogue Fixture
       │                           │
       ▼                           ▼
Rendering Pipeline: 3D Asset Placement
  - Load oriented source + pinned depth/geometry
  - Project click to 3D plane (ceiling/wall)
  - Load GLB/sprite + depth map
  - Scale to real-world dimensions
  - Clip controlled shadows to approved shadowRegion
  - Apply bounded emission inside glowRegion for "on" state
  - Output deterministic render (on/off variants)
       │
       ▼
Store Render + Metadata
```

---

## 5. Deployment Architecture

### Development (Phase 02-03)
- **Frontend**: `npm run dev` (Next.js on localhost:3000)
- **Backend**: `.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --no-access-log --no-proxy-headers` from repository root
- **Database**: SQLite file `storage/dev.db`
- **Storage**: Local filesystem `storage/`
- **Models**: Local `storage/models/`

### Future production options only, pending approval
- **Frontend**: Vercel / Netlify / Docker (static export or SSR)
- **Backend**: Docker → Kubernetes / Cloud Run / Fly.io
- **Database**: PostgreSQL (managed: Neon, Supabase, RDS)
- **Storage**: S3-compatible (MinIO, R2, S3) with signed URLs
- **Models**: S3 + CDN; versioned, immutable
- **Queue**: Redis + Celery for async rendering jobs

---

## 6. Future scaling options and local inference limit

| Dimension | Approach |
|-----------|----------|
| **Concurrent Users** | Horizontal pod scaling (K8s HPA); stateless API |
| **Rendering Throughput** | Async job queue (Celery); worker pool per category |
| **Model Inference** | Baseline below. Increase concurrency only with measured RAM, VRAM, latency and stability evidence. |
| **Storage** | Private outputs behind authorized endpoints. Public infrastructure only for redistribution-cleared catalogue data. |
| **Database** | Read replicas; connection pooling (PgBouncer) |
| **Cache** | Redis for session, catalogue search, render job status |

On the 4 GB GPU use batch size 1 and one active inference job across all workers. Serialize model load, warm-up, execution and unload. Bound admission using measured capacity. Reject overflow with 503 SERVICE_UNAVAILABLE and retry guidance. Remove cancelled queued jobs, stop active work at safe boundaries and discard late results. After OOM release allocations, restart unhealthy workers and verify readiness. Report failure or use an explicitly enabled validated CPU retry with recorded provenance. Never silently switch models.
---

## 7. Integration Points

| Integration | Protocol | Status |
|-------------|----------|--------|
| **Catalogue Import** | CSV/JSON → POST /catalogue/bulk | Designed |
| **Owner download** | Owner-bound signed URL, one-hour expiry | No delegation |
| **Client viewer** | Separate security design required | Future only |
| **Future: AR Viewer** | USDZ/GLB export from renders | Out of scope (MVP) |
| **Future: PWA** | Service Worker + IndexedDB | Phase 09+ |

---

## 8. Key Architectural Decisions

| Decision | Rationale |
|----------|-----------|
| **Monorepo (frontend/backend/shared)** | Shared types via `docs/DATA_CONTRACTS.md`; single deploy unit initially |
| **Category-specific pipelines** | No shared generative model; each category has unique physics (colour blend vs perspective warp vs 3D placement) |
| **Immutable originals + mask + params = render** | Enables determinism, audit trail, variant diffing, re-render with new params |
| **Project-scoped storage paths** | Enforces isolation at filesystem level; no cross-project queries possible |
| **Versioned everything (models, assets, configs)** | Reproducibility; cache invalidation; rollback capability |
| **Rule-based category routing** | No LLM guessing; explicit user selection maps to pipeline |
| **Local-first, no mandatory paid APIs** | Development on RTX 3050 (4GB VRAM); cloud optional |

---

## 9. PENDING Decisions

### PENDING: Segmentation Model Selection
**Context**: Need wall/floor detection model balancing accuracy, speed, licensing.
**Options**: SAM (Apache 2.0, ~2GB), YOLOv8-seg (AGPL-3.0), Custom U-Net, MediaPipe
**Blocked By**: Benchmark evaluation on interior photos; licensing review

### PENDING: 3D Asset Format for Lights/Hanging Items
**Context**: Catalogue assets may be GLB, USDZ, OBJ, or 2D+depth.
**Options**: GLB (Khronos), USDZ (Apple), 2D sprite + depth map, Custom LOD format
**Blocked By**: Catalogue partner format survey; web rendering perf tests

### PENDING: Rendering Engine — WebGL vs WebGPU vs Canvas2D
**Context**: Determinism vs performance trade-off.
**Options**: Canvas2D (verify determinism), WebGL2 (GPU, FP non-determinism), WebGPU (modern, limited support), Hybrid
**Blocked By**: Determinism validation across browsers/GPUs; perf benchmarks

### PENDING: Production persistence and migration from SQLite
**Context**: Phase 02 uses SQLite. Future storage must remain PostgreSQL-compatible.
**Options**: SQLite dev + PG prod; PG compatibility checks (Docker); SQLite with pg-compatible dialect
**Blocked By**: Team Docker familiarity; CI/CD constraints

### Authentication Provider (resolved for Phase 03B.1)
**Context**: Email/password vs SSO; impacts user model, sessions.
**Options**: NextAuth.js, Clerk, Supabase Auth, Custom JWT
**Decision**: Supabase Auth approved by the owner and implemented for Phase 03B.1 (ADR-019). The application database remains SQLite; Google OAuth and production deployment remain pending. Live provider verification (JWKS, invalid-token rejection, explicit refresh, automatic refresh near expiry on navigation, two-account isolation and single-account sign-out isolation) passed on 24 December 2026. The owner confirmed on 24 December 2026 that the successful post-reset sign-in used the new password and that the rejected sign-in attempt used the old password. Phase 03B.1 acceptance status is PASS.
**Blocked By**: None for the provider choice; production deployment remains blocked by ADR-018 and security evidence.

---

*Further phases require explicit owner approval.*