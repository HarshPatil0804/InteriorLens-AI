# InteriorLens AI quality gates

Phase 01E.1 defines the canonical acceptance thresholds. No gate has run. [Testing strategy](TESTING_STRATEGY.md) owns measurement procedures. Documentation approval grants no implementation or release authority.

## Decision rules

- **PASS** requires all applicable mandatory gates and agreed targets met with reproducible evidence, no unresolved scope conflicts affecting the decision and recorded review.
- **CONDITIONAL PASS** requires every mandatory gate to pass. Only provisional misses or nonblocking follow-up work may remain. Record impact, compensating controls, named owner, due date, retest plan and explicit project owner acceptance. Expiry without closure becomes FAIL.
- **FAIL** for any mandatory violation, missing required evidence, unresolved conflict affecting a mandatory assertion, unexplained regression or unapproved exception. Never waive security, original preservation or unauthorized-pixel failures. An unrun future gate carries no pass status.
- Record applicability before testing. Exclusions require owner approval and rationale. Never exclude a failing case after observing its result. The strictest applicable outcome governs. Stop after each phase for explicit owner approval under [AGENTS.md](../AGENTS.md).

## Gate register

For each gate retain revision and build identifiers, locked environment, fixture and asset hashes, suite version, exact command, expected and actual values, denominators, sanitized artifacts, reviewer, date and disposition.

| Gate | Acceptance criteria | Required evidence |
| --- | --- | --- |
| G1 — contracts and integration | Mandatory. All valid and invalid cases behave as specified. Contract line coverage >80% in each implementation. No unsupported schema drift. | Contract version comparison, validation and coverage reports, integration traces |
| G2 — security and isolation | Mandatory. 100% rejection of unauthorized cross-project attempts, valid controls succeed, zero disclosures or unauthorized writes. All adversarial, privacy and cleanup checks pass. | Owner/resource matrix, negative tests, redacted logs, storage and cache comparisons |
| G3 — integrity and replay | Mandatory. 100% original SHA-256 matches, zero unauthorized pixels, 100% identical replay pixels and pinned canonical bytes. No implicit segmentation, stale hits or invented assets. | Before/after hashes, canonical manifests, model call counts, cache traces, pixel diffs |
| G4 — controlled rendering | Mandatory controlled fixture limits. Median ΔE00 ≤1.5 and maximum ≤3.0, corner RMS ≤3 px at 1920 × 1080, maximum geometric drift ≤1%, maximum normalized placement error ≤0.005 per axis. All relevant category oracles pass. | Independent reference vectors, per-case colour, geometry, occlusion, anchor and boundary reports |
| G5 — model accuracy | Provisional. Floor IoU median ≥0.90 and p10 ≥0.80, wall union median ≥0.90, wall instance median ≥0.85. Report misses and corrections separately. | Frozen split and annotation provenance, checkpoint digest, raw scores and slice report |
| G6 — user workflows | Mandatory for approved flows. Both input orders and all device classes pass. No unresolved visual drift or incorrect saved selections. | Browser matrix, component reports, reviewed screenshot diffs and export checks |
| G7 — recovery | Mandatory. No corruption, partial output, silent fallback, persistent exhaustion or cross-job contamination. Next valid request succeeds. | Failure injection logs, retry and restart evidence, resource and cleanup records |
| G8 — performance | Provisional latency and capacity targets. Complete the Windows 4 GB RTX 3050 Laptop matrix before claiming hardware readiness. Recovery and isolation remain mandatory. | Cold and warm raw timings, p50/p95/p99, memory peaks, errors and concurrency results |
| G9 — provenance and build | Mandatory. Reproducible locked build, verified platform support and approved rights for each intended use. No unresolved release-blocking vulnerabilities. | Clean build logs, package and driver matrix, security review, licence inventory and approvals |

A missed provisional threshold requires review even when the aggregate improves. No benchmark estimate counts as evidence. Once a target becomes a binding product requirement through owner approval, treat misses as mandatory failures.

## Phase exits

| Phase | Required exit evidence in addition to prior applicable gates |
| --- | --- |
| 00 Environment | Historical status per project records. Reconfirm environment inventory before relying on it. |
| 01 Requirements and 01B.2 security | Trace requirements, contracts, rendering boundaries and threat cases to planned tests. List unresolved decisions. |
| 01C.1 Testing strategy | Both documents present, twelve layers covered, metrics and decision rules defined, conflicts recorded, documentation-only change verified. |
| 02 Initialization | G9 for selected development dependencies, clean setup and test discovery records, verified Python 3.11 and Node compatibility. |
| 03 Infrastructure | G1–G3 and G7 for implemented storage, upload, ownership boundary, jobs and cache. Use isolated synthetic principals. No shared customer use before real identity enforcement. |
| 04 Wall colours | G1–G4, G6, G7 and G9 for walls. G5 wall report and G8 baseline. Include independent assignments and shadow preservation. |
| 05 Flooring | Repeat applicable category gates plus floor G5 and G8 reports, warp, occlusion and manual correction evidence. Rerun walls. |
| 06 Lights and hanging items | Repeat applicable category gates and G8 with mounting, compositing and effect authorization evidence. Rerun earlier categories. |
| 07 Integration and polish | G1–G4, G6, G7 and G9 across all approved flows. Refresh G5 and G8. Include combined operations only if approved and contracted. |
| 08 Testing and validation | Full G1–G9 release-candidate dossier including real authentication, held-out evaluation, isolation, recovery, licensing and hardware results. |
| 09 Documentation and handoff | Recheck exact candidate, attach reproducibility and rollback instructions, close exceptions or document current approvals, obtain explicit handoff and separate release authorization. |

## Reconciled acceptance rules

G1 requires the v2 variant dispatcher and matching typed operations. G2 requires owner-only scoped transactions and authorization before cache access, assets, execution and delivery. Verify 401, hidden 404 and visible-action 403. G3 requires accepted immutable revisions, canonical manifest hashes, no render-time inference and separate decoded-pixel and pinned PNG byte comparisons per [Rendering pipeline](RENDERING_PIPELINE.md) §1.1. G4 includes independent numbered wall assignments and P0 shadow and on/off tests where applicable. Any spill beyond explicitly approved masks, including antialiasing or glow, fails.

### Provisional model and performance targets

- G5 uses the aggregate targets above. Also report fractions of individual rooms strictly above 0.90 wall union IoU and 0.85 floor IoU for the original stories. Keep wall instance scores separate.
- G8 reports detection p95 on 12 MP sources, cold and warm separately. Wall CPU <3 s and GPU <1 s, floor CPU <5 s and GPU <2 s. Separately report the fraction of complete wall detections under 5 s and user-visible colour switches under 1 s.
- Measure p95 submission through completed result including queue time, excluding segmentation. Report wall <500 ms, floor <1 s including warp and tiling, fixture <2 s including shadows. Separate cache hits and misses.
- One active GPU inference and batch one are mandatory on the 4 GB baseline. Require bounded admission, safe cancellation, explicit overload and recovery. Test 1, 2, 4 and separately 10 development clients. Higher inference concurrency requires RAM, VRAM, latency and stability evidence. Production goals of 100+ users, 99.5% uptime and <0.1% valid-request errors require deployment-specific measurement windows. No target is a measured result.


### PENDING: Commercial model and hardware selection
**Context**: Model suitability and throughput remain unverified. No separate research report was present during this review.
**Options**: Evaluate rights-cleared candidates locally or defer a candidate where terms or memory limits prevent use.
**Decision**: PENDING. No commercial clearance for SegFormer or ADE20K. MobileSAM, PP-LiteSeg and Depth Anything V2 Small require separate code, checkpoint and training-data evidence.
**Blocked By**: G9 rights review before applicable use and G5/G8 evidence before selection.

## Regression handling and release checklist

On failure preserve the smallest authorized reproducer and last approved baseline. Record severity, affected revisions and owner. Block promotion on mandatory failures, isolate the change, fix or revert under approval, add a regression case and rerun the failed gate plus affected downstream suites. A passing retry alone cannot clear flakiness. Require independent review of intentional baseline changes and retain prior evidence.

- [ ] Scope, exclusions and contract versions approved. Affected pending decisions resolved and documented.
- [ ] All mandatory gates passed on the exact candidate. Security reviewer verified G2 and original and pixel protections.
- [ ] Provisional results reviewed with active, explicit exceptions where needed. No expired waivers.
- [ ] Build, catalogue and model rights match distributed artifacts. Restricted fixtures and credentials absent from packages.
- [ ] Recovery, rollback, monitoring and sanitized evidence reviewed. QA and project owner recorded disposition and separate release approval.
