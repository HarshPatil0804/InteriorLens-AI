# InteriorLens AI architecture decisions

Phase 01E.1 • Documentation only • Phase 01D approved

ACCEPTED records governing direction. PROPOSED needs approval. PENDING needs evidence or a choice. The matrix records specification changes only. [Data contracts](DATA_CONTRACTS.md) remains the sole interface authority. No implementation or later phase is authorized.

## Invariants

Use exact validated catalogue products and immutable asset versions. Keep original room bytes immutable and customer data project-private. Extract geometry separately from deterministic final rendering. Never use unrestricted generative editing or invent products. Automatically detect, separate and number walls for independent catalogue colours. Automatically detect floors and apply perspective-correct textures. Place lights and hanging items from manual points. Support manual correction, either product/photo order and responsive phone, tablet and desktop workflows. The initial local MVP requires no paid AI API.

## Document key

A = [AGENTS](../AGENTS.md), R = [README](../README.md), P = [Product requirements](PRODUCT_REQUIREMENTS.md), S = [System architecture](SYSTEM_ARCHITECTURE.md), C = [Data contracts](DATA_CONTRACTS.md), L = [Rendering pipeline](RENDERING_PIPELINE.md), I = [Security and isolation](SECURITY_AND_DATA_ISOLATION.md), T = [Testing strategy](TESTING_STRATEGY.md), Q = [Quality gates](QUALITY_GATES.md), D = [Development roadmap](DEVELOPMENT_ROADMAP.md). Section references use this key throughout.

## Phase 01E.1 reconciliation matrix

All rows applied to documentation only. C 2.0.0 breaks the draft v1 shapes because a single unversioned reference cannot enforce ownership, precise replay or independent assignments. The v2 spec uses main asset role and per-file hashes for multi-file bundles. A shared Contract-Version header keeps paired requests and responses synchronized without changing route paths.

| Item | Original conflict and sources | Applied direction and affected documents | Remaining checkpoint |
| --- | --- | --- | --- |
| 001 | S §3 category routes vs C §6 saved variants | S/C/L use one variant dispatcher and discriminated operations | G1 wire tests |
| 002 | C §9 blanket 403 vs I private absence | C/I/S/T/Q distinguish 401, private 404 and visible-action 403 | G2 enumeration tests |
| 003 | C §6 single assignment vs T/D composition | C/L/T permit ordered same-category operations, immutable history and later mixed layers | Mixed major requires new scope |
| 004 | C §4 lacks revisions, L §5 pinning open | C/L/S pin accepted immutable masks, provenance and digests | G3 offline replay |
| 005 | S §2 image-only cache vs I project scope | C/I/S/L/T isolate private manifests and reauthorize hits | G2 poisoning tests |
| 006 | P §§3,5 story vs aggregate targets | Q governs P/T/D comparisons with separate populations and timings | Empirical sign-off |
| 007 | P §4.3 P1 vs §6 minimum | P/C/L/Q/D require bounded P0 shadows and on/off where applicable | Asset validation in 06 |
| 008 | D documentation milestone vs A §7 | D/R preserve A and reserve initial commit for approved Phase 02 | Final audit and staged review |
| A | S §7 viewer token vs I owner-only | S/I/P/R restrict MVP to owner | Separate sharing design |
| B | S §2 foreign keys treated as permissions | S/I/T/Q require scoped transactions and owner checks | G2 negative tests |
| C | S §3 and C §5 inconsistent product keys | C/S/P/I/T pin brand_id, product_id, asset_version and digest | Verify supplier records |
| D | C §§4–6 incomplete wall, placement and effect geometry | C/L/S/T bind oriented coordinates, numbered masks, transforms, anchors and permission maps | Controlled fixtures |
| E | S §6 batching vs T local hardware | S/C/T/Q/D restrict GPU concurrency, overload and recovery | Measure queue and memory budgets |

## Decision records

### ADR-001 — Unified variant rendering

**Status** — ACCEPTED

- **Context** — S and C disagree on where parameters live.
- **Decision** — Keep POST /projects/{projectId}/variants with CreateVariantRequest containing roomId, name, optional description and renderSpec. Return CreateVariantResponse with variant and optional renderJobId. Validate category and parameters together. POST /projects/{projectId}/variants/{variantId}/render accepts RenderVariantRequest with optional priority only. Return RenderVariantResponse with jobId and queued or started. GET /render/jobs/{jobId} returns GetRenderJobResponse with queued, running, completed or failed. Both submission paths use the same dispatcher.
- **Alternatives considered** — Three public routes or resubmitting parameters at execution.
- **Rationale** — One validated snapshot prevents divergent replay.
- **Consequences** — Dispatch wall-colour → WallColourParameters (wallMask, wallNumber, asset, blendMode, finish/opacity), floor-texture → FloorTextureParameters (floorMask, plane, asset, pattern, origin, rotation, scale and grout), light-fixture → LightFixtureParameters (position, asset, resolved mounting point, rotation, height and light controls). Keep separate renderers. Future combined requests use the same creation envelope with a combined discriminator and ordered typed operations under a new contract major.
- **Security implications** — Use strict Pydantic validation, reject extra keys and unauthorized references. Use C §9 ApiError for HTTP failures and RenderError for failed jobs with safe code, message, correlationId and recoverable flag.
- **Testing requirements** — Round-trip each request/response pair, enforce status transitions, bad discriminators, incompatible versions and job isolation.
- **Affected documentation** — S §3, C §§6,9–10, L §§2–4, T API
- **Remaining questions** — C §§6,10 define version negotiation and started-to-running mapping. Breaking changes require a major version.

### ADR-002 — Private resource authorization

**Status** — ACCEPTED

- **Context** — A guessable resource must not disclose ownership.
- **Decision** — Authenticate first (401 if absent or invalid). Resolve ownership from trusted createdBy and scope each parent and child. Missing or inaccessible private objects return identical 404 NOT_FOUND. Use 403 FORBIDDEN only for a prohibited action on an object the caller may know exists.
- **Alternatives considered** — Universal 403 or universal 404.
- **Rationale** — Conceal private existence while keeping visible action errors useful.
- **Consequences** — Check before retrieval, rendering, cache lookup and delivery, including job polling. Recheck at execution, publication and signed-link redemption.
- **Security implications** — Match body shape, message and headers without IDs, paths or private metadata. Use fresh opaque correlation IDs.
- **Testing requirements** — Compare absent and foreign responses including timing distributions, swap same-owner project children and revoke queued access. Assert no asset reads, cache hits or side effects.
- **Affected documentation** — C §§3,6,9, I Ownership, S §§3,7, T Adversarial
- **Remaining questions** — PENDING before shared use. Resolve provider and viewer permissions. Owner-only until approved.

### ADR-003 — Ordered operations and history

**Status** — ACCEPTED

- **Context** — One category does not imply one wall.
- **Decision** — Freeze an ordered list per state revision. MVP allows only one category per list, including separate assignments to numbered walls. Map existing single parameters to one operation internally. Future mixed order is walls, floors, then objects in explicit back-to-front order. Apply each object shadow behind its cutout and bounded glow after it.
- **Alternatives considered** — Flatten successive exports or invent a combined engine.
- **Rationale** — Replay from the original preserves editability.
- **Consequences** — Pin stable operation IDs and predecessor references. Reject missing, cyclic or forward dependencies. Later operations win authorized overlaps only. Undo/redo select immutable snapshots, a new edit branches history and reset selects the original.
- **Security implications** — Intersect each write with its approved visible mask minus protected pixels. Never allow a later layer to expand earlier permissions.
- **Testing requirements** — Replay ordered overlaps, distinct wall colours, undo, redo and reset. Reject mixed MVP payloads.
- **Affected documentation** — C §6, L §§1–4, T Category oracles, D Phase 07
- **Remaining questions** — C §6 specifies one operation per assignment. Mixed workflows need later approval.

### ADR-004 — Immutable geometry and replay

**Status** — ACCEPTED

- **Context** — Model reruns can produce different geometry.
- **Decision** — Every render pins project, room, original identity and SHA-256, accepted mask ID, immutable revision and SHA-256 per operation including placement footprint and effects, model ID/version, preprocessing configuration and digest, coordinate convention, geometry, brand/product and asset IDs, versions and hashes, renderer and configuration versions, parameters and seed.
- **Alternatives considered** — Resolve latest mask or infer on demand.
- **Rationale** — Reproducing a segmentation experiment is independent of reproducing a render.
- **Consequences** — Persist accepted masks before dispatch. Manual correction creates a child revision retaining provenance. For purely manual geometry record an explicit no-model origin and versioned geometry producer. Never invent a model.
- **Security implications** — Bind normalized coordinates to the oriented image, top-left origin, x right and y down. Map finite [0,1] axes to [0,W−1] and [0,H−1]. Reject missing or mismatched dependencies.
- **Testing requirements** — Replay with inference disabled after upgrades and corrections. Verify zero model calls, original hashes and authorized historic revisions. Reject stale references for new edits.
- **Affected documentation** — C §§4,6–7, L §5, I Request and render validation
- **Remaining questions** — C §§4,6 specify revision retrieval, conflicts, manual origin and hashing. Verify in 03.

### ADR-005 — Project-private caches

**Status** — ACCEPTED

- **Context** — Equal images do not imply shared permissions.
- **Decision** — Namespace all private entries by project and room. Hash the complete ADR-004 manifest including ordered categories, mask revisions and digests, asset hashes, canonical parameters, model, renderer and config versions, runtime, colour profile and encoder. Include extraction settings for segmentation caches.
- **Alternatives considered** — Image-only hashes or concatenating strings.
- **Rationale** — Complete structured keys prevent ambiguous or stale reuse.
- **Consequences** — Materialize schema defaults, reject duplicate keys and nonfinite values, normalize negative zero, preserve array order and serialize a versioned typed object as canonical UTF-8 JSON using RFC 8785 before SHA-256. Exclude clocks and job IDs. Changed inputs miss. Purge on deletion and invalidate revoked or corrupt entries.
- **Security implications** — Authorize and verify rights before every hit. Never deduplicate private outputs across projects. Only immutable licensed catalogue content may use a separate read-only global cache.
- **Testing requirements** — Compare Python and TypeScript canonical vectors, permuted keys and operation order. Vary every input, poison entries and test identical photos across projects.
- **Affected documentation** — S §§2,6, C §6, I Request and render validation, T Deterministic replay
- **Remaining questions** — Cross-language canonical vectors required in 03.

### ADR-006 — Quality authority and measurement

**Status** — ACCEPTED

- **Context** — Stories mix individual limits with population statistics.
- **Decision** — Q is the canonical gate register and T defines procedures. Require 100% original SHA-256 preservation, zero unauthorized pixel changes, 100% deterministic pixels in the pinned environment and 100% forbidden cross-project rejection. Enforce ADR-016 byte checks separately.
- **Alternatives considered** — Treat every estimate as a release guarantee.
- **Rationale** — Correctness cannot be averaged away.
- **Consequences** — Use the threshold crosswalk below. Unmeasured accuracy and latency remain provisional.
- **Security implications** — Only explicit masks authorize writes. Antialiasing defaults to zero extra width. Any guard needs versioned approved width and bitmap clipped to visible surfaces. Shadow and light masks must be separately approved before rendering.
- **Testing requirements** — Inject a one-unit spill, fail missing mandatory evidence and retain raw distributions, counts and failures.
- **Affected documentation** — P §§3,5, T Metrics and Hardware, Q G2–G8
- **Remaining questions** — PENDING after 04/05 and 08 benchmarks. Owner ratifies binding targets.

### ADR-007 — Controlled lighting is P0

**Status** — ACCEPTED

- **Context** — The minimum checklist requires shadow and light states.
- **Decision** — Require exact catalogue cutout derived from a verified 3D asset or sprite with depth, explicit resolved anchor, manual plane placement, catalogue scale, rotation and alpha compositing. Support controlled shadows for applicable fixtures and on/off with bounded glow for emitters.
- **Alternatives considered** — Plain overlays or full scene simulation.
- **Rationale** — Meet the checklist without claiming photometric accuracy.
- **Consequences** — Pin effect kernels, intensity, offsets and clipping masks. P1/P2 includes physically based rendering, ray tracing, generated reflections, metric intensity, full-room relighting and global illumination.
- **Security implications** — Exclude protected pixels and reject effects lacking permissions. Off disables emission.
- **Testing requirements** — Verify anchor endpoints, scale, transparent edges, shadow bounds, on/off replay and zero spill outside footprint and approved effects.
- **Affected documentation** — P §§4.3,6, C §6, L §4, D Phase 06
- **Remaining questions** — PENDING before 06. Verify asset format, calibration and effect presets.

### ADR-008 — Initial commit and phase gates

**Status** — ACCEPTED

- **Context** — The documentation milestone precedes permission to commit.
- **Decision** — Complete the architecture audit after approved 01E edits. Obtain owner approval before Phase 02. Only in Phase 02 normalize to main, create the authorized structure, test, review and report. Obtain explicit owner acceptance before the first local conventional commit.
- **Alternatives considered** — Commit documentation during 01D.
- **Rationale** — A §§1,7 govern the milestone.
- **Consequences** — Verify branch, staged names and full staged diff including documentation against the approved inventory immediately before committing.
- **Security implications** — Exclude unrelated files, customer data, credentials and local environments. No remote, push or deployment implied.
- **Testing requirements** — Record actual status, staged review and approval evidence. Stop on mismatch.
- **Affected documentation** — A §§1,7, D Phases 01–02, R status
- **Remaining questions** — None for timing.

### ADR-009 — Development stack

**Status** — ACCEPTED

- **Context** — Windows development requires a reproducible baseline.
- **Decision** — Next.js, TypeScript and Tailwind with FastAPI, Pydantic, Python 3.11, OpenCV, NumPy, Pillow and SQLite for development.
- **Alternatives considered** — Alternative Python runtimes or production database locally.
- **Rationale** — Matches approved tooling.
- **Consequences** — Lock verified packages before builds. Phase 02B uses pip-compatible direct requirements (.in) and complete SHA-256 wheel locks for Windows AMD64 CPython 3.11. The development lock includes the runtime lock. Keep approved packaging tools in bootstrap.lock, separate from application dependencies. This uses the existing installer without an additional resolver. On changes resolve both inputs with pip dry-run reports, verify non-yanked PyPI release metadata and wheel digests, review licences and advisories, regenerate exact pins, check runtime closure separately and test with hash enforcement. Other platforms require separate resolution.
- **Security implications** — Review native dependencies and advisories.
- **Testing requirements** — Clean build and contract smoke tests.
- **Affected documentation** — R stack, S §§2,5, D Phase 02
- **Remaining questions** — PENDING in 02. Node and package versions and renderer backend require verification.

**Phase 02C frontend locking** — Use exact direct pins, npm 11 and the npm lockfile in frontend for Node 24. Verify with npm ci using strict peers, engine checks and disabled lifecycle scripts. Inspect integrity, native packages, licences and advisories before updates. Use the standalone Next ESLint plugin with typescript-eslint because the full configuration pulls plugins whose declared ranges exclude ESLint 10. The Playwright suite uses an installed browser to avoid unnecessary downloads. Windows x64 was tested. Other targets require verification.

### ADR-010 — Local-first processing

**Status** — ACCEPTED

- **Context** — Customer photographs are private.
- **Decision** — Use local processing and loopback development without mandatory paid APIs.
- **Alternatives considered** — External inference by default.
- **Rationale** — Reduce disclosure and recurring cost.
- **Consequences** — External processing requires separate authorization and approved terms.
- **Security implications** — No customer transfer without consent and purpose limits.
- **Testing requirements** — Verify offline paths and no unapproved egress.
- **Affected documentation** — A §§2–3, I Lifecycle, S §5
- **Remaining questions** — None for local default.

### ADR-011 — Commercial model eligibility

**Status** — PENDING

- **Context** — Architecture and checkpoint licences can differ.
- **Decision** — Require separate evidence for code, weights, training data and intended commercial redistribution. No production selection.
- **Alternatives considered** — Infer rights from model family.
- **Rationale** — Avoid unsupported rights claims.
- **Consequences** — SegFormer, PP-LiteSeg, MobileSAM and Depth Anything V2 Small remain candidates only. ADE20K is not cleared. Earlier model lists confer no approval.
- **Security implications** — Verify provenance and digests before loading.
- **Testing requirements** — Review terms for evaluation before acquisition and repeat G9 before shipping.
- **Affected documentation** — P §7, S §9, T Dependency, Q G9
- **Remaining questions** — PENDING in 03–05 and 09. Approve eligible candidates and evidence or block affected use.

### ADR-012 — Catalogue rights

**Status** — ACCEPTED

- **Context** — Product codes may collide across brands.
- **Decision** — Resolve exact brand, product, version and digest. Verify rights for import, rendering, export and redistribution.
- **Alternatives considered** — Lookup by bare code or use substitutes.
- **Rationale** — Protect identity and commercial permissions.
- **Consequences** — Block missing, expired or revoked rights even for cached results.
- **Security implications** — Restrict registry writes and separate private files.
- **Testing requirements** — Exercise collisions, tampering and licence expiry.
- **Affected documentation** — P §7, C §5, I Request and render validation
- **Remaining questions** — PENDING before 03 ingestion. Confirm identifier encoding and vendor evidence.

### ADR-013 — CPU and GPU qualification

**Status** — PROPOSED

- **Context** — The reference laptop has 4 GB VRAM and 16 GB RAM.
- **Decision** — Evaluate batch one CPU and GPU at 512 and 640 px. Pin the execution backend for each replay.
- **Alternatives considered** — GPU-only execution or silent degradation.
- **Rationale** — Feasibility needs measured evidence.
- **Consequences** — Bound queues. Allow explicit reported CPU retry only if validated.
- **Security implications** — Clear failed jobs without mixing project buffers.
- **Testing requirements** — Measure cold/warm percentiles, RAM, VRAM, concurrent requests and OOM recovery.
- **Affected documentation** — S §§5–6, T Hardware, Q G7–G8
- **Remaining questions** — PENDING in 04–05 and 08. Select backend and capacity from evidence.

### ADR-014 — Safe decoding budgets

**Status** — ACCEPTED (29 December 2026) under the owner-approved revised limits after final verification on Windows and WSL Ubuntu 24.04 Linux.

- **Context** — Compressed size does not bound decoded memory.
- **Decision** — Accept JPEG, PNG and WebP only; HEIC and animated or multi-frame images are explicitly unsupported. Preserve the 50,000,000-byte compressed file cap, enforced independently from multipart overhead. Before allocation, require both sides greater than 1 and at most 8,000 px, at most 24,000,000 total pixels and at most 96,000,000 estimated decoded RGBA bytes. Decode in a separate worker with an OS-enforced 1,024 MiB memory ceiling, a 15-second parent kill timeout, one active decoder and immediate recoverable busy refusal with no queue. Require 1,536 MiB (1,024 MiB worker ceiling plus 512 MiB system headroom) of measured available memory before staging. Produce a metadata-free JPEG preview with a 1,600 px maximum long edge. Validate signatures and decoder format, reject bombs and malformed data, apply EXIF orientation once, normalize colour with safe sRGB/ICC conversion, strip metadata and clean staging on every outcome.
- **Alternatives considered** — Larger limits measured in Stage A (12,000 px, 50 MP, 200 MB, 1,536 MiB) and a bounded upload queue. The owner selected lower limits and immediate busy refusal. HEIC and AVIF remain deferred with no approved decoder.
- **Rationale** — Stage B measurements under the production OS guard show all approved maxima complete well below the ceiling and timeout, while the limits bound hostile inputs. One active decoder prevents host memory exhaustion.
- **Consequences** — Pillow 13.0.0 is pinned in both Windows and Linux locks. The Windows guard uses a Win32 Job Object (process and job memory limit plus kill-on-close); Linux uses `RLIMIT_AS`. Missing or unsupported guards fail closed. Uploads are enabled for local/controlled testing only while PB-13 remains OPEN.
- **Security implications** — Worker memory and time are enforced by the OS and supervisor, not only estimated bytes. Compressed file bytes are streamed to private staging and never buffered unrestricted in memory. Metadata, EXIF/GPS/XMP/ICC and embedded previews are removed from derivatives and API responses; the private immutable original keeps its exact bytes. Pillow 13.0.0 has OSV advisory GHSA-rr9w-vmjp-9cg9 / CVE-2026-137940 (moderate; ImageMath divide/modulo on crafted mode-I TIFF; no fixed release as of 29 December 2026). Mitigation: decoder code never uses `ImageMath` and TIFF is rejected before decode; `osv-scanner.toml` documents a time-limited exception with expiry 31 March 2027. This residual risk requires owner awareness for production use.
- **Testing requirements** — Automated and measured verification covers format/signature mismatch, bombs, exact boundaries, all EXIF orientations, alpha/CMYK/ICC normalization, metadata removal, busy refusal, unavailable headroom, OS guard allocation denial, supervisor timeout and crash, storage/database failure compensation and staging cleanup after success, failure, timeout, crash and restart. Windows was measured natively; Linux `RLIMIT_AS` was verified in WSL Ubuntu 24.04 with the full backend suite and measured worker runs. Native Linux CI must confirm the committed gates before release.
- **Affected documentation** — P FR-PL-002, I Upload, T Adversarial; [Phase 03D ADR-014 decoder evidence](PHASE_03D_ADR014_DECODER_EVIDENCE.md), [Data contracts](DATA_CONTRACTS.md) §4.2, [Security and data isolation](SECURITY_AND_DATA_ISOLATION.md).
- **Remaining questions** — Production retention, deletion and encryption (PB-13) remain OPEN; uploads stay limited to local development and controlled testing until those controls are approved. Native Linux CI confirmation is pending; local Linux verification passed in WSL Ubuntu 24.04.
- **Phase 03D Stage A evidence (28 December 2026)** — Bounded Pillow 13.0.0 decoder experiments are recorded in [Phase 03D ADR-014 decoder evidence](PHASE_03D_ADR014_DECODER_EVIDENCE.md). Stage A proposed limits were revised by the owner on 29 December 2026; the final verification section records the accepted limits and Stage B measurements.

### ADR-015 — Retention and deletion schedules

**Status** — PENDING

- **Context** — Recovery needs compete with privacy.
- **Decision** — Retain originals during authorized project lifetime. Revoke access on deletion, cancel work and purge related files, records, keys and caches.
- **Alternatives considered** — Short expiry or longer recovery windows.
- **Rationale** — Avoid indefinite abandoned data.
- **Consequences** — Track failed purges and prevent resurrection from backups.
- **Security implications** — Constrain cleanup to verified scope.
- **Testing requirements** — Test crash cleanup, deletion races and restore.
- **Affected documentation** — I Lifecycle, D Phases 03,09
- **Remaining questions** — PENDING before customer use. Approve temporary, audit, cache and backup expiry and deletion deadlines.

### ADR-016 — Lossless verification

**Status** — ACCEPTED

- **Context** — Exports may include timestamps or lossy encoding.
- **Decision** — Compare every decoded channel and dimension against frozen oriented reference pixels outside authorized regions and across full replay outputs. Require byte-identical canonical lossless PNG with pinned runtime, codec, compression, metadata and colour conversion.
- **Alternatives considered** — JPEG or visual similarity checks.
- **Rationale** — Equal pixels alone do not prove stable encoding.
- **Consequences** — Keep timestamped PNG, JPEG and PDF exports separate from canonical files.
- **Security implications** — Strip private metadata and retain original byte identity.
- **Testing requirements** — Compare uncached repeats, fresh process and cache hit. Check PNG bytes and decoded samples separately.
- **Affected documentation** — P §5.2, L §1, T Deterministic replay, Q G3
- **Remaining questions** — PENDING before 04. Pin profile, interpolation, rounding and encoder settings.

### ADR-017 — Responsive editor state

**Status** — ACCEPTED

- **Context** — Either input may arrive first.
- **Decision** — Maintain project-scoped draft selection independent of capture order. Validate both before submission. Use oriented source coordinates across phone, tablet and desktop.
- **Alternatives considered** — Screen-relative saved clicks or fixed wizard order.
- **Rationale** — Keep placement stable across devices.
- **Consequences** — Invert zoom and letterboxing before saving coordinates.
- **Security implications** — Clear stale project state and reject late foreign replies.
- **Testing requirements** — Test both orders, touch and keyboard at 375, 768 and 1366 CSS px.
- **Affected documentation** — S §2.1, T Browser, D Phase 07
- **Remaining questions** — PENDING before 07. Validate preview library and camera support.

### ADR-018 — Deployment feasibility

**Status** — PENDING

- **Context** — A local candidate is not a production deployment.
- **Decision** — Keep hosting undecided until security, cost, capacity and recovery evidence is reviewed.
- **Alternatives considered** — Local distribution or managed infrastructure.
- **Rationale** — No verified production capacity exists.
- **Consequences** — Require separate owner deployment approval.
- **Security implications** — Gate shared use on authentication, isolation, transport protection and recovery.
- **Testing requirements** — Review access controls, restore, load, privacy and rollback evidence.
- **Affected documentation** — S §§5–6, I Lifecycle, D Phase 09
- **Remaining questions** — PENDING in 09. Select hosting, persistence, provider and operating budget.

### ADR-019 — Supabase Auth identity foundation

**Status** — ACCEPTED for Phase 03B.1 by explicit owner approval of Supabase Auth as the authentication provider. Production deployment and Phase 03B.2 remain unapproved.

- **Context** — `OwnerContext` and scoped project authorization exist, but no verified identity source was wired to HTTP. Email/password authentication is required before customer use. The product and architecture documents listed NextAuth.js, Clerk, Supabase Auth and custom JWT as options (PENDING Authentication Provider).
- **Decision** — Use Supabase Auth for email/password authentication, email confirmation and password recovery. The Next.js frontend uses the official `@supabase/ssr` cookie session pattern (`createBrowserClient`, `createServerClient`, `proxy.ts` session refresh, PKCE code exchange in a same-origin callback). FastAPI independently verifies each access token against the configured project's asymmetric JWKS. The verified canonical UUID subject is the owner identifier `OwnerContext.user_id` (`identity_source: trusted-session`); the configured issuer is validated on every token. No identity mapping table or schema migration is needed. Application data, projects and rooms remain in local SQLite through SQLAlchemy and Alembic revision `0001_foundation`. The application never uses a Supabase database, service-role key or secret key.
- **Alternatives considered** — NextAuth.js, Clerk or custom JWT issuance. They add another identity store or self-managed signing keys without improving the owner-only model. The Supabase Python SDK was rejected because a small PyJWT plus JWKS verifier avoids pulling the full SDK and its unused PostgREST, storage, realtime and functions clients.
- **Rationale** — The owner approved the provider direction. Asymmetric JWKS verification lets FastAPI validate tokens locally without per-request calls to the Auth server and without sharing a symmetric secret. Using the provider subject directly preserves existing `Project.created_by` ownership and the 401/404/403 contract.
- **Consequences** — Contract specification advances to 2.3.0 with the additive `GET /auth/me` operation (`AuthMeResponse`, version 2.3.0). `GET /health` remains 2.1.0, the frontend connection snapshot remains 2.2.0 and protected operations remain 2.0.0. Supabase projects must use an asymmetric signing key (ECC P-256/ES256 or RSA 2048/RS256); legacy HS256 projects are rejected and need a dashboard key migration, not a weaker verifier. Email confirmation must stay enabled. Google OAuth remains unconfigured; the UI shows a disabled control. Logout calls `signOut({ scope: "local" })` and clears locally scoped auth cookies, but an access token already issued remains valid until `exp` (default one hour) for offline verification. Immediate revocation would need a later approved session check.
- **Security implications** — Only public publishable keys (`sb_publishable_...`) reach the browser; legacy anon JWT keys and secret keys are rejected. Backend JWKS access is limited to the configured provider origin (HTTPS externally, loopback HTTP only for a local Supabase CLI stack), with a 3 s timeout, 64 KiB response cap, 32-key cap, 10 min cache lifetime and at most one refresh per 30 s for unknown key ids. Tokens are limited to 8192 characters, 30 s clock skew, `ES256`/`RS256` only, no `jwk`/`jku`/`x5u`/`crit` headers, no anonymous or service-role identities. Session cookies use `SameSite=Lax`, `Secure` on HTTPS and are intentionally not `HttpOnly` because the official browser client reads them; XSS protection relies on framework escaping and the restricted CSP. Sign-out is a same-origin POST CSRF-checked against Origin and Host. Post-login redirects are limited to `/workspace` and `/reset-password`. No token is logged or forwarded to FastAPI except the access token; refresh tokens never leave the cookie session. Failures show neutral messages to reduce account enumeration.
- **Testing requirements** — Deterministic Pytest verification with test-time keys covers valid, missing, malformed, unsigned, algorithm-confused, wrong-issuer, wrong-audience, expired, future-not-before, missing/invalid subject, anonymous/service-role, oversized, unknown-key, rotation, timeout, malformed JWKS, bounded refresh, unconfigured and identity-isolation cases. Vitest and Playwright tests use mocked provider responses and synthetic sessions. Live provider smoke tests remain unavailable until the owner configures a Supabase project and test accounts.
- **Affected documentation** — C §§9.3,10; S §§2.1,3,9; I Ownership/Lifecycle; T Phase 03B.1 acceptance; R status and configuration; P, S Authentication Provider (resolved for Phase 03B.1); Q G2/G9 evidence.
- **Remaining questions** — Live Supabase verification is complete for the Phase 03B.1 scope (owner-confirmed 24 December 2026); SMTP/email delivery beyond the built-in free-tier limits, Google OAuth client setup, custom SMTP, production cookie/domain policy, token revocation semantics if required, and Phase 03B.2 project/room APIs. Production blockers remain tracked in Security and data isolation. Owner identifiers are currently the raw provider subject UUIDs and are not namespaced by issuer or project: changing `SUPABASE_URL` can orphan existing ownership or misattribute data if another project contains the same imported user UUID. Keep the configured project stable; adding an issuer-bound identity namespace needs owner approval and a migration rather than a Phase 03B.1 schema change.

### ADR-020 — Firebase Authentication as identity-provider alternative

**Status** — PROPOSED. Research and documentation only (25 December 2026). Not accepted; no migration is authorized. ADR-019 and the verified Phase 03B.1 Supabase Auth implementation remain in force.

- **Context** — The owner asked for a feasibility assessment of Firebase Authentication with Supabase PostgreSQL and Storage as a possible production alternative. Blockers at the time included custom email delivery for arbitrary recipients (PB-02, since closed by owner approval on 26 December 2026), token revocation before expiry (PB-12), and Supabase Free project pausing (PB-04). The priority email gap was PB-02 on the current Supabase Auth path.
- **Decision (proposed)** — Keep Supabase Auth as the accepted identity provider for now. PB-02 was resolved on the Supabase Auth path with custom SMTP (closed by owner approval on 26 December 2026); do not initiate an authentication migration. If the owner later selects Firebase and a proof of concept succeeds, prefer Firebase Auth with FastAPI as the only data gateway to Supabase PostgreSQL and private Storage, plus a provider-independent internal owner UUID and an issuer-bound `(provider, issuer, subject)` identity mapping. Apply the secure provisioning and explicit linking requirements in [Production feasibility](PRODUCTION_FEASIBILITY.md) §12.3.1 and the durable, retryable and auditable deletion workflow in §12.5, not an atomic cross-provider transaction. Do not match accounts by email. Enable official Supabase Third-Party Auth only if direct browser-to-Supabase access is separately approved.
- **Alternatives considered** — Keep Supabase Auth and add custom SMTP or a Send Email hook (current recommendation); Firebase Auth with official Supabase Third-Party Auth for direct client access; Firebase Auth with Identity Platform upgrade for blocking functions and SLA (Cloud Functions/Blaze billing boundary).
- **Rationale** — Supabase Auth is implemented and verified with 355 passing GitHub CI tests; Firebase Spark has low email limits. After Identity Platform upgrade, Spark has a 3,000 Tier-1 DAU/day daily limit, while Blaze uses 50,000 Tier-1 MAU monthly free allowances and needs a billing account. The non-UUID Firebase UID requires identity migration and session rework. No inactivity pause was identified for Firebase Auth in the reviewed pages, but this is not an availability guarantee: outages, quota limits, suspensions or policy changes can interrupt it. Firebase Auth is operationally separate from the Supabase project pause, but it does not remove Supabase PostgreSQL/Storage pause risk.
- **Consequences** — If later approved, the frontend auth flow, FastAPI verifier, identity model, provisioning and linking controls, tests and contracts need revision; `AuthMeResponse` shape can stay the same, but the owner `id` definition moves from the Supabase subject UUID to an internal owner UUID with a contract version update. Migration and rollback keep both provider mappings until rollback closes. PB-19 to PB-25 are conditional Firebase migration risks that activate only if Firebase is selected and do not block the accepted Supabase architecture. No source, contract, dependency, Supabase or Firebase configuration change is made now.
- **Security implications** — Verify Firebase ID tokens independently in FastAPI (RS256 only, exact issuer `https://securetoken.google.com/<projectId>` and audience project ID, `exp`, `iat`, `auth_time`, non-empty `sub`, `kid` from Google's fixed public-key endpoint, bounded cache and token size). Never authorise from email, custom claims or client-supplied owner fields; provision `role: authenticated` only server-side if Third-Party Auth is used; keep entitlements and admin privileges server-side and audited; require idempotent, transactional provisioning from verified tokens and explicit re-authenticated linking only (Production feasibility §12.3.1); run a durable, retryable and auditable deletion workflow across Firebase, app data and Storage, not an atomic cross-provider transaction; protect any Admin SDK service-account credentials. Full design and sources are in [Production feasibility](PRODUCTION_FEASIBILITY.md) §12.
- **Testing requirements** — Future PoC acceptance criteria are listed in [Production feasibility](PRODUCTION_FEASIBILITY.md) §12.9 and include secure provisioning and linking tests, durable deletion partial-failure tests and Firebase-unavailable failure injection; none have been run.
- **Affected documentation** — [Production feasibility](PRODUCTION_FEASIBILITY.md) §12 and updated blocker register; [Development roadmap](DEVELOPMENT_ROADMAP.md) Phase 03G.7 PROPOSED; [Product requirements](PRODUCT_REQUIREMENTS.md) Authentication Provider note. Future contract, security, architecture and testing revisions are listed in §12.10 and require separate approval.
- **Remaining questions** — PENDING: all items in Production feasibility §9 relating to Firebase, including Spark daily limits versus Blaze monthly allowances, email delivery, secure provisioning and linking, identity migration, session/reset/revocation behavior, Third-Party Auth constraints and privacy terms. Blocked by owner approval and a time-boxed PoC with no billing account or production data. PB-02 on the Supabase Auth path is closed; no Firebase PoC starts unless the owner selects Firebase.

### ADR-021 — Project API contract 3.0.0 field removal and deferral

**Status** — ACCEPTED (owner approved Option A on 26 December 2026 after repository review confirmed no external or released client depends on Project contract 2.0.0).

**Context** — Data contracts §3.2 listed `clientName?` on `CreateProjectRequest` and `UpdateProjectRequest`, and `tags?` on `UpdateProjectRequest`. Phase 03B.2 has no storage for either field and rejects both with 400 `INVALID_REQUEST`; it never silently discards them. `clientName` is specified as encrypted at rest and depends on key management and the PB-13 privacy controls, so plaintext storage is not approved. `tags` has no storage or privacy classification and belongs to a future approved scope. Repository review confirmed no tags or releases and no `/projects` calls in `frontend/src`; local `origin/main` has no `backend/app/projects_api.py`, so no released client can depend on Project 2.0.0.

**Decision** — Remove `clientName` from `CreateProjectRequest` and `UpdateProjectRequest`, and remove `tags` from `UpdateProjectRequest`, effective Project API contract 3.0.0. Advance the Project contract and the specification/OpenAPI app version to 3.0.0; preserve `/health` 2.1.0, frontend connection snapshot 2.2.0, `GET /auth/me` 2.3.0 and RenderManifest 2.0.0. Keep the optional response field `Project.clientName?` and `ProjectMetadata.tags` reserved and explicitly documented; Phase 03B.2 omits `clientName` and always returns `metadata.tags: []`. Defer `clientName` until PB-13 encryption and key management requirements are satisfied; defer `tags` to a future approved development scope. Unsupported fields stay rejected with 400 `INVALID_REQUEST`, not silently discarded. Record the implemented limits: `name` 1–120 characters without control characters and not blank; `description` up to 2000 characters; 64 KiB JSON body; `page` 1–1,000,000; `pageSize` 1–100 (default 20); `search` up to 200 characters without NUL, C0 controls or DEL. Add JSON media-type enforcement (single `application/json`, optional `charset=utf-8`; 415 `UNSUPPORTED_MEDIA_TYPE` for nonempty bodies), owner-scoped SQL `COUNT`/`LIMIT`/`OFFSET`, canonical 404 envelopes for unmatched `/projects` paths and the canonical `draft`/`rendering`/`ready`/`failed` variant summary status enum.

**Consequences** — Project contract 2.0.0 request clients are incompatible with 3.0.0, but none exist. Re-adding `clientName` or `tags` as request fields needs a later approved contract change after their prerequisites are satisfied. Other endpoint contracts and the preserved PB-02 closure are unchanged. Data contracts §§3.1, 3.2, 9.4 and 10, server constants, schemas, tests, live-check script and docs use 3.0.0. Room upload, variant generation, rendering, `clientName` storage and `tags` storage remain unapproved. Linux lockfiles and CI close the reproducibility gap without changing dependency versions.

## ADR-006 threshold crosswalk for 01E.1

All model and time figures are proposed targets without measurements. Keep raw story results visible for owner review. Never use an aggregate to certify every individual case.

| Existing requirements | Reporting in Q |
| --- | --- |
| P US-WC-001 >90% wall IoU vs G5 union median ≥0.90 and instance median ≥0.85 | Report strict story pass fraction separately from both medians, including unmatched instances. |
| P US-FT-001 >85% floor IoU vs G5 median ≥0.90 and p10 ≥0.80 | Preserve strict per-image pass fraction alongside both distribution measures. |
| P wall detection <5 s vs §5.1 CPU <3 s and GPU <1 s p95 | Report story completion below 5 s separately. Measure detection p95 by backend on 12 MP inputs, cold and warm separately. Floor CPU <5 s and GPU <2 s p95 on the same proposed workload. |
| P US-WC-003 switching <1 s vs wall API <500 ms. Floor <1 s and fixture <2 s lack percentile. | Report user-visible switching independently. Use provisional p95 submission through completed result including queue, warp or shadows, excluding segmentation. Report cache hits separately. |
| P §5.1 expects 10 development and 100+ production users. T includes a separate 10-client trial. | Define degradation tolerance. Production load, 99.5% uptime and <0.1% valid-request errors need deployment-specific observation windows. Laptop tests cannot certify them. |
| P FR-WC-007 pixel equality vs P §5.2 and L §1 byte identity | Require both as specified in ADR-016. Retain Q G4 controlled limits for ΔE00 median ≤1.5 and max ≤3, corner RMS ≤3 px at 1080p, drift ≤1% and per-axis error ≤0.005. |

## Phase 02A amendment to ADR-001 and ADR-002

F01 adds only the process probe in [Data contracts §9.1](DATA_CONTRACTS.md). The public, dependency-free GET /health route permits monitoring without private credentials or a version header. Existing protected endpoints retain their checks. Dependency readiness, authenticated diagnostics and implementation are outside this amendment. A new independent operation warrants a MINOR specification release (2.1.0). Forcing the new header or changing persisted manifests would break existing 2.0.0 callers and replay, so those contracts remain unchanged. Verify isolation, version behavior and safe failures under the F01 testing specification.

### Open audit checkpoints — PENDING

The owner must review the following before dependent work. No resolution is implied by F01.

- Phase 03 before persistence and lifecycle APIs — F02 partial segmentation state, F04 variant branching, F07 catalogue bundle hashing and F08 project transitions. Require typed cases and negative tests.
- Before dependent geometry, job and correction APIs in Phases 03–06 — F03 geometry revision creation, F05 render cancellation and F06 correction schema. Require reviewed request/response pairs, lineage and cancellation evidence.
- Phases 03 and 07 — expand lifecycle, search filter and format-specific export acceptance cases before the respective workflow exits.

## Phase 02D amendment to ADR-001 and ADR-010

A dedicated same-origin Next.js connection snapshot avoids browser access to backend configuration and keeps FastAPI CORS closed. The 2.2.0 specification adds an independent boolean response, preserving FastAPI liveness 2.1.0 and protected operations 2.0.0. Unlike a generic proxy, the handler accepts no target or arbitrary path, does not forward credentials and reports only a validated process connectivity sample. Use bounded cancellation and no caching. Test malformed responses and actual stop, restart and reload behavior in both server modes.

## Outstanding decision checkpoints

PENDING items and ADR-013 remain subject to evidence. The project owner makes each approval decision on the named reviewer's evidence. Scope-specific blocks do not prevent unrelated foundation work.

| Decision or alternatives | Reviewer and required evidence | Phase and blocking effect |
| --- | --- | --- |
| Exact Python, Node, package and native versions | Platform lead, clean Windows lockfile builds and security review | 02 before adopting dependencies |
| CUDA/cuDNN or CPU path, backend, queue capacity and memory limits | Platform lead, driver compatibility, peak RAM/VRAM, OOM and cancellation runs | 04–05 before GPU use, 08 before capacity claims |
| Production segmentation and confidence policy | Vision lead, instance and floor scores, failure cases and latency | 04–05 evaluation, 08 selection. Blocks model-dependent acceptance |
| Model code, checkpoints and training rights | Licensing reviewer, source terms and commercial permissions per artifact | 03–05 before applicable use, 09 before release |
| Development and held-out dataset rights | QA lead, provenance, consent, split and evaluation permissions | 03 before acquisition, 08 before evaluation and release |
| Catalogue licensing, ingestion, 3D or depth sprite format | Catalogue lead, supplier rights, format survey, anchor and asset validation | 03 before ingestion, 06 before placement, 09 distribution |
| Colour space, renderer, rounding, preview and encoder pins | Rendering lead, ICC vectors, pinned replay, browser and camera tests | 04 before rendering acceptance, 07 editor exit |
| Decoder limits | Security lead, measured codec resource profiles and hostile files | Resolved by ADR-014 acceptance (Phase 03D); native Linux CI confirmation pending |
| Retention periods and key management | Security lead, deletion policy, restore tests and isolation review | 03 before private data, 08 before authenticated deployment. Identity provider resolved by ADR-019 for Phase 03B.1. |
| Performance targets and measurement windows | QA lead, raw latency, load, reliability and stability evidence | 08–09 before claims. Provisional misses follow Q |
| Hosting and production persistence | Platform lead, cost, PostgreSQL compatibility, recovery and privacy review | 09 before deployment, no local development block |

Remaining implementation evidence is governed by Q. No automatic phase transition.

## Phase 03A implementation note (database, storage and authorization)

**Status** — Proposed for owner approval with the Phase 03A report. The eighteen existing ADR records are unchanged.

- **Database** — SQLite through SQLAlchemy 2.1.10 and Alembic 1.20.1 with hashed lockfiles. Each environment has one file; the test database must differ from development, and a hard-link alias to the development file is rejected. Foreign keys, WAL, `synchronous=NORMAL` and a 5000 ms busy timeout are set on every connection. Transactions use an explicit `BEGIN`, so DDL rolls back on failure. Foundation tables cover only `Project` identity and ownership and `Room` core lineage from Data contracts §§3.1 and 4.1. Encrypted client names, masks, variants and jobs wait for later approved work. Write-once triggers protect ownership and lineage columns.
- **Storage** — `PrivateStorage` resolves only server-generated opaque identifiers under the configured root. Originals publish once through a hard link; derived areas replace atomically from verified staging. Every path component below the root is checked for links, junctions and reparse points. The default byte limit is 50,000,000, and a per-call limit can only lower it. The class performs no ownership check; callers must authorize the project first. No static route exposes storage. Windows ACLs and check-to-use races remain documented limitations.
- **Authorization** — `OwnerContext` comes from a trusted authenticator interface. `UnconfiguredAuthenticator` returns no owner, so private access fails closed with 401 until an approved provider exists. Services accept only the trusted context, reject owner fields in payloads, require an explicit transaction and filter by owner on every query. Missing and foreign private resources return the same 404 NOT_FOUND error. 403 stays reserved for prohibited actions on visible resources. Test identities carry the `test-identity` source and are never wired to routes.
- **Concurrency** — SQLite admits one writer at a time. WAL allows concurrent readers. Writers wait up to the busy timeout. Production persistence remains PENDING.
- **Contracts** — Contract versions remain independent under Data contracts §10: the specification is 2.2.0, `GET /health` stays 2.1.0, the frontend connection snapshot stays 2.2.0 and protected operations stay 2.0.0. Phase 03A adds no route and changes no contract.
- **Future AI direction** — The owner approved a hybrid multi-provider direction with Gemini, Groq, OpenRouter, optional Cloudflare Workers AI, local vision models and deterministic rendering. It is recorded as a proposed future architecture extension in the Phase 03A report for Phase 03F reconciliation. It is not implemented or contracted here.

## Phase 03B.1 implementation note (Supabase authentication foundation)

**Status** — Phase 03B.1 acceptance report: PASS (owner-confirmed live verification, 24 December 2026). ADR-019 records the approved provider decision. The eighteen earlier ADRs remain unchanged; ADR-018 and non-identity checkpoints remain PENDING.

- **Provider qualification** — Supabase Auth is an external hosted identity service. Verified from current official documentation: Free plan includes 50,000 monthly active users and two projects; free projects pause after seven days without database activity. Password sign-in token requests are limited to 150 per five minutes per IP with bursts up to 30; sign-up and password recovery are limited to 30 per five minutes per IP with a 60-second per-user cooldown. The built-in email provider is limited to 2 emails per hour per project on every plan and, for hosted projects, sends only to team addresses; arbitrary recipients require custom SMTP or a send-email hook. Data processing terms require account-owner review. No paid plan, billing, custom SMTP or external project was created.
- **Configuration** — Frontend variables are `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; they are read on the server at runtime and the publishable key is passed to browser components as props, not baked at build time. Only the `sb_publishable_...` format is accepted; legacy anon JWTs and secret keys are rejected. Backend variables are `INTERIORLENS_AUTH_PROVIDER` (`unconfigured` by default or `supabase`), `SUPABASE_URL`, `SUPABASE_JWT_ISSUER` (must equal `SUPABASE_URL` plus `/auth/v1`) and `SUPABASE_JWT_AUDIENCE` (default `authenticated`). Missing provider leaves `UnconfiguredAuthenticator` in place and denies every request. Malformed Supabase configuration raises at app construction, so the process fails closed without network access.
- **Backend verification** — `backend/app/auth/` implements typed configuration, a bounded JWKS cache and a Supabase verifier integrated with the existing `Authenticator` protocol. Asymmetric keys only (`ES256`/`RS256`), SSRF-safe fixed JWKS origin (HTTPS externally, loopback HTTP only for local CLI), redirects rejected, proxies disabled, 3 s timeout, 64 KiB and 32-key bounds, 10 min cache lifetime, one refresh per 30 s for unknown key ids, 8192-character token limit and 30 s leeway. `OwnerContext.user_id` is the canonical lowercase subject UUID. `GET /auth/me` returns only `{user:{id,email}}` and never tokens or provider metadata.
- **Frontend sessions** — `@supabase/ssr` 0.12.7 and `@supabase/supabase-js` 2.121.0 use PKCE and the cookie-backed session. `frontend/src/proxy.ts` (Next.js 16 convention) refreshes only requests that carry an auth cookie and redirects protected `/workspace` access to sign-in with an allowlisted reason. Callback processing exchanges the one-time code, allowlists `/workspace` and `/reset-password` and rejects external next values. Callback and sign-out responses use relative `Location` headers so the browser stays on the requested host and keeps host-only cookies even when Next.js normalizes a loopback request URL to `localhost`. Only the official PKCE `redirectType === "recovery"` exchange opens the reset screen; the callback records that context in a short-lived `HttpOnly`, `SameSite=Lax`, root-scoped `il-recovery` cookie bound to the verified access token `session_id`, and the reset page requires a verified session whose `session_id` claim matches. A normal signed-in session has no matching marker and cannot open the reset form. Sign-out is a same-origin POST that calls `signOut({ scope: "local" })`, clears auth and recovery cookies even if the provider is unreachable and refuses cross-origin requests. Auth pages use the existing palette, responsive layout, labelled controls, visible focus and loading/error states; Google OAuth is displayed as disabled and unconfigured.
- **Preserved data layer** — SQLite, SQLAlchemy, Alembic revision `0001_foundation`, private storage and authorization primitives are unchanged. No password, refresh token, provider table or customer record is stored in the application database. No project, room, storage, upload, catalogue, rendering or AI route is exposed. `GET /health` remains process-liveness-only at 2.1.0.
- **Verification boundary** — Backend, frontend, production build and browser tests pass with synthetic keys and mocked provider responses. The owner manually verified registration, email confirmation, sign-in, sign-out, session persistence, protected workspace access and password recovery against a real Supabase project (owner-observed). Independently executed live checks on 24 December 2026 confirmed the public ES256 JWKS, rejection of missing, malformed, unsigned, HS256, forged-signature and unknown-key tokens at `GET /auth/me`, and relative auth redirects. Interactive isolated-browser checks on 24 December 2026 passed explicit SDK refresh, automatic refresh near expiry through navigation at `exp − 60 s` without a manual `refreshSession()` call, two-account isolation in separate cookie stores, and single-account sign-out isolation while the second account stayed authenticated. FastAPI accepted refreshed tokens with unchanged subject, session and email. On 24 December 2026 the owner confirmed that the successful post-reset sign-in used the new password and that the rejected sign-in attempt used the old password; both are recorded as owner-confirmed live verification evidence. Phase 03B.1 acceptance status is PASS. Idle background browser auto-refresh without navigation, token revocation before expiry and production deployment remain open.

## Phase 03B.1 email-link remediation note (26 December 2026)

**Status** — Implemented, synthetically verified and live-accepted by the owner; PB-02 is CLOSED by owner approval on 26 December 2026. ADR-019 remains ACCEPTED. This note amends only the email confirmation and recovery link handling; all other Phase 03B.1 and Phase 03B.2 work is preserved.

- **Problem** — The default Supabase `{{ .ConfirmationURL }}` flow redirects to the PKCE callback with a one-time code. It depends on a PKCE code-verifier cookie in the same browser and host. A controlled check with the configured provider and no verifier cookie returned `pkce_code_verifier_not_found` in about 0 ms, and previous live logs showed the callback failing in milliseconds before any token exchange, then later clicks returning `otp_expired`.
- **Decision** — Use the official Supabase token-hash flow for signup confirmation and password recovery. The two email templates will link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email` and `...&type=recovery`. `GET /auth/confirm` renders a self-contained confirmation page without consuming the token and strips the query string from the browser URL. An explicit same-origin `POST /auth/confirm` verifies the token hash server-side with `verifyOtp`. Only `email` and `recovery` types are allowed. The existing PKCE `/auth/callback` route is preserved for other supported flows. The live Supabase templates are not changed until the owner approves.
- **Security implications** — POST requires a matching Origin/Host, a bounded urlencoded body, only allowlisted types, and a double-submit `HttpOnly` CSRF cookie whose value is bound to the verification type and compared in constant time. A signup GET cookie cannot authorize a recovery POST. `next` and other destination fields are ignored: confirmation always goes to `/workspace`, recovery always goes to `/reset-password`. The confirmation page has no external resources, sends `Referrer-Policy: origin` (header and meta tag) so the `Referer` carries only scheme/host/port and native form POSTs keep the real `Origin` header, uses a per-request nonce CSP without `unsafe-inline` or `unsafe-eval` and no-store headers, and never logs or reflects tokens, hashes, cookies or provider messages. Rejected browser form submissions render a safe HTML error page with the same nonce CSP; other clients get the JSON error envelope. The recovery marker remains `HttpOnly`, `SameSite=Lax`, `Secure` on HTTPS, bound to the verified access token `session_id`, expires after one hour, and is cleared on sign-out and after a successful password reset; the reset page still verifies the matching session. The initial GET query string is necessarily visible to infrastructure access logs unless query logging is disabled or redacted; this deployment limitation is documented in [Authentication email templates](AUTH_EMAIL_TEMPLATES.md).
- **PB-02 browser 403 correction (26 December 2026)** — The first live signup confirmation reached `/auth/confirm` but the confirmation button returned `403 FORBIDDEN`. A local Chromium reproduction with a native form click and a synthetic token showed that `Referrer-Policy: no-referrer` made the browser send `Origin: null` on the POST, which the strict same-origin check rejected with `403` JSON. The confirmation document now uses `Referrer-Policy: origin` in its header and meta tag: the browser sends the real `Origin` header, and `Referer` contains only scheme/host/port, never the token-bearing path or query. Strict Origin/CSRF validation and the nonce CSP are unchanged. Browser form rejections return a safe HTML error page; non-browser clients still receive JSON. This was reproduced and fixed with synthetic data. The owner later reported that all 12 manual live authentication checks passed after the correction and approved closing PB-02 on 26 December 2026.
- **Templates and rollback** — Exact HTML and dashboard instructions are in [Authentication email templates](AUTH_EMAIL_TEMPLATES.md). Rollback restores the saved `{{ .ConfirmationURL }}` templates; the preserved PKCE callback works again. SMTP, sender, DNS and email confirmation stay unchanged.
- **Verification** — New unit and browser tests cover confirmation and recovery success, missing/malformed/unsupported tokens and types, expired and reused tokens, scanner-style GET requests, cross-browser confirmation, CSRF/origin checks including type-swap rejection, nonce CSP under the browser, redirect isolation, recovery marker enforcement and clearing, concurrent requests, headers and token leakage. The owner reports that all 12 manual live authentication checks passed after the latest remediation; the assistant did not run or observe these live checks. PB-02 is CLOSED.

## Phase 03B.2 implementation note (project lifecycle API)

**Status** — Implemented for owner review on 25 December 2026; contract alignment, API hardening, Linux lockfiles and CI updates prepared for owner review on 26 December 2026. The owner-confirmed live Project API 3.0.0 verification passed on 28 December 2026 (9 passed, 0 failed, 9 checks). ADR-021 records the approved Project API 3.0.0 amendment. ADR-019 remains ACCEPTED; ADR-020 remains PROPOSED; all other ADRs and checkpoints are unchanged except where ADR-021 supersedes Project 2.0.0 references.

- **Scope** — `POST /projects`, `GET /projects`, `GET /projects/{projectId}`, `PATCH /projects/{projectId}` and `DELETE /projects/{projectId}` at contract 3.0.0. `GetProjectResponse` includes owner-scoped room summaries (`id`, `name`, `status`) and an empty `variants` list. No room upload, mask, variant, catalogue, rendering or AI route is added. Room upload stays disabled because the ADR-014 decoder resource limits remain PENDING.
- **Authorization** — The existing Supabase verifier supplies `OwnerContext` from the canonical subject UUID. Every query is owner-scoped inside a transaction through the existing authorization primitives. Missing, foreign and soft-deleted projects share the same 404 `NOT_FOUND` response; client owner fields are rejected; list and mutation attempts by a second owner leave state unchanged. Room summaries are loaded only after the parent project is authorized.
- **Data and validation** — No schema migration is added. Create and update accept `name` and `description`; update also accepts `status` as `active` or `archived`. `DELETE` sets `status` to `deleted`, which revokes access immediately and hides the project and its rooms from all APIs while preserving rows for a later approved deletion and retention design (PB-13 remains OPEN). `clientName` (deferred until PB-13 encryption/key management), `tags` (deferred to a future approved scope), `thumbnailRef` and variant data are not implemented. Contract 3.0.0 removes `clientName` and `tags` from the request schemas; writes that include either are rejected with 400 `INVALID_REQUEST`, not silently discarded. Response `Project.clientName` and `thumbnailRef` stay reserved and omitted, `metadata.tags` is always `[]`, and `ProjectVariantSummary.status` uses the canonical `draft`/`rendering`/`ready`/`failed` enum. Request limits: `name` 1–120 characters without control characters and not blank; `description` up to 2000 characters; 64 KiB JSON body; `page` 1–1,000,000; `pageSize` 1–100 (default 20); `search` up to 200 characters rejecting NUL, C0 controls and DEL. JSON bodies must be one object without duplicate keys or non-finite numbers. Nonempty POST/PATCH bodies require a single `Content-Type: application/json` (optional `charset=utf-8`) or return 415 `UNSUPPORTED_MEDIA_TYPE`; empty bodies return 400 `INVALID_REQUEST`. List uses owner-scoped SQL `COUNT`, `LIMIT` and `OFFSET` with escaped name search, status filter and allowlisted deterministic sort (project id tie-break). Unknown fields and unknown, duplicate or invalid query parameters are rejected. See [Data contracts](DATA_CONTRACTS.md) §3.2 and ADR-021.
- **Errors and methods** — Protected project operations require authentication first, then exact `Contract-Version: 3.0.0`. Failures use the §9 envelope with safe messages and opaque correlation IDs. Nonempty JSON bodies with missing, duplicate or unsupported media types return 415 `UNSUPPORTED_MEDIA_TYPE`. Any unmatched path under `/projects` returns 404 `NOT_FOUND` with the canonical envelope and 3.0.0 headers; unrelated paths keep existing behavior. Unsupported methods return 405 `METHOD_NOT_ALLOWED` with `Allow`, and handled internal failures return a generic 500. Responses set `no-store`, `Pragma: no-cache`, `Vary: Authorization` and no CORS headers. Tokens and emails are never returned or logged.
- **Preserved behaviour** — Supabase authentication, email confirmation, `GET /auth/me`, `GET /health` (2.1.0), the frontend connection snapshot (2.2.0), SQLite revision `0001_foundation`, private storage and the existing authorization primitives are unchanged except that deleted projects are now excluded from scoped lookups. PB-02 was closed later by owner approval on 26 December 2026 after custom SMTP configuration and the owner-reported live checks; no domain, paid service, Firebase migration or frontend change was made.
- **Verification** — Windows backend pytest: 283 passed, 1 skipped (Windows symlink privilege); Ubuntu 24.04 WSL CPython 3.11.18 with hash-verified Linux locks: hash-verified install passed, `pip check` passed, 282 passed and 2 skipped (Windows junction tests; Linux symlink test passed), Alembic upgrade/downgrade/re-upgrade passed on a disposable database. Windows frontend: ESLint, `tsc --noEmit`, Vitest 9 files / 149 tests, production build, Playwright 22 tests and `npm audit --audit-level=low` (0 vulnerabilities) passed. Local OSV-Scanner 2.8.1 scan of 33 Python pins plus `frontend/package-lock.json` (321 packages) found no issues. After the 28 December 2026 live-check script fix, the owner reran the live two-account Supabase Project API check and reported 9 passed, 0 failed and 9 checks; live Project API 3.0.0 verification is passed. All five pull request CI checks passed on 28 December 2026: Windows and Linux backend gates, Windows and Linux frontend gates including Playwright, and the OSV dependency scan. See [Testing strategy](TESTING_STRATEGY.md) for the Phase 03B.2 record.

## Phase 03C implementation note (project studio frontend BFF)

**Status** — Implemented on `feature/phase-03c-project-dashboard` for owner review on 28 December 2026. Not merged or deployed. No new ADR number is assigned; this note records the frontend boundary and uses the existing ADR-019 authentication decision, ADR-021 Project contract 3.0.0 and the PENDING ADR-014 decoder budgets unchanged.

- **Decision** — Browser code never calls FastAPI directly. Next.js route handlers at `/api/projects` and `/api/projects/[projectId]` verify the Supabase session server-side and forward only the verified access token to the fixed literal origin `http://127.0.0.1:8000` with `Contract-Version: 3.0.0` and `credentials: omit`, `redirect: error`. The origin is not configurable from the browser. This follows the existing `/api/connection` proxy pattern and keeps tokens and upstream errors out of browser code.
- **Request and response controls** — Mutations require an Origin/Host match before parsing and reject cross-origin or missing-Origin requests with `403 FORBIDDEN`. List query parameters and JSON fields are allowlisted and validated for types, lengths, control characters, canonical project UUIDs and JSON media type; bodies are bounded to 64 KiB. GET and DELETE reject real request bodies while treating Next.js empty streams as bodyless. Upstream responses are validated against Project 3.0.0 runtime guards; errors map to the canonical safe envelope and all responses set `Cache-Control: private, no-store`, `Pragma: no-cache`, `Expires: 0`, `Vary: Cookie` and no CORS headers. Session verification failures return `401 UNAUTHENTICATED`; unconfigured auth returns `503 SERVICE_UNAVAILABLE`.
- **UI scope and honesty** — The `/workspace` project studio supports create, list, search, status filter, sort, pagination, detail, edit, archive and soft delete with loading, empty, filtered-empty, error, session-expired, success and delete-confirmation states. Room summaries from `GetProjectResponse` are displayed. Room photograph upload is not implemented and no upload control is shown because ADR-014 decoder budgets remain PENDING. Project cards use palette strips because `thumbnailRef` is reserved. The landing page and auth screens share the documented visual system in `DESIGN.md` and locally stored original interior imagery; no external fonts, stock assets or new dependencies were added.
- **Preserved boundaries** — No backend route, schema, migration, contract or dependency changed. Tenant isolation and server-side auth stay unchanged. PB-02 remains CLOSED; PB-13 (retention, encryption and durable deletion) remains OPEN; room upload, room creation in the UI, catalogue, rendering and deployment remain unapproved.
- **Verification** — Backend pytest `314 passed, 1 skipped`. Frontend ESLint, `tsc --noEmit`, Vitest `12 files, 172 tests`, production build and Playwright `22 passed`. A synthetic Edge browser workflow against a disposable FastAPI process, synthetic JWKS provider and disposable SQLite database passed 25 checks (create, reload persistence, edit, search, delete, session redirect, 1440px and 390px layouts, no overflow, no token in DOM, no console errors) and produced the screenshots in `docs/screenshots/phase-03c/`. The owner confirmed all 12 live dashboard checks passed on 28 December 2026. See [Testing strategy](TESTING_STRATEGY.md) and [Phase 03C live dashboard check](PHASE_03C_LIVE_DASHBOARD_CHECK.md) for the record.

## Phase 03C.1 implementation note (landing motion)

**Status** — Implemented and verified on `feature/phase-03c-project-dashboard` on 28 December 2026. Not merged or deployed. No new ADR number is assigned; this note records the landing motion dependency and accessibility boundary. No backend, contract, schema or BFF change is made.

- **Decision** — Use Motion for React (`motion` 15.0.3, MIT, free and local) for landing-page animation, imported from `motion/react` in a client component while `page.tsx` remains a server entry. Motion covers the hero photograph reveal, staggered hero copy and calls to action, a subtle scroll-linked parallax on the clipped hero photograph, one-time scroll-triggered workflow and visual-direction reveals, spring hover lift on cards and figures, and restrained button, header-link, brand and text-link refinements. No paid Motion+ feature, external service, remote asset, scroll hijacking, pinned section or continuous loop is used. See `DESIGN.md` §8.
- **Accessibility** — `MotionConfig reducedMotion="user"` disables transform and layout animation for users who request reduced motion. Parallax is set to zero in code, and a `prefers-reduced-motion: reduce` CSS rule forces full opacity and no transform on animated landing elements and collapses transition and shimmer durations. Keyboard order, skip link, focus targets and colour contrast are unchanged. Motion only animates opacity and transforms, so it does not change layout.
- **Layout stability** — A header defect found during motion testing caused a 0.177 layout shift on mobile and later 0.2566 at tablet width in Linux CI when the connection label changed length and wider platform fonts rewrapped the header. Below the 1024 px laptop breakpoint, the header now assigns fixed grid rows to the stage, sign-in link and connection label, so state text changes cannot rewrap the header or move main content. The motion layout-shift check passes below 0.01 at mobile, tablet and desktop widths. See [Testing strategy](TESTING_STRATEGY.md) for the CI fix record.
- **Verification** — Backend pytest `314 passed, 1 skipped`; `pip check` passed. Frontend ESLint, `tsc --noEmit`, Vitest `12 files, 172 tests`, production build, Playwright `27 passed` and `npm audit --audit-level=low` (0 vulnerabilities) passed. Screenshots and a short motion clip are recorded in `docs/screenshots/phase-03c.1/`; the test and capture details are in [Testing strategy](TESTING_STRATEGY.md). All 17 committed screenshots and the motion clip were reviewed for personal data on 28 December 2026; no real account information was found. The owner confirmed all 12 live dashboard checks passed on 28 December 2026 in [Phase 03C live dashboard check](PHASE_03C_LIVE_DASHBOARD_CHECK.md); the assistant did not repeat that live check.
- **Preserved boundaries** — Room upload remained disabled during Phase 03C.1 while ADR-014 decoder resource budgets were PENDING. PB-02 remains CLOSED; PB-13 remains OPEN. The BFF target stays the local-only literal `http://127.0.0.1:8000`; production configuration is not approved.

## Phase 03D implementation note (room photograph upload and preview)

**Status** — Implemented on `feature/phase-03d-room-photographs` for owner review on 29 December 2026. Not committed, pushed, merged or deployed. ADR-014 is ACCEPTED under the owner-approved revised limits; upload and authenticated working-JPEG preview are enabled for local development and controlled testing only while PB-13 remains OPEN. No new ADR number is assigned; this note records the implementation of ADR-014 and Room contract 2.2.0.

- **Backend and decoder** — `POST /projects/{projectId}/rooms` uses the approved limits: JPEG, PNG and WebP only; HEIC and animated images explicitly unsupported; 50,000,000-byte compressed file cap independent from 1,048,576-byte multipart overhead; sides 2–8,000 px; at most 24,000,000 pixels; estimated RGBA bytes `width × height × 4` at most 96,000,000; 1,024 MiB OS-enforced worker ceiling; 15 s timeout; one active decoder with immediate 503 `SERVICE_UNAVAILABLE` and `Retry-After: 1`; 1,536 MiB required available-memory headroom; 1,600 px preview long edge. A bounded streaming multipart parser stages file bytes privately without buffering unrestricted bodies. The worker applies the memory guard before importing Pillow, validates signature, declared media type and decoder format, rejects bombs and multi-frame inputs, applies EXIF orientation once, normalizes colour and writes a metadata-free JPEG preview. The original stays immutable with exact bytes. Pillow 13.0.0 has OSV advisory GHSA-rr9w-vmjp-9cg9 / CVE-2026-137940 (moderate, ImageMath on crafted TIFF, no fixed release as of 29 December 2026); the mitigation is no `ImageMath` usage and rejecting TIFF before decode, with a time-limited `osv-scanner.toml` exception expiring 31 March 2027. Win32 Job Objects enforce memory on Windows and `RLIMIT_AS` on Linux; missing or unsupported guards fail closed.
- **Data and cleanup** — Alembic revision `0002_room_photographs` adds nullable `original_mime_type`, `original_size_bytes` and `oriented_file_id` room columns. Parent-owned staging under `storage/projects/{projectId}/tmp/{32hex}` is removed after success, rejection, timeout, crash, storage/database failure and startup/restart sweep; published files are compensated if the room transaction fails. Room responses use the accepted contract version (`2.2.0` for current uploads; `2.1.0` is still accepted from existing upload clients and echoed) and `{ room }` with the canonical Room shape and safe errors. Project API 3.0.0 routes remain unchanged.
- **Preview operation (Room 2.2.0)** — `GET /projects/{projectId}/rooms/{roomId}/preview` authenticates the owner, requires exact `Contract-Version: 2.2.0`, rejects queries and bodies, and authorizes the parent project and room before reading storage. Foreign, missing, deleted and non-ready rooms return identical safe 404 `NOT_FOUND` responses; unauthenticated requests remain 401 `UNAUTHENTICATED`. Only the sanitized working JPEG named by the room's oriented lineage is served, never the original. Before delivery the backend opens the object without following links (`O_NOFOLLOW` on POSIX), compares `lstat`/`fstat` identity, reads from the opened descriptor only, enforces the 10,000,000-byte limit, verifies SHA-256 and metadata-free JPEG markers, and rechecks authorization/lineage after disk I/O. The worker rejects newly generated previews above 10,000,000 bytes before publication. Success headers are `Content-Type: image/jpeg`, exact `Content-Length`, `Cache-Control: private, no-store`, `Pragma: no-cache`, `Expires: 0`, `Vary: Authorization` and `X-Content-Type-Options: nosniff`.
- **Frontend** — The `/workspace` project detail keeps the documented premium design system and adds an "Add a room photograph" form with room-name/file validation, busy/disabled state, success notice, plain-language error and session-expired sign-in link. Room cards show the real uploaded working photograph through the authenticated preview route, and a larger selected-room detail preview shows the same image on demand with loading, unavailable and missing-image states. BFF route `POST /api/projects/[projectId]/rooms` verifies the Supabase session and Origin/Host, validates the multipart boundary and declared Content-Length, caps declared requests at 51,048,576 bytes and streams the body to the fixed local origin with `Contract-Version: 2.2.0`, `credentials: omit` and `redirect: error`; it never buffers uploads or exposes tokens, upstream errors or addresses. BFF route `GET /api/projects/[projectId]/rooms/[roomId]/preview` verifies the cookie session, rejects query/body input, forwards only the verified bearer token to the fixed local origin with `Contract-Version: 2.2.0`, validates upstream headers, exact length and JPEG integrity, and returns private `no-store` bytes with `Vary: Cookie`, `Pragma: no-cache`, `Expires: 0` and `nosniff` with no CORS headers. Next.js data and image caching are disabled with explicit dynamic/no-store route settings, and the UI uses a native `<img>` rather than a public image optimizer. Next App Router strips `Content-Length` from route-handler responses and uses chunked framing; the backend sends the exact length and the BFF validates it. Dashboard state resets when the verified user id changes, so sign-out or a same-browser account switch cannot leave the previous account's room previews in application state. No fake room photograph is shown.
- **Verification** — Windows backend pytest `340 passed, 1 skipped` (Windows symlink privilege); `pip check` passed; `git diff --check` clean. Frontend ESLint (`--max-warnings=0`), `tsc --noEmit`, Vitest `13 files, 181 tests`, production build, Playwright `27 passed` and `npm audit --audit-level=low` (0 vulnerabilities) passed. Final enforced-limit Windows measurements and boundary/rejection evidence are in [Phase 03D ADR-014 decoder evidence](PHASE_03D_ADR014_DECODER_EVIDENCE.md). Linux `RLIMIT_AS` and measured worker runs passed locally in WSL Ubuntu 24.04 (`339 passed, 2 skipped`; WebP 24 MP 1.67 s / 607.0 MiB max RSS, 24 MP RGBA PNG 1.44 s / 423.5 MiB, 8,000×3,000 high-detail JPEG 1.28 s / 428.0 MiB). Native Linux CI must still confirm the committed gates. Local OSV-Scanner 2.8.1 scan of 34 Python pins and 325 npm packages found one unsuppressed medium advisory (GHSA-rr9w-vmjp-9cg9 on Pillow 13.0.0, no fixed version) and suppressed exactly that advisory via `--config osv-scanner.toml`; no other issues were found. CI runs the same scan with `--config osv-scanner.toml`.
- **Verification update (Room 2.2.0)** — Backend tests cover preview authentication, version/method/query/body rejection, success headers and integrity, cross-owner/foreign/deleted/non-ready identical 404s, missing/tampered/oversized files, symlink and traversal rejection, descriptor replacement races, preview size rejection and legacy upload compatibility. Frontend tests cover the preview BFF cache configuration, upstream validation, safe errors, preview loading/error/pending states and account-switch clearing. A committed Playwright spec starts a disposable local fake Supabase provider, FastAPI backend and isolated Next.js dev server, then verifies real upload progress, rejection, preview display and cache headers, desktop/tablet/mobile layouts, cross-account preview denial, sign-out and same-browser account switching, and writes the three screenshots in `docs/screenshots/phase-03d/`. Final local gates on 29 December 2026: Windows backend `347 passed, 2 skipped`; WSL Ubuntu 24.04 backend `347 passed, 2 skipped`; frontend Vitest `13 files, 188 tests`; Playwright `28 passed`; OSV scan suppresses only the documented Pillow advisory. Full results are recorded in [Testing strategy](TESTING_STRATEGY.md).
- **Preserved boundaries** — No push, merge, deploy, paid service or production configuration. PB-02 remains CLOSED; PB-13 retention, encryption and durable deletion remain OPEN. The owner-operated live UI check in [Phase 03D live room upload check](PHASE_03D_LIVE_ROOM_UPLOAD_CHECK.md) is PASS with owner-confirmed R1–R3 results recorded on 31 December 2026. ADR-014 remains ACCEPTED and the Pillow exception remains limited to `GHSA-rr9w-vmjp-9cg9` with `effectiveUntil = 2027-03-31`.
