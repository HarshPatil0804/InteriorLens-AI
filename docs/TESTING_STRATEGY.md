# InteriorLens AI testing strategy

Phase 01C.1 defines future tests. No fixtures, benchmarks, rights checks or test runs are represented as complete. See [Quality gates](QUALITY_GATES.md) for phase decisions and acceptance limits. [Data contracts](DATA_CONTRACTS.md) remain authoritative. Evidence formats below are test records only.

## Test matrix

Each row requires all listed assertions unless explicitly marked provisional. Retain input identities, expected and actual results, and sanitized failure diagnostics.

| Layer and purpose | Scope and fixtures | Acceptance and evidence |
| --- | --- | --- |
| Unit — isolate arithmetic and rules | Pytest and Vitest tables for routing, IDs, bounds, transforms, hashes and cache keys | Exact expected values or specified numeric bounds on every case. Report contract line coverage >80% separately per language. |
| Integration — verify stage handoffs | Disposable SQLite and private roots, two owners, frozen masks, stub model, job cancellation | Upload through export preserves lineage. Compare stored hashes and call counts. No partial publication or orphan cross-links. |
| API — detect contract drift | Paired valid and malformed JSON for each versioned request, response and error, including async jobs | Strict Pydantic v2 validation and TypeScript consumer checks agree with documented fields, enums, statuses and versions. Reject unknown fields and incompatible payloads before work. |
| Rendering — prove fidelity and replay | Independent reference arrays, catalogue patches, masked grids and transparent assets | Every replay and outside-region comparison passes. Archive hashes, difference maps and numeric reports below. |
| Computer vision — evaluate geometry | Frozen automatic predictions against blinded annotations, before edits | Report all IoU gates, sample counts, confidence failures and slice results. Score corrections separately. Provisional accuracy rules below. |
| Frontend — protect user intent | Vitest component tests with mocked contracts, delayed responses, touch, mouse and keyboard events | Exact selection IDs and coordinates survive resizing and either input order. Stale replies never replace current state. Show actionable errors. |
| Browser E2E — exercise critical paths | Playwright Chromium, Firefox and WebKit at 375, 768 and 1366 CSS px widths, portrait and landscape where applicable | Complete each category photo-first and product-first through save, reload, compare and export. Verify downloaded identity, project switching and refused access. Retain sanitized traces. |
| Visual regression — detect presentation drift | Fixed browser build, fonts, DPR, viewport, locale, clock and disabled animation. Include overlays, errors and exports | Zero unexplained screenshot differences against reviewed per-platform baselines. Record diff and reviewer for every change. Never mask the room or waive render comparisons. |
| Security — enforce isolation | Adversarial matrix below across endpoints, workers, caches and storage | All negative cases rejected safely and positive owner controls succeed. Preserve redacted access and state comparisons. |
| Performance — size the workload | Hardware matrix below with batch one, cold starts and sustained load | Complete measurements per cell, no silent fallback or unrecovered exhaustion. Compare percentiles with provisional budgets separately. |
| Recovery — protect durable state | Inject disk full, decoder failure, worker kill before and after publication, timeout, locked DB, GPU exhaustion and restart | One complete result or explicit failure. Retry leaves no duplicate, stale success, corrupt original or abandoned temporary file after cleanup. Verify next valid job. |
| Licensing and dependencies — validate reproducibility and rights | Clean Windows builds from locks, dependency inventory, model and asset provenance records | Reproduce exact builds and document commercial rights for every shipped component. Block missing evidence. |

## F01 liveness acceptance (planned, Phase 02B)

- Call GET /health anonymously without a version header and with Contract-Version: 2.1.0. Require 200, application/json, exactly `{"status":"ok"}`, no-store and the 2.1.0 response header. Repeat with database, models, storage and GPU unavailable. Spies must record zero dependency, private resource or inference calls.
- Send a body, query string and unsupported version separately. Expect 400 INVALID_REQUEST. POST must give 405 METHOD_NOT_ALLOWED with Allow: GET. Inject a handled failure and expect 500 INTERNAL_ERROR. Check §9 ApiError, safe messages, correlationId and no details, reflected inputs, credentials, paths, environment values or project metadata in replies or logs.
- Treat connection failure as loss of liveness. Never infer readiness. Confirm protected routes still enforce identity and their existing 2.0.0 version policy.

## Local connection snapshot acceptance (Phase 02D)

- Route unit tests use controlled fetch mocks for the Next.js handler. They cover the fixed GET /health call to the single allowed loopback origin, Contract-Version 2.1.0 request and 2.2.0 response, schema and header validation, response bound, timeout, cancellation, refused connections, invalid JSON, unexpected status, content type or version, rejected environment origins, invalid GET inputs and 405 responses with Allow: GET and no CORS headers.
- Component tests cover checking, connected and unavailable states, accessible status announcement, malformed snapshot rejection, timeout and one request per page load.
- Browser integration starts and stops the real FastAPI process on 127.0.0.1:8000 against the production and development Next.js servers. It verifies connected, disconnected and reload recovery states at four viewport widths and records screenshots in ignored test artifacts. The endpoint also rejects invalid inputs and exposes no proxy surface. A successful snapshot indicates process connectivity only.

## Fixtures and evaluation custody

- QA owns seeded synthetic scenes with independently calculated expected arrays. Include adjacent numbered walls, disjoint floors, foreground furniture cutouts, perspective grids with known world spacing, grout, flat catalogue patches, gradients, shadow ramps, transparent edges and mounting anchors. Include malformed bytes, hostile paths, invalid polygons and numeric extremes.
- Store generator revision, seed, dimensions, profile, hashes, rights and reference construction with each fixture. Rendering reviewers verify analytical expectations independently of production code. Never regenerate expected values from a failing candidate.
- Plan 80 legally usable interior photographs, 30 development and 50 held out. Cover narrow, open, sloped and irregular rooms, mixed daylight and artificial light, dark and reflective surfaces, wood, tile, carpets, clutter, mirrors, doors, windows and faint or occluded borders. Include absent surfaces and multi-wall views.
- Record source, consent, permitted evaluation and redistribution, expiry, checksum and revision per image. Restrict originals and annotations to authorized evaluators. Exclude unlicensed material before freezing the split.
- Two reviewers independently label visible wall planes by instance and floor pixels at oriented native resolution. Split corners, retain shadows on surfaces, exclude openings, mirrors and furniture, and mark genuinely ambiguous pixels void before inference. Adjudicate disagreements and freeze raster labels, void maps and guidelines.
- Group by property, room, capture sequence and near-duplicate family before stratified splitting. Check hashes and visual duplicates against available training data. Record unverifiable training overlap. Keep held-out labels with QA, prohibit tuning on them and replace contaminated sets under a new version. Report prior and revised results separately.

## Deterministic replay protocol

1. Hash uploaded bytes before ingest and after every operation, failure, reset and reload. Independently decode all eight EXIF orientations and absent orientation. Compare oriented dimensions, landmarks and pixels after exactly one orientation step and pinned ICC conversion. Test tagged and untagged patches, invalid profiles and metadata stripping under an approved profile policy.
2. Run segmentation only as an explicit stage. Validate and persist accepted masks, corrections, model provenance, depth and geometry with immutable revisions and digests. Disable model access during render, replay and cache misses. Assert zero inference calls. Missing, stale or corrupted dependencies must fail explicitly.
3. Build a canonical test manifest from validated RenderSpec and RenderMetadata. Include project and room scope, original hash, oriented source hash, mask and geometry revisions and hashes, category, resolved parameters, seed, exact brand/product and asset versions and hashes, model, preprocessing, renderer, config, runtime, profile and encoder versions and settings. Exclude clocks, duration and job IDs.
4. Use Data contracts §6.2 RFC 8785 serialization and SHA-256. Compare Python and TypeScript vectors for manifestHash and specHash. Test negative zero, explicit defaults, ordered operations, equivalent key orders and rejection of duplicate keys.
5. Compare three uncached runs including a fresh process, then a cache hit, against the independent approved golden and one another. Require identical dimensions, channel order, bit depth and every decoded sample. Compare full canonical lossless PNG file bytes under pinned runtime and encoder. Test volatile exports separately. JPEG cannot certify exact preservation.
6. Vary each material input independently, including mask-only corrections, seed, asset revision, profile and runtime. Require a miss or explicit invalidation even for visually equivalent changes. Changing only audit time must leave the render identity stable. Verify isolation with identical data in different projects.
7. Compute the authorized region independently before rendering. Only selected visible pixels and separately approved effect masks qualify. Default antialiasing guard width is zero. A nonzero band requires an explicit versioned authorization bitmap and width, clipped to approved surfaces with protected objects removed. Never infer permission from observed changes or grow masks automatically.
8. Count pixels with any changed channel outside that region against the frozen oriented source, including alpha and edge rows. Inject a one-channel, one-unit spill to prove detection. Test 0, half and full alpha with independent source-over arithmetic. For opaque backgrounds expect a × foreground + (1 − a) × background in the approved working space. For translucent backgrounds compare premultiplied channels and output alpha a + (1 − a)b. Exercise transparent RGB, half-step rounding, subpixel interpolation and border sampling against pinned reference vectors.

## Category oracles

- **Walls** — Select each numbered wall alone, then assign distinct IDs to adjacent walls as independent operations. Check swapped assignments, furniture holes and seam pixels against expected masks. Compare shadow and gradient samples to the reference blend at fixed opacity and finish. Require exact untouched pixels and the colour bounds below on flat patches.
- **Flooring** — Warp a labelled grid with known corners. Compare repetition, physical pitch, grout, rotation and pattern origin against reference intersections. Exclude furniture and verify floor edges. Reject singular, non-finite, self-intersecting and degenerate geometry. A reviewed manual correction creates a new revision and leaves the old replay unchanged.
- **Lights and hanging products** — Check endpoint, centre and fractional clicks after letterboxing, zoom and orientation. Verify projected mounting anchor, physical scale, rotation, alpha edges, foreground occlusion and on/off emission and shadow masks. Reject missing anchors, wrong dimensions, corrupt meshes and unapproved effect footprints.
- **Combined scenarios** — Today the contract permits one category per variant. Test independent variants against the same original and reject unsupported mixed payloads. After explicit scope approval, test the approved layer order and reject invalid orders, overlaps, occlusion precedence, repeated replay, undo/redo and reset against reviewed ordered reference layers. Undo and redo must reproduce prior hashes. Reset must recover source pixels. Apply the same authorization checks at every step.

## Metric definitions

[Quality gates](QUALITY_GATES.md) owns the limits below. Test v2 category and parameter pairs, multi-wall revisions, approved masks, cancelled jobs and version negotiation. Pair identical product_id values under different brand_id values and verify asset_version and bundle hash. Verify atomic rollback on ownership changes, identical foreign and missing 404 bodies and no private cache access on denial.

Use unrounded values and inclusive limits unless a strict inequality is shown. Median averages the two middle values for even samples. Other percentiles use ascending rank ceil(p × n), p in (0,1]. Publish denominators, exclusions and per-case failures. Missing evidence or an empty required sample cannot pass.

| Measure | Calculation and proposed acceptance |
| --- | --- |
| Mandatory integrity | 100% of original checks match initial SHA-256. 100% of replay comparisons pass pixel equality and pinned byte equality. Zero unauthorized changed pixels in every image. 100% of forbidden cross-project attempts denied without side effects or disclosure. One violation fails. |
| Provisional floor and wall union | At native oriented resolution remove only frozen void pixels. IoU = intersection pixel count / union pixel count of predicted and labelled class masks per image. Floor median ≥0.90 and p10 ≥0.80. Wall union median ≥0.90. |
| Provisional wall instances | Within each image maximize total IoU by one-to-one assignment, padding the smaller set with empty masks. Score unmatched predictions and missed walls zero. Pool matched and unmatched scores across images. Median ≥0.85. |
| Controlled colour | For every predeclared flat opaque in-gamut patch pixel compare decoded output and independent target in Lab D65 using CIEDE2000 with all weighting factors 1. Pool equal-size patches. Median ΔE00 ≤1.5 and maximum ≤3.0. Exclude boundaries, gradients and shadows only from this metric. |
| Floor projection | At 1920 × 1080 project four known world corners into the image. Per fixture require sqrt(sum of squared Euclidean pixel errors / 4) ≤3 px. For each labelled nonzero grid interval in both axes inverse-map rendered intersections with ground-truth geometry. Maximum absolute relative spacing error ≤1%, including full-span intervals. |
| Placement | For W,H >1 compare recovered projected anchor (x/(W−1), y/(H−1)) with independent expected normalized coordinates after specified offsets. Maximum absolute error per axis over all cases ≤0.005. Include 0 and 1. Reject invalid dimensions. |

For automatic evaluation freeze thresholds and resizing before scoring. Both-empty class cases go to a separate absence report, with any false positive scored zero in the main metric. Missing, rejected or failed predictions on labelled surfaces score zero, including each missed instance. Report failures on empty scenes separately. Never discard difficult rooms or substitute corrected predictions. Missing expected landmarks or invalid output on valid synthetic inputs fails the case.

## Adversarial and recovery checks

- Use projects A and B of one owner and C of another. Swap project, room, mask, variant, job and export references independently. Try forged ownership, expired credentials, direct output paths, signed links after one hour, wrong owners and revoked access during queued work. Test lists, thumbnails, cache hits and worker publication as well as writes.
- Exercise encoded traversal, mixed separators, absolute and UNC paths, junction swaps, MIME spoofing, corrupt and truncated JPEG/PNG/HEIC, decompression bombs and oversized dimensions. Test valid files at 50,000,000 bytes and one byte over with misleading length headers. Enforce decoder budgets and verify bounded cleanup.
- Reject unknown catalogue IDs, brand collisions, wrong categories, hash substitutions, expired rights, stale masks, NaN, infinity, coordinates just beyond either bound and invalid homographies. Poison cached content and substitute foreign cache keys. Never serve mismatched data.
- Race simultaneous writes and original replacement attempts. Require immutable original bytes, no lost updates and either distinct valid revisions or one winner and an explicit conflict. Cancel during publish and verify access revocation, scoped cleanup and unaffected neighbors.
- Expect contract-defined errors, 401 for missing authentication, 403 for prohibited visible actions, 404 for hidden private resources and indistinguishable missing-resource responses for absent and inaccessible objects. Reject invalid inputs before expensive work. Return safe reason, recovery and correlation ID. Scan responses, logs, traces and exports for seeded secrets, EXIF, customer names, paths and stack traces. Verify audit records without sensitive data.

## Hardware protocol

- Windows, Python 3.11, RTX 3050 Laptop GPU with 4 GB VRAM, batch size 1. Record CPU, RAM, OS build, power profile, thermals, driver, CUDA, cuDNN, framework, precision, lock hashes, model and data hashes, seed, thread count and cache state.
- Cross CPU and GPU with 512 × 512 and 640 × 640 model inputs, recording resize and padding. Include 12 MP source photos. Separately render every category at 1920 × 1080 and 3840 × 2160 with frozen geometry. Separate cache hits, misses, inference-only, preprocessing, postprocessing and end-to-end API completion.
- Per cell measure 100 cold fresh-process first requests including model load, then 10 discarded warm-ups and 100 measured warm requests in a resident process. Record filesystem cache state. Synchronize GPU before and after timed work with a monotonic clock. Report p50, p95, p99, raw samples, failures and timeouts separately. Never count failures as fast successes.
- Capture peak process-tree RAM and device VRAM including allocator reserved and allocated peaks, baseline and sampling interval. Run 500 repeated requests and simultaneous loads of 1, 2 and 4 clients. Check queue bounds, throughput, tail latency, leaks, starvation and project mixing.
- Inject allocation failure under a controlled budget. Verify resource release and successful next job. Only test CPU retry when explicitly enabled and disclosed, recording backend and revalidating results. Otherwise require an actionable failure. Never silently downscale or switch models.
- Compare timings to [Quality gates](QUALITY_GATES.md) G8. Run the 10-client development trial separately with one active GPU job, batch one. Instrument peak active count across workers, bounded admission, load/unload, cancellation and post-OOM readiness. Verify 503 SERVICE_UNAVAILABLE and retry guidance on overflow. More clients do not authorize extra GPU jobs.

## Dependency and rights audit

In an approved future phase verify exact releases and platform artifacts in official registries, supported Node.js and package manager versions, Python 3.11 wheels and CPU/GPU compatibility including driver, CUDA and cuDNN. Rebuild cleanly from hashed Python and npm lockfiles. Run imports, native codec and inference smoke tests, frontend build and vulnerability review. Archive versions, checksums, transitive inventory and advisories.

Review architecture and implementation code, checkpoints, training datasets, evaluation images and catalogue rights separately. Record source, version, terms snapshot, commercial use, derivative works, attribution, redistribution, expiry and reviewer sign-off. Test enforcement after revocation. Unknown rights block shipment. SegFormer and ADE20K have no commercial approval without verified rights. MobileSAM, PP-LiteSeg and Depth Anything V2 Small remain unverified candidates.

## Future layout and execution

- Proposed paths under backend/tests/ are unit/, integration/, contracts/, rendering/, vision/, security/, recovery/ and benchmarks/. Use test_<behavior>.py. Use frontend/tests/components/ and contracts/ with <behavior>.test.ts or .tsx and frontend/e2e/ with <flow>.spec.ts.
- QA owns tests/fixtures/ manifests and split controls. Domain reviewers own tests/golden/<category>/<version>/ with independent QA approval. Keep restricted photographs outside Git. Reference approved private snapshots by digest.
- Proposed commands after setup, from backend, are `python -m pytest tests/unit tests/contracts --cov` and `python -m pytest tests/integration tests/rendering tests/security tests/recovery`. From frontend use `npm exec -- vitest run --coverage` and `npm exec -- playwright test` with locked local tools. Filter coverage reports to contract modules. Run `python -m pytest tests/vision tests/benchmarks` only on authorized isolated runners.
- Pull requests run fast suites, synthetic replay, negative access tests and browser smoke flows. Nightly run full browsers, fault injection and sustained performance on pinned hardware. Release candidates repeat all applicable suites, controlled held-out evaluation and rights review on the exact release build. Archive sanitized reports by revision. Never expose private data to untrusted CI jobs.
