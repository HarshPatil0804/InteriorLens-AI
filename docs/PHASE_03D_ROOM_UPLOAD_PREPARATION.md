# Phase 03D preparation — ADR-014 resolution and secure room photograph uploads

**Status (29 December 2026):** this 28 December plan is preserved as the implementation brief. The owner subsequently approved revised ADR-014 limits; final verification passed and ADR-014 is ACCEPTED. Phase 03D implementation is complete for owner review on `feature/phase-03d-room-photographs` and is not committed, pushed, merged or deployed. Uploads are enabled for local development and controlled testing only while PB-13 remains OPEN. See [Phase 03D ADR-014 decoder evidence](PHASE_03D_ADR014_DECODER_EVIDENCE.md) and [Phase 03D live room upload check](PHASE_03D_LIVE_ROOM_UPLOAD_CHECK.md).

This document prepares the next phase for owner review. It does not start the phase, approve hours, resolve ADR-014, add a HEIC decoder or enable any upload control.

## Objective

Resolve ADR-014 with measured safe decoding budgets, then add authenticated, owner-scoped room photograph upload. Upload must stay disabled until the owner approves the budgets and the implementation gates below.

## Fixed constraints

- **Formats and input size:** JPEG, PNG and HEIC up to 50,000,000 bytes, per FR-PL-002 and ADR-014. Check the signature and stream length, and bind them to the declared media type.
- **Safe decoding:** Add dimension, pixel, decoded-byte, time and memory limits before uploads are enabled. Reject malformed, truncated, unsupported and multi-frame inputs. Fail closed for HEIC when no safe decoder is available. ADR-014 stays PENDING until measured budgets are approved.
- **Originals and metadata:** Original bytes are write-once and read-many. Verify SHA-256 before use and never edit originals in place. Apply EXIF orientation once to the derivative, never return original EXIF, and strip private metadata.
- **Identity and isolation:** Keep Supabase server verification, owner scoping and the Next.js BFF boundary. The browser never calls FastAPI directly. The BFF target stays the local-only `http://127.0.0.1:8000`; no production configuration is approved.
- **Storage and failures:** Use the existing private storage primitives and project scope. A failed, cancelled or timed-out upload must leave no room record, partial file or temporary file.
- **Change control:** Any route or multipart contract change updates `docs/DATA_CONTRACTS.md` and `docs/ARCHITECTURE_DECISIONS.md`. New libraries need licence review, pinned versions and owner approval. Deployment is separate.
- **Preserved items:** PB-02 stays CLOSED. PB-13 stays OPEN; soft-deleted rows and files still await retention and durable purge work. No segmentation, masks, catalogue, rendering or editor work is included.

## ADR-014 work: measure first, then propose budgets

The numeric budgets are not approved in this plan. Benchmark on the documented development hardware and propose a budget table for owner approval. ADR-014 can move from PENDING only after that approval.

| Area | What to establish | Evidence required |
| --- | --- | --- |
| Supported formats | Decide whether the first slice accepts JPEG and PNG only, or also HEIC. | A safe, licensed HEIC decoder choice, or an explicit documented rejection path. |
| Compressed input | Enforce the 50,000,000-byte cap and multipart body overhead. | Boundary tests at cap, below cap and above cap; early rejection without full buffering. |
| Dimensions and pixels | Maximum width, height and total pixels. | Measurements with accepted decoders, including worst-case square and wide inputs. |
| Decoded memory | Bound decoded bytes and peak process memory. | Per-format measurements, channel assumptions and rejection thresholds. |
| Decode time | Per-image time limit and cancellation point. | Cold and warm timing samples and timeout behaviour on the target hardware. |
| Metadata and orientation | Strip private metadata and apply EXIF orientation once. | All EXIF orientations, malformed EXIF and no metadata in the derivative. |
| Failure cleanup | Cleanup after decode failure, timeout, cancellation and process restart. | Disposable storage and database tests showing no room, partial file or staging file. |

Candidate decoder choices, caps and worker models stay marked proposed until benchmarks are complete. No new decoder dependency is installed by this preparation.

## Proposed implementation sequence after owner approval

1. **ADR-014 evidence and decision.** Run bounded decoder benchmarks, write the measured budget proposal, record the decoder and format choice, and request owner approval. Keep upload disabled while ADR-014 is PENDING.
2. **Contract and BFF boundary.** Define multipart `POST /projects/{projectId}/rooms` behaviour for the existing `UploadRoomRequest` shape (`name` and `file`) and `UploadRoomResponse`. Define body limits, Origin and CSRF checks, error envelopes, timeout behaviour and no-store responses. Update contracts and ADRs before code.
3. **Backend upload pipeline.** Add signature and stream checks, bounded decoding, orientation handling, immutable original storage, metadata-stripped derivative, room record creation and cleanup. Reuse owner-scoped project access, private storage and the existing room primitives. No replacement of originals.
4. **Frontend upload flow.** Add the upload control only after backend and BFF gates pass. Show honest loading, success, validation, timeout and cleanup states. Keep room counts and project detail consistent after upload and reload.
5. **Verification and owner check.** Run the gate set below, capture synthetic evidence, then prepare and run an owner live check with disposable accounts. Record only actual results.

## Verification gates to define before coding

- **Decoder unit tests:** signature and media-type mismatch, malformed and truncated files, unsupported formats, multi-frame input, spoofed extensions, decompression-bomb patterns, all EXIF orientations, metadata stripping, cap boundaries, timeout, cancellation and cleanup. Use synthetic bytes only.
- **Storage and ownership integration tests:** original hash unchanged after upload and reload, write-once conflict, owner scope on every lookup and mutation, cross-owner denial with identical missing responses, path traversal and link rejection, failed-write cleanup and database rollback.
- **API and BFF tests:** multipart bounds, missing fields, bad media type, oversized body, cross-origin rejection, unauthenticated 401, unconfigured auth 503, safe error envelopes, no token or upstream detail in responses or logs, and no store on every response.
- **Browser tests:** authenticated upload at desktop, tablet and mobile widths, success after reload, safe validation and failure states, keyboard access and visible focus, no horizontal overflow. Upload stays absent while disabled.
- **Dependency and licence checks:** pinned lockfiles, licence review for any decoder, `pip check`, `npm audit --audit-level=low` and OSV scan.
- **Owner live check:** two disposable Supabase accounts, real upload of a small allowed image, persistence after reload, rejection of an invalid file and cross-account isolation. Record only observed results.

## Out of scope

Automatic wall or floor detection, masks, planes, variants, catalogue work, product rendering, exports, editor controls, PB-13 retention or purge implementation, production configuration, deployment, `clientName` or `tags`.

## Owner decisions required before implementation starts

1. Approve Phase 03D scope and a separate effort estimate.
2. Decide the first-slice format set and whether HEIC is included or explicitly rejected.
3. Approve any new decoder dependency and its licence after review.
4. Approve the measured ADR-014 budgets and the ADR-014 status change.
5. Confirm how upload interacts with PB-13 deletion and retention while that work remains OPEN.

## References

- [Architecture decisions](ARCHITECTURE_DECISIONS.md) — ADR-014 safe decoding budgets, ADR-015 retention, ADR-019 authentication.
- [Data contracts](DATA_CONTRACTS.md) — §4.2 Room API.
- [Security and data isolation](SECURITY_AND_DATA_ISOLATION.md) — upload and photograph privacy.
- [Product requirements](PRODUCT_REQUIREMENTS.md) — FR-PL-002.
- [Testing strategy](TESTING_STRATEGY.md) — adversarial, decoder and ownership coverage.
- [Phase 03C live dashboard check](PHASE_03C_LIVE_DASHBOARD_CHECK.md) — owner-confirmed 12-check result pattern.
