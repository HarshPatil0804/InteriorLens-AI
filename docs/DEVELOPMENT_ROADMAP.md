# InteriorLens AI development roadmap

Phase 01E.1 planning baseline. Phase 01D approved. Every subsequent phase requires separate owner authorization.

## Capacity and scope

One primary developer with coding agents, three focused hours per working day. The baseline covers remaining architecture work through an owner-tested local MVP candidate. It excludes prior work, waiting for approvals or licences, unattended compute time, model training, large catalogue production and public deployment. The planning range is 60–90 working days (180–270 hours), with no guaranteed upper bound. Do not compress mandatory tests to meet the lower estimate.

**Phase 03B.1 scope note** — The owner-approved Supabase Auth foundation was delivered as an incremental part of Phase 03 (Core platform) before project and room routes. It is an authentication foundation only; it adds no project, room, catalogue, rendering or AI functionality. The baseline estimate above is not changed here. Phase 03B.2 and the remaining catalogue and platform work still require separate approval and should be re-estimated against actual effort before the next commitment.

**Phase 03B.2 scope note** — The owner-authorized Phase 03B.2 increment covers the authenticated project lifecycle API (create, list, get, update and soft delete) and owner-scoped room summaries inside project responses, using the existing Data contracts §3.2 and §4.1 and the Phase 03A primitives. It is a subset of D10–11; room upload (D12–13), catalogue (D14–15), selection UI (D16) and the rest of Phase 03 remain unapproved and still require separate approval and re-estimation. The 225-hour baseline and its table are unchanged.

**Phase 03C scope note** — Owner-authorized on 28 December 2026 after Phase 03B.2 merged. The earliest useful vertical slice is the authenticated project studio frontend on the existing Project API 3.0.0: server-verified Next.js BFF routes that forward only the verified access token to the fixed FastAPI origin, create/list/search/filter/sort/detail/edit/archive/soft delete, room summary display from `GetProjectResponse`, meaningful empty/loading/error/success states, the `DESIGN.md` visual system and original interior imagery. No backend contract, route or database change is made. Room photograph upload and decoding (D12–13) stay blocked because the ADR-014 decoder resource budgets are PENDING; room creation, catalogue (D14–15), selection UI (D16) and rendering remain unapproved. PB-02 stays CLOSED and PB-13 stays OPEN. The 225-hour baseline and its table are unchanged.

**Phase 03C.1 scope note** — Owner-authorized on 28 December 2026 on the same Phase 03C branch. This increment adds Motion for React landing-page motion (hero reveal, staggered copy, subtle photographic parallax, scroll-triggered section reveals, hover and navigation refinements, reduced-motion support), motion verification and updated landing screenshots/video, plus a prepared owner-operated live dashboard checklist. It changes no backend route, contract, database schema or BFF boundary; room upload remains blocked by the PENDING ADR-014 decoder budgets. PB-02 stays CLOSED; PB-13 stays OPEN. The 225-hour baseline and its table are unchanged.

**Phase 03D preparation note (planning only)** — Prepared on 28 December 2026 after Phase 03C/03C.1 CI passed. The plan in [Phase 03D preparation](PHASE_03D_ROOM_UPLOAD_PREPARATION.md) covers ADR-014 decoder budget measurement and secure room photograph upload. No implementation, estimate change, dependency, contract change or upload enablement is approved. ADR-014 stays PENDING and room upload stays disabled until separate owner approval.

Use Windows 11, 16 GB RAM, RTX 3050 Laptop GPU with 4 GB VRAM, Python 3.11, FastAPI, SQLite, Next.js and TypeScript. Prefer free local tools and licensed assets. No mandatory paid AI APIs. Assume a small representative catalogue, existing usable checkpoints and rights-cleared annotated images. If one developer must source and double-annotate the entire evaluation set or train a model, estimate that work separately and move the release forecast.

- **P0 — MVP**. Preserve every P0 in [Product requirements](PRODUCT_REQUIREMENTS.md). Include isolated project lifecycle, immutable photographs, validated versioned products, deterministic replay, both selection orders, automatic numbered wall instances with independent colours, automatic floor masks and plane estimation, scaled perspective tiling, manual correction, click-to-plane product placement at catalogue scale, responsive editing, comparison, undo/redo/reset and PNG, JPEG and PDF export. No generative substitution or manual-only detection.
- **P1 — professional improvements**. Additional finishes and opacity, multi-material floors, advanced patterns and grout, variant management, mounting refinements, adjustable hanging height, optional depth-based occlusion and advanced lighting follow core correctness. Preserve mandatory asset checks even if an import administration UI waits.
- **P2 — expansion**. Advanced photometric simulation, metric scene reconstruction, complex multi-category history, new categories, manufacturer integrations, multi-room collaboration and large cloud deployments require separate estimates and approval. Shared use still requires verified authentication and authorization.
- **Lighting minimum**. Basic controlled shadows and emitter on/off effects are P0 where applicable. Require explicit permission bitmaps and anchored, calibrated placement. A plain cutout alone cannot satisfy FR-LH-001–003.

## Schedule and critical path

Days are inclusive working sessions. Each phase depends on the preceding approved exit. Tests, review, evidence and reporting are included. The gate numbers refer to [Quality gates](QUALITY_GATES.md) and their procedures to [Testing strategy](TESTING_STRATEGY.md). Quality Gates owns the acceptance thresholds.

| Phase | Days | Sessions | Hours | Reserved sessions inside estimate |
| --- | --- | ---: | ---: | --- |
| 01 Architecture finalization | 1–4 | 4 | 12 | 0 |
| 02 Application foundation | 5–9 | 5 | 15 | 0 |
| 03 Core platform and catalogue | 10–17 | 8 | 24 | 0 |
| 04 Wall visualization | 18–30 | 13 | 39 | 2 segmentation |
| 05 Flooring visualization | 31–41 | 11 | 33 | 2 perspective |
| 06 Lights and hanging products | 42–49 | 8 | 24 | 0 |
| 07 Professional responsive editor | 50–59 | 10 | 30 | 0 |
| 08 Integration and optimization | 60–69 | 10 | 30 | 2 integration |
| 09 Release preparation | 70–75 | 6 | 18 | 2 debugging |
| **Total** | **1–75** | **75** | **225** | **8 days / 24 hours** |

Core work totals 67 days / 201 hours. Track estimates against actuals after each phase. Use spare reserves for regression coverage. If a blocker exceeds its reserve, postpone uncommitted improvements first, report revised hours and request owner direction. No automatic scope cuts. Rights checks start before asset use, isolated ownership precedes rendering, responsive controls start with their categories, and integration tests run throughout. Phase 08 consolidates them.

## Architecture checkpoint before Phase 02

Use the [decision matrix](ARCHITECTURE_DECISIONS.md) and v2 contracts. Complete the remaining architecture audit under separate approval. Require owner sign-off and an approved documentation inventory before initialization. No Phase 01 commit.

## Delivery sequence and checkpoints

Each exit below requires a review report and explicit owner acceptance. Risks refer to the register below.

### 01 — Architecture finalization

- D1 roadmap and requirements trace. D2–3 decisions and reconciliation. D4 final audit, link and contract checks and approved documentation inventory.
- Entry requires approved 01C.1. Deliver a coherent reviewed specification. Check schedule arithmetic, route/schema consistency, privacy boundaries and no unresolved blocking contradictions. Risks R1, R2, R10.
- Exit requires owner approval of the aligned documents. [AGENTS.md](../AGENTS.md) reserves the initial commit for Phase 02 after structure creation. Hold the approved documentation for that commit after staged review. No commit during Phase 01.

### 02 — Application foundation

- D5 verify toolchain, Node compatibility, ports, repository state and normalize the unborn branch to main only when authorized. D6 create Python 3.11 virtual environment, FastAPI health endpoints and locked backend. D7 initialize Next.js, TypeScript and Tailwind with lockfile. D8 connect local frontend and API with restricted origins. D9 set up Pytest, Vitest and Playwright smoke coverage.
- Entry requires final architecture audit, approved Phase 01 exit and separate Phase 02 approval. Test clean locked rebuild, imports, health and browser-to-API response.
- Exit requires G9 development evidence and passing smoke tests. After explicit owner approval verify main, staged names and full diff against approved documentation and structure. Exclude unrelated changes. Only then make the first local conventional commit.

### 03 — Core platform and catalogue

- D10–11 build SQLite project create/list/rename/delete, trusted ownership and scoped storage. D12–13 validate JPEG, PNG and HEIC up to 50 MB, bound decoding, normalize EXIF on derivatives and verify write-once originals. D14–15 load licensed brand/category/product records, hashes and immutable versions. Search by brand, category, colour and price.
- D16 implement catalogue-first and photo-first state, typed requests and canonical render manifests. D17 exercise two owners, swapped IDs, hostile uploads, asset substitutions, deletion and cache isolation. Confirm evaluation dataset access before model work.
- Entry requires locked foundation and approved contracts. Deliver project, room and catalogue services with minimal selection UI. Exit on applicable G1–G3, G7 and G9, exact product resolution and unchanged original hashes. Synthetic local principals only until identity enforcement passes. Risks R1, R2, R6, R9.

### 04 — Wall visualization

- D18–20 build synthetic adjacent walls, occluders and lighting ramps. Validate masks, colour profiles and deterministic shadow-preserving recolouring. D21–23 only after synthetic replay passes, evaluate eligible segmentation candidates. D24–26 separate, number and persist individual walls, assign distinct catalogue colours and support manual split, merge and boundary refinement.
- D27–28 reserve segmentation troubleshooting. D29–30 review real-room boundaries, lighting, repeated edits and automatic versus corrected scores.
- Entry requires versioned colours and frozen mask contracts. Deliver automatic wall workflow and benchmark dossier. Exit on applicable G1–G9 with G5/G8 reviewed as provisional, exact furniture exclusion, stable numbering on replay and independent assignments. Risks R1–R4, R7, R8.

### 05 — Flooring visualization

- D31–33 validate synthetic floor masks and known grids, homography, texture origin, rotation, repetition and physical scale. D34–35 evaluate automatic floor masks and plane estimation after deterministic tests. D36–37 handle furniture, multiple visible regions and manual perspective or scale references.
- D38–39 reserve ambiguous perspective correction. D40–41 test invalid planes, grid drift, boundary spill, real rooms and wall regressions.
- Entry requires scoped texture metadata, approved geometry rules and prior replay harness. Deliver floor engine and correction UI. Exit on applicable G1–G9 with provisional model and timing review, validated automatic detection, ≤3 px corner RMS at 1080p and ≤1% drift. Risks R3, R5, R6, R8.

### 06 — Lights and hanging products

- D42–43 validate licensed cutouts with depth maps or approved 3D assets, physical dimensions and anchors. D44–45 map normalized clicks to wall or ceiling planes, scale, rotate and alpha composite. D46–47 implement authorized shadow and on/off effects per resolved scope. Evaluate optional depth occlusion only if budget permits. D48–49 check touch coordinates, zoom, occlusion, invalid assets and protected edges.
- Entry requires licensed asset set, calibrated geometry and effect permissions. Deliver placement engine and controls. Exit on G1–G4, G6–G9 with per-axis error ≤0.005, accurate scale, bounded effects and approved lighting checklist. Risks R5, R6, R8.

### 07 — Professional responsive editor

- D50–52 unify phone, tablet and laptop layouts, camera capture, upload and catalogue search in either order. D53–54 integrate wall numbers, category controls, corrections and touch placement. D55–56 add comparison, undo, redo and reset against immutable history. Review combined rendering feasibility without enabling unsupported payloads.
- D57–58 deliver high-resolution metadata-bearing PNG, separate JPEG copies and PDF packages. D59 run browser workflows, export identity and visual regressions.
- Entry requires independently accepted engines. Deliver the complete editor. Exit on G1–G4, G6, G7 and G9 with refreshed model and runtime reports. Verify 375, 768 and 1366 px layouts, cancellation, reload and reset hashes. Risks R7, R9, R10.

### 08 — Integration and optimization

- D60–61 integrate jobs, scoped caching, invalidation and model load/unload. D62–63 benchmark CPU/GPU, bound queues and memory, recover from exhaustion. D64–65 verify real access enforcement, privacy, accessibility, keyboard navigation and browser compatibility. D66–67 reserve integration fixes. D68–69 run full regression, including interrupted writes, concurrent users and replay.
- Entry requires integrated editor and pinned candidates. Deliver a reproducible release candidate and G1–G9 dossier. Exit requires all mandatory checks, reviewed provisional results and no silent backend or model substitution. Risks R3, R8–R10.

### 09 — Release preparation

- D70 independently score frozen real-world evaluation set and audit commercial rights. D71 assess local deployment, support costs and privacy obligations. D72 document user workflows, retention, backup, recovery and rollback. Exercise a restore. D73–74 reserve debugging and affected regression reruns. D75 complete owner acceptance and evidence review.
- Entry requires Phase 08 candidate and rights records. Deliver handoff, evaluation and release recommendation. Exit requires final G1–G9 review on exact artifacts, successful restoration, signed owner acceptance and no mandatory failures. Material fixes reopen affected gates. Deployment requires separate authorization. Risks R1, R2, R9–R11.

## Future model selection checkpoints

1. **03 readiness** — Inventory code, architecture, checkpoint, training-data and evaluation-image terms separately. Require permission for intended evaluation before acquisition and documented commercial and redistribution rights before shipping. SegFormer, PP-LiteSeg, MobileSAM and Depth Anything V2 Small remain research candidates only. Depth estimates alone cannot establish wall instances or metric scale. ADE20K usage rights remain unresolved.
2. **04 and 05 entry** — Run category-specific synthetic masks first. Require byte-identical pinned lossless replay, identical pixels, unchanged SHA-256 and zero unauthorized changes with inference disabled. Only explicitly approved evaluation work may acquire models.
3. **04 and 05 comparison** — Use the development split for selection. Measure automatic wall union, one-to-one instance IoU including missed and merged walls, floor IoU, low-confidence failures and correction burden. Report median wall union ≥0.90, instance ≥0.85, floor ≥0.90 and floor p10 ≥0.80 as provisional G5 targets. Never score manual edits as automatic success.
4. **08 qualification and 09 confirmation** — Benchmark batch one at 512 and 640 px on CPU and GPU, cold and warm p50/p95/p99, peak RAM/VRAM, sustained concurrency, explicit CPU retry and OOM recovery per the testing strategy. Freeze versions before blinded evaluation. Persist accepted masks with provenance. Rendering never reruns segmentation. If no eligible candidate works, block affected acceptance and replan.

## Phase 03G — Zero-Cost Production Feasibility (planning checkpoint approved; implementation not approved)

Planning status: the owner approved Phase 03G as a planning checkpoint on 25 December 2026. This approval covers planning only. It does not approve implementation of any checkpoint, deployment, dependency installation, service configuration, billing activation, model download or architecture change. Production architecture changes remain subject to future ADR approval and empirical verification.

Hours: the approved 225-hour baseline and its table are unchanged. The additional 38–50 hours below are provisional and separate from the baseline. Do not add them to the baseline table. Full findings and provider sources are in [Production feasibility](PRODUCTION_FEASIBILITY.md).

Purpose: qualify a zero-cost public deployment for 1,000–5,000 registered users without activating paid plans, with graceful degradation when free quotas run out. Zero cost is a target, not a guarantee: free limits, terms and prices can change.

Planning scope: 03G.1 compares AWS Amplify Gen 3 hosting with Cloudflare hosting; 03G.2 compares Supabase PostgreSQL with Amplify PostgreSQL. This planning does not replace Supabase Auth, does not migrate the existing database, does not activate AWS services and does not change the approved 225-hour baseline or its schedule. Open blockers and their acceptance evidence are listed in the production blocker register in [Production feasibility](PRODUCTION_FEASIBILITY.md).

Authentication alternative note: on 25 December 2026, Firebase Auth with Supabase PostgreSQL and Storage was assessed as a PROPOSED alternative in [Production feasibility](PRODUCTION_FEASIBILITY.md) §12. Supabase Auth remains approved under ADR-019. PB-02 was closed by owner approval on 26 December 2026; no authentication migration is initiated. PB-19 to PB-25 are conditional Firebase migration risks, active only if the owner selects Firebase, and do not block the accepted Supabase architecture. No auth replacement, Firebase project, dependency, user migration, billing account or new approved checkpoint follows from this assessment. A possible 03G.7 proof of concept is listed below as PROPOSED only; it requires separate owner approval and is outside the approved 03G scope and hour total.

| Checkpoint | Scope | Provisional hours |
| --- | --- | --- |
| 03G.1 — Hosting compatibility (AWS Amplify Gen 3 versus Cloudflare) | Evaluate the AWS Amplify Gen 3 Next.js SSR adapter (Node.js 24, `proxy.ts` support, Next.js 16.5.3) and Cloudflare `vinext`/Workers in disposable environments; test builds, server routes, cookies, auth routes, PWA install, free subdomain and HTTPS cookie behavior. No claim is made that Python FastAPI or OpenCV run on Workers or Amplify Node.js compute; evaluate a separate Python-capable host. | 6–8 |
| 03G.2 — Production database choice (Supabase PostgreSQL versus Amplify PostgreSQL) | Prototype the PostgreSQL migration, owner-scoped queries, Row Level Security and versioned Alembic migrations; compare Supabase Free and Amplify Basic PostgreSQL storage, compute, pause and backup/restore limits; test a manual dump and restore exercise. Do not migrate the existing database in planning. | 8–10 |
| 03G.3 — Browser inference and rendering compatibility | Measure candidate lightweight models with WebGPU and WebAssembly fallback on phone, tablet and laptop; verify model licences and quality-gate status separately. No model selected and no production quality gate passed here. | 10–12 |
| 03G.4 — Storage, backup and recovery feasibility | IndexedDB local-first originals, catalogue cache, import/export, deletion and recovery from browser storage loss; optional quota-limited sync evaluation (Supabase Storage, R2 without automatic activation, AWS storage add-ons billed separately); document and test manual backup/restore steps for the database candidates. | 6–8 |
| 03G.5 — Measured free-tier capacity and resource quotas | Measure the illustrative workload against candidate providers; verify free-model allowlist, quota tracking, rate limits, fail-closed behavior on quota exhaustion, current provider limits, terms and billing boundaries. Do not treat published allowances as capacity or SLA guarantees. | 4–6 |
| 03G.6 — Final evidence-based infrastructure selection | Record evidence, reconcile proposed decisions with existing ADRs, compare candidate hosting, PostgreSQL and auth options on evidence, and request owner approval. Do not replace Supabase Auth or accept any decision without approval. | 4–6 |
| 03G.7 — Firebase Auth alternative proof of concept (PROPOSED, not approved, conditional, outside all approved totals) | Conditional on the owner selecting Firebase and giving separate approval. Time-boxed verification against the acceptance criteria in [Production feasibility](PRODUCTION_FEASIBILITY.md) §12.9: disposable Spark project with no billing account, Firebase JWT verification in FastAPI, issuer-bound identity mapping, secure provisioning and explicit linking, session/reset/revocation behavior, durable deletion workflow, email limits and failure modes. PB-02 is closed on the current Supabase Auth path; this proof of concept still requires separate owner approval. | 12–18 provisional, unapproved, not included in the 38–50 total or any other approved total |
| **Total (provisional)** | | **38–50** |

### Possible overlap with existing roadmap work

The provisional hours cover only production-specific qualification work. Deduct any work already done under another phase and record the mapping, so that hours are not counted twice.

| Checkpoint | Related existing roadmap work |
| --- | --- |
| 03G.1 | Phase 02 browser and connection checks; Phase 07 browser workflows; Phase 08 browser compatibility; Phase 09 D71 deployment assessment. |
| 03G.2 | Phase 03 storage and ownership; Phase 08 real access enforcement; Phase 09 D72 retention, backup, recovery and restore exercise. |
| 03G.3 | Phase 04–06 segmentation and geometry checks; Phase 08 D62–63 benchmarks; future model selection checkpoint 4 (08 qualification); Phase 09 D70 evaluation. |
| 03G.4 | Phase 03 scoped storage; Phase 09 D72 retention, backup, recovery and rollback. |
| 03G.5 | Phase 08 D60–63 queues, caching and exhaustion recovery; Phase 09 D71 support-cost assessment. |
| 03G.6 | Each phase review report; Phase 09 D75 owner acceptance. |

Entry to implementation requires owner approval of the Phase 03B.1 commit and separate approval for the checkpoint to start. Exit requires an evidence report per checkpoint and owner acceptance. All provider limits and terms must be reverified before use; the research document marks unverified claims as PENDING REVERIFICATION.

## Implementation workflow

**Plan → Implement → Test → Review → Report → Owner approval → Commit**

Use one focused task per change, inspect existing changes first and leave unrelated files untouched. Pin dependencies and inputs. Run automated regressions and record actual commands, exit codes, sanitized output, failures, skipped cases and hardware details. Never infer measured performance from estimates. Review scope, security and documentation changes before reporting. Apply the gate register's PASS, CONDITIONAL PASS and FAIL rules. A failed mandatory gate blocks promotion. Commit only reviewed authorized files using conventional messages. No automatic next phase, remote publication or deployment.

## Risk register

| ID and risk | Severity | Address in phase | Mitigation | Fallback |
| --- | --- | --- | --- | --- |
| R1 Commercial model rights | Critical | 01, 03–05, 09 | Verify code, weights, training terms and intended use separately | Evaluate cleared alternative or block release |
| R2 Dataset availability | High | 01, 03, 09 | Confirm provenance, independent reviewers and held-out split early | Obtain consented replacement set and reforecast evaluation |
| R3 Segmentation quality | High | 04–05, 08 | Stratify difficult scenes and score failures | Refine eligible pipeline and offer explicit correction without waiving automatic detection |
| R4 Merged wall instances | High | 04 | Test corners and occlusion with numbered references | Test geometric splitting and manual refinement, reopen automatic gate if inadequate |
| R5 Single-image perspective ambiguity | High | 05–06 | Validate planes against known geometry and scale | Request manual corners and known length or reject uncertain placement |
| R6 Missing catalogue assets | High | 03–06 | Preflight licences, dimensions, hashes and anchors | Limit catalogue to verified products, never substitute IDs |
| R7 Colour fidelity | High | 04, 07 | Pin ICC processing and test controlled patches | Block unsupported profiles and correct conversion before acceptance |
| R8 GPU memory pressure | High | 02, 04–06, 08 | Batch one, one active GPU job, bounded queues and measured unloading | Explicit validated CPU path or fail with recovery guidance |
| R9 Security and privacy | Critical | 03–09 | Enforce owner scope, safe decoding, private logs and access regressions | Stop affected access and release, restore isolated state and retest |
| R10 Schedule overrun | High | 01–09 | Track actual hours and reserve burn at each exit | Defer optional improvements and seek revised estimate approval |
| R11 Deployment costs | Medium | 08–09 | Measure local capacity and estimate storage, compute and backup costs | Retain local deployment plan and require approval for paid services |
