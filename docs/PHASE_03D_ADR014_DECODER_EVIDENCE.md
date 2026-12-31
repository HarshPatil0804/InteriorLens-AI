# Phase 03D Stage A — ADR-014 decoder evidence and proposed limits

**Status (29 December 2026):** Stage A evidence (28 December 2026) is preserved below as the original proposal. On 29 December 2026 the owner approved revised lower limits, and Stage B final verification passed under the production worker and OS memory guard. **ADR-014 is ACCEPTED under the revised limits. Uploads are enabled for local development and controlled testing only while PB-13 remains OPEN.** Not committed, pushed, merged or deployed. See [Final verification (Stage B)](#final-verification-stage-b--29-december-2026) for the accepted limits, measured evidence and limitations.

## Recommendation summary

- **Initial formats:** JPEG, PNG and WebP. Reject other formats and HEIC with a clear unsupported-format error. Defer HEIC until a separate decoder dependency, licence review and benchmark are approved.
- **Decoder:** Pillow 13.0.0, measured in an isolated disposable virtual environment under ignored `tmp/phase03d-bench/`. Pillow is in the approved ADR-009 stack but is not yet in the backend lockfiles. Adding it requires owner approval and a pinned lockfile update.
- **Hardware measured:** Windows 11, AMD Ryzen 5 5600H (6 cores, 12 threads), 15.34 GB RAM, NVIDIA RTX 3050 Laptop 4 GB and AMD Radeon integrated graphics. No GPU path was used or needed.
- **Proposed limits (not approved):**

| Limit | Proposed value | Basis |
| --- | --- | --- |
| Compressed file size | 50,000,000 bytes, preserved from ADR-014 | Exact boundary tested: 50,000,000 accepted; 50,000,001 rejected. |
| Maximum side | 12,000 px | Limits extreme aspect images before allocation; 12,001 rejected at header. |
| Maximum decoded pixels | 50,000,000 px | 48 MP (8,000×6,000) passed in every format; 48 MP over a 20 MP test cap was rejected. |
| Estimated decoded bytes | 200,000,000 bytes | 50 MP × 4 bytes/pixel, covering RGBA before conversion. |
| Decoder worker peak memory ceiling | 1,536 MiB (proposed) | Highest measured single decode peak was 1,202.5 MB (48 MP WebP). |
| Decode and normalization timeout | 15 s per image | Highest median total was 1,131 ms (48 MP WebP); subprocess wall time 1,374 ms. |
| Concurrent decoder workers | 1 active decode at a time; bounded queue or explicit busy reply | Four concurrent 48 MP JPEG decodes used about 3.34 GB total and reduced available system RAM to 0.01 GB. |
| Preview long edge | 1,600 px | Keeps derivatives small; preview JPEG was metadata-free in all tests. |

## Method

- Synthetic fixtures were generated locally under `tmp/phase03d-bench/fixtures/`. No customer or third-party image was used. Three fresh-process runs were made per benchmark image; values below are medians unless stated. Each run included file read and SHA-256, signature sniff, header checks, full decode, EXIF orientation, RGB normalization, 1,600 px JPEG preview save, original-hash recheck and staging cleanup.
- Peak process memory is `psutil` `peak_wset` for the whole worker process. It includes the Python 3.11.9 and Pillow baseline of about 26–35 MB. "Incremental" subtracts the baseline after imports and file read.
- Worker "total ms" includes open, decode, normalize, preview and cleanup, but not Python interpreter startup. "Wall ms" includes fresh-process startup (about 210–250 ms extra).
- The harness read files into memory to measure decoding. Production upload must stream bytes to private staging and stop at 50,000,000 bytes without buffering the full body. That streaming implementation is Stage C work and was not built here.
- Pillow protection was layered: `Image.MAX_IMAGE_PIXELS` was set to the candidate cap, `DecompressionBombWarning` was treated as an error, and explicit header checks rejected format mismatch, side, pixel, decoded-byte, frame-count and orientation violations before decoding.
- The disposable environment contained Pillow 13.0.0 and psutil 7.2.2. psutil is used only to observe memory in the harness. Project lockfiles are unchanged.
- Measured system available RAM was low during the tests (about 2.15 GB at the start and 3.26 GB at the end) because desktop applications were open. This made the concurrency result especially conservative.

## Decode, memory and time results

| Fixture | Dimensions | File size | Peak process | Incremental peak | Decode | Open + decode + normalize + preview | Worker total |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| JPEG 2 MP | 1,920×1,080 | 0.13 MB | 71.7 MB | 45.5 MB | 5.7 ms | 75.3 ms | 78.2 ms |
| WebP 2 MP (lossy) | 1,920×1,080 | 0.07 MB | 89.3 MB | 63.0 MB | 29.4 ms | 133.9 ms | 136.3 ms |
| PNG 2 MP | 1,920×1,080 | 0.01 MB | 71.5 MB | 45.3 MB | 0.1 ms | 74.5 ms | 76.5 ms |
| JPEG 12 MP | 4,032×3,024 | 0.64 MB | 240.5 MB | 214.5 MB | 30.5 ms | 233.1 ms | 235.6 ms |
| WebP 12 MP (lossy) | 4,032×3,024 | 0.30 MB | 335.2 MB | 309.0 MB | 157.4 ms | 407.8 ms | 413.1 ms |
| PNG 12 MP | 4,032×3,024 | 0.05 MB | 240.0 MB | 213.8 MB | 0.1 ms | 217.7 ms | 219.2 ms |
| JPEG 24 MP | 6,000×4,000 | 1.15 MB | 426.5 MB | 400.3 MB | 58.6 ms | 400.3 ms | 412.5 ms |
| WebP 24 MP (lossy) | 6,000×4,000 | 0.67 MB | 611.7 MB | 585.6 MB | 332.3 ms | 718.8 ms | 722.1 ms |
| PNG 24 MP | 6,000×4,000 | 0.09 MB | 425.5 MB | 399.3 MB | 0.1 ms | 365.6 ms | 367.5 ms |
| JPEG 48 MP | 8,000×6,000 | 2.09 MB | 834.1 MB | 807.8 MB | 113.9 ms | 489.8 ms | 492.6 ms |
| WebP 48 MP (lossy) | 8,000×6,000 | 1.30 MB | 1,202.5 MB | 1,176.4 MB | 678.3 ms | 1,117.6 ms | 1,131.2 ms |
| PNG 48 MP | 8,000×6,000 | 0.17 MB | 832.1 MB | 806.0 MB | 0.1 ms | 453.7 ms | 465.5 ms |
| PNG 48 MP RGBA | 8,000×6,000 | 0.21 MB | 832.1 MB | 805.9 MB | 0.1 ms | 625.6 ms | 631.9 ms |

Additional cases:

| Fixture | File size | Peak process | Decode | Worker total |
| --- | ---: | ---: | ---: | ---: |
| High-detail JPEG 12 MP (2.94 MB) | 2.94 MB | 242.8 MB | 47.9 ms | 263.1 ms |
| High-detail JPEG 48 MP (9.31 MB) | 9.31 MB | 840.9 MB | 179.6 ms | 578.5 ms |
| WebP lossless 12 MP | 3,922 bytes | 334.6 MB | 54.5 ms | 284.1 ms |
| PNG palette 12 MP | 19,487 bytes | 170.0 MB | 0.1 ms | 189.6 ms |
| PNG 16-bit grayscale 12 MP | 31,347 bytes | 193.4 MB | 0.1 ms | 207.0 ms |

Notes:

- Synthetic images compress much smaller than camera photographs. The high-detail 48 MP JPEG was 9.31 MB. The exact compressed ceiling was tested separately with a valid JPEG padded to 50,000,000 bytes:
  - **50,000,000 bytes:** accepted and decoded in 110.5 ms worker total.
  - **50,000,001 bytes:** rejected with `FILE_TOO_LARGE` before decoding.
- Peak memory is driven mainly by pixels and decoder copies, not compressed size. WebP is the heaviest decoder measured: 1.2 GB peak at 48 MP, about 16.8 bytes/pixel incremental for JPEG and about 25 bytes/pixel for WebP at 48 MP.
- PNG lossless encoding is fast to decode for smooth images because the decoder uses fewer image copies in this harness; noisy PNGs were not benchmarked because they would exceed the 50 MB compressed cap at high resolutions.
- 16-bit grayscale PNG and palette PNG were accepted and normalized. Other 16-bit colour combinations and AVIF were not tested; AVIF and HEIC are outside the proposed initial format set.

## Concurrency results

Two batches per row; values are medians/maxima from the corrected sampling pass that measured the full worker process tree.

| Fixture | Workers | Wall time | Sum of worker peaks | Peak sampled tree RSS | Lowest available system RAM |
| --- | ---: | ---: | ---: | ---: | ---: |
| JPEG 12 MP | 1 | 515.5 ms | 240.6 MB | 243.3 MB | 2.71 GB |
| JPEG 12 MP | 2 | 529.7 ms | 481.1 MB | 478.4 MB | 2.49 GB |
| JPEG 12 MP | 4 | 674.3 ms | 962.3 MB | 959.8 MB | 2.05 GB |
| JPEG 24 MP | 1 | 641.7 ms | 426.5 MB | 428.5 MB | 2.51 GB |
| JPEG 24 MP | 2 | 716.3 ms | 853.1 MB | 860.0 MB | 2.11 GB |
| JPEG 24 MP | 4 | 969.2 ms | 1,706.0 MB | 1,673.2 MB | 1.35 GB |
| JPEG 48 MP | 1 | 736.5 ms | 834.0 MB | 837.3 MB | 2.12 GB |
| JPEG 48 MP | 2 | 855.8 ms | 1,668.1 MB | 1,668.2 MB | 1.30 GB |
| JPEG 48 MP | 4 | 1,436.2 ms | 3,336.3 MB | 3,325.3 MB | 0.01 GB |

An earlier exploratory pass on the same laptop, when only about 2.15 GB was available, recorded 0.6 GB available for two concurrent 48 MP workers and 0.0 GB for four. All decodes still succeeded, but the machine was under heavy memory pressure. The evidence supports **one active decoder worker** by default, with queued uploads or a clear busy response rather than parallel high-resolution decoding. No worker pool of four is safe on a 16 GB laptop with other applications open.

## EXIF orientation and metadata results

- **EXIF orientation 1–8:** all 8 passed. Output dimensions and corner-colour mapping matched the expected rotation and mirror result for each value:
  - 1–4 keep 400×300; 5–8 swap to 300×400.
  - All four corner colours moved to the expected corners, including mirrored cases 2, 4, 5 and 7.
- **Invalid orientation:** values 0 and 9 were rejected with `INVALID_ORIENTATION` before decoding.
- **No EXIF orientation:** treated as upright (orientation 1 default); no separate no-EXIF benchmark was needed because the same default path ran for the other fixtures.
- **Metadata stripping:** JPEG, PNG and WebP fixtures contained EXIF camera, artist, model and description tags, GPS tags, XMP, embedded sRGB ICC and PNG text chunks. After normalization, preview files contained only JFIF keys. Raw marker scans found zero residual markers in the preview bytes for all three formats.
- **Original preservation:** every successful run kept the original SHA-256 unchanged. The protected original keeps its metadata; only the derivative and response are stripped.

## Rejection and bomb-protection results

All 19 rejection cases and both signature-trust checks behaved as expected, with empty staging after each case (21 checks in total).

- Empty file, random bytes, GIF, BMP and TIFF: rejected as `EMPTY_FILE` or `UNSUPPORTED_FORMAT`.
- Truncated JPEG, truncated PNG, truncated WebP and a JPEG with a valid header followed by garbage: rejected as `MALFORMED_IMAGE`.
- Animated WebP and animated PNG (APNG): rejected as `MULTI_FRAME_IMAGE`.
- Decompression-bomb headers:
  - 10,000×5,001 (50,010,000 px, just over the 50 MP candidate cap), 10,000×10,000 (100 MP) and 100,000×100,000 (10 GP) PNG headers were rejected as `PIXEL_LIMIT` at header/open time, with no pixel allocation.
- Side limit: a 12,001×100 PNG header was rejected as `DIMENSION_LIMIT`; a 12,000×100 header passed the dimension gate and then failed as malformed because the synthetic header had no image data.
- EXIF orientation 0 and 9: rejected as `INVALID_ORIENTATION`.
- Format mismatch: PNG bytes declared as JPEG and JPEG bytes declared as PNG were rejected as `FORMAT_MISMATCH` before decode.
- Misleading extension: PNG bytes named `.jpg` with declared `image/png`, and JPEG bytes named `.png` with declared `image/jpeg`, were accepted by signature and decoded as PNG/JPEG. This confirms the intended rule: trust the signature and decoder format, never the extension.
- A 48 MP JPEG under a test cap of 20 MP was rejected as `PIXEL_LIMIT`.

## Temporary-file cleanup results

| Scenario | Result | Staging after worker | After supervisor cleanup |
| --- | --- | --- | --- |
| Success | Preview published to target path; `temp_cleaned` true | Empty | Not needed |
| Decode failure (truncated PNG) | Rejected; no preview | Empty | Not needed |
| Pixel limit (48 MP over 20 MP cap) | Rejected; no preview | Empty | Not needed |
| Timeout (worker hangs after decode; parent kills at 1.5 s) | `TIMEOUT`; no preview | One orphan job directory | Empty |
| Hard crash after preview write, before atomic publish (`exit 77`) | No output; no preview published | One job directory with `preview.jpg` | Empty |

The worker cleans its job directory in `finally` on normal exit. It cannot clean up after a kill or hard crash. Production must use a parent-owned staging root, a bounded supervisor that kills timed-out workers, and a cleanup/sweeper step for abandoned job directories. Preview publication must happen only after validation by atomic rename of a completed file.

## HEIC assessment (deferred)

- Pillow 13.0.0 registers only `.avif` among modern HEIF-family formats. It has no `.heic` or `.heif` opener.
- The installed Next.js `sharp` build reports libheif 1.23.7, but its `heif` input lists only the `.avif` file suffix, so it does not provide a ready HEIC path either.
- A safe HEIC path needs a separate Python decoder package and its native HEIF/HEVC libraries. That adds licence review, patch/update responsibility, multi-image and auxiliary-image handling, and separate memory/time benchmarks.
- **Recommendation:** defer HEIC. Reject HEIC explicitly with an unsupported-format error until the owner approves a specific decoder, licence and limits. This keeps the first upload slice limited to JPEG, PNG and WebP.

## Proposed ADR-014 acceptance criteria (awaiting owner approval)

ADR-014 stays PENDING until the owner accepts or changes these criteria. After approval, implement and test them before enabling any upload route or UI.

1. **Formats:** accept JPEG, PNG and WebP only. Reject other formats and HEIC with a clear error. Check file signature, decoder format and declared media type all agree; never trust the file extension.
2. **Streamed compressed limit:** count bytes while receiving; stop at 50,000,000 bytes and reject the next byte with the contract's size-limit error. Do not buffer the whole request body. The test harness buffered input only for measurement.
3. **Header bounds before allocation:** require width and height greater than 1, width and height at most 12,000, total pixels at most 50,000,000, and estimated decoded bytes at most 200,000,000 before decoding. Set `Image.MAX_IMAGE_PIXELS` to 50,000,000 and fail on `DecompressionBombWarning`.
4. **Worker isolation and timeout:** decode in a separate resource-bounded worker process. Use a proposed 1,536 MiB worker memory ceiling and a 15 s parent timeout; kill the worker on timeout. The production mechanism for enforcing the memory ceiling on Windows and Linux must be added and tested. A safety check against available system memory before spawning is recommended; if the budget cannot be met, queue or return a clear busy error.
5. **Concurrency:** allow one active decoder worker at a time by default. Queue a bounded number of jobs or return a busy error. Do not run parallel high-resolution decodes on a 16 GB laptop; four concurrent 48 MP decodes used about 3.3 GB and left 0.01 GB available.
6. **Orientation:** treat absent EXIF orientation as upright; accept only values 1–8; apply orientation once to the derivative and reject invalid values. Verify all 8 orientations and both output sizes.
7. **Metadata privacy:** keep raw originals immutable and private; verify SHA-256 before use. Strip EXIF/GPS/XMP/ICC/text and embedded previews from all derivatives and API responses. Never serve the original bytes through an untrusted response path, and log no metadata or paths.
8. **Malformed and multi-frame rejection:** reject truncated, corrupt and unsupported data, animated WebP/APNG and multi-frame inputs. Treat decoder warnings as failures. Publish no preview on any failure.
9. **Atomic publication and cleanup:** stage each upload in a private per-job directory; validate fully; write the derivative to a temporary file and publish by atomic rename. On rejection, timeout, crash or cancellation, the parent removes the staging directory and no room record or partial file survives. Test supervisor cleanup after timeout and hard crash.
10. **Verification before enabling uploads:** add automated tests for exact boundaries (50,000,000 vs 50,000,001 bytes, 50,000,000 pixels, 12,000 vs 12,001 side, 200,000,000 decoded bytes), bombs, spoofing, all EXIF orientations, metadata removal, 16-bit/palette/alpha modes, timeout, cancellation, crash cleanup, cross-account denial and concurrency. Repeat the benchmarks on the final pinned decoder before release.
11. **HEIC:** remain unsupported and explicitly rejected until a separate owner-approved decoder decision, licence review and benchmark.
12. **Approval gate:** ADR-014 stays PENDING; no upload route, BFF route, UI control or upload flag is enabled until the owner approves the formats, dependency, budgets and criteria and Stages B, C and D pass their verification.

## Limitations and open items

- Measurements used synthetic images and one Windows laptop with only 2.15–3.26 GB of available RAM during the runs. Timings and available memory will vary with background load.
- HEIC, AVIF and invalid multi-frame edge combinations beyond animated WebP/APNG were not measured; all are proposed for rejection.
- The benchmark worker measured peak memory but did not enforce an OS memory cap. The 1,536 MiB ceiling and 15 s timeout are proposed limits for the production implementation to enforce and test.
- The disposable benchmark scripts and raw JSON are under ignored `tmp/phase03d-bench/` (`results.json`, `results-extra.json`). They are not committed and have not changed project dependencies.
- No production upload code, contract version change, database migration, BFF route or UI work was started. PB-02 remains CLOSED, PB-13 remains OPEN and ADR-014 remains PENDING.

## Final verification (Stage B) — 29 December 2026

**Result: PASS for the mandatory criteria on Windows and Linux. Windows enforcement was measured natively; Linux enforcement was verified locally in WSL Ubuntu 24.04 (CPython 3.11.18, hash-verified Linux locks, `RLIMIT_AS` guard, full backend suite and measured worker runs). Native GitHub Actions Linux CI must still confirm the committed gates before release.** ADR-014 is updated to ACCEPTED in `ARCHITECTURE_DECISIONS.md`.

### Approved limits (owner decision, 29 December 2026)

| Limit | Approved value | Final verification |
| --- | --- | --- |
| Formats | JPEG, PNG and WebP | Signature, decoder format and declared media type must agree. TIFF, GIF, BMP, HEIC and other formats are rejected with `UNSUPPORTED_IMAGE` or multipart `UNSUPPORTED_MEDIA_TYPE`. |
| HEIC and animated images | Explicitly unsupported | HEIC has no decoder; animated WebP and APNG are rejected before decode as `MULTI_FRAME_IMAGE`. |
| Compressed file size | 50,000,000 bytes | Streaming multipart test accepts exactly 50,000,000 bytes and rejects 50,000,001 with 413 `FILE_TOO_LARGE`; multipart overhead (max 1,048,576 bytes) is counted separately. Unrestricted uploads are not buffered in memory. |
| Maximum side | 8,000 px | 8,000×3,000 high-detail JPEG accepted; 8,001×100 header rejected as `DIMENSION_LIMIT`. |
| Maximum total pixels | 24,000,000 px | 6,000×4,000 accepted; 6,000×4,001 and 7,000×7,000 headers rejected as `PIXEL_LIMIT` before allocation. |
| Maximum estimated RGBA decoded bytes | 96,000,000 bytes | Estimate is `width × height × 4` for every source mode. 6,000×4,000 accepted at exactly 96,000,000 estimated RGBA bytes; a 24×10 probe under a 96,000,000 − 1 cap is rejected as `DECODED_BYTES_LIMIT`; 1 px minimum dimensions rejected. |
| Worker memory ceiling | 1,024 MiB | Enforced by OS control inside the worker before Pillow import: Win32 Job Object on Windows, `RLIMIT_AS` on Linux. A 128 MiB guard probe blocked a 300 MiB allocation with `MemoryError`. Missing or unsupported controls fail closed. |
| Maximum decoder wall-clock duration | 15 seconds | Parent supervisor kills the worker process tree and returns `INVALID_IMAGE`; timeout and hard-crash cleanup verified with synthetic runners. |
| Active decoders and busy behaviour | One active decoder; immediate recoverable busy response, no queue | Second concurrent upload gets 503 `SERVICE_UNAVAILABLE` with `Retry-After: 1` while the first holds the slot; slot is released after cleanup. |
| Available-memory headroom | 1,536 MiB before staging (worker ceiling + 512 MiB) | Windows `GlobalMemoryStatusEx` or Linux `/proc/meminfo` `MemAvailable`; low or unreadable memory fails with recoverable 503. |
| Preview long edge | 1,600 px | Worker saves a metadata-free JPEG preview with both sides at most 1,600 px. |
| Decoder dependency | Pillow 13.0.0 | Pinned in `backend/requirements.in`, `backend/requirements.lock` (Windows SHA-256 `d7710eb676e9bb68965cb045be0d333b4c0d7f9dfbaa7fbf121385b1588683d3`) and `backend/requirements-linux.lock` (Linux SHA-256 `a625df9a2a5597fa5e5266e01aefc82604bb85d291e3547981e863560d75da6c`). `pip check` passes. |

### OS guard and resource verification

- **Windows enforcement:** `backend/app/images/resources.py` creates a Job Object with `JOB_OBJECT_LIMIT_PROCESS_MEMORY` and `JOB_OBJECT_LIMIT_JOB_MEMORY` at 1,024 MiB and `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`, assigns the worker before Pillow is imported, and fails closed when the API is unavailable. Test `test_os_memory_guard_blocks_allocation_above_limit` runs a child with a 128 MiB guard and confirms a 300 MiB `bytearray` raises `MemoryError`.
- **Linux enforcement (verified in WSL Ubuntu 24.04):** the same guard applies `RLIMIT_AS` with the 1,024 MiB ceiling and raises `MemoryGuardError` if the limit cannot be set. On 29 December 2026 a Linux virtual environment was created with CPython 3.11.18 and `backend/requirements-dev-linux.lock` using `--only-binary=:all: --require-hashes`; `pip check` passed. The full backend suite in WSL passed `339 passed, 2 skipped` (Windows junction tests skipped on Linux), including the `RLIMIT_AS` allocation-denial probe (`128 MiB` guard blocks a `300 MiB` allocation), all upload API tests under the production worker and all Linux available-memory probes (`/proc/meminfo`). GitHub Actions native Linux CI remains the release gate.
- **Timeout and crash:** `supervisor.py` starts the worker in its own process group/session, reads bounded JSON output and kills the worker tree at the timeout. Tests confirm a sleeping worker is killed near the timeout with `WorkerTimeout`, and an `os._exit(77)` crash raises `WorkerFailed`.
- **Cleanup:** staging lives under `storage/projects/{projectId}/tmp/{32hex}` and is owned by the parent. The worker writes only the preview inside staging. Success, rejection, timeout, crash, storage failure, database failure and startup/restart sweeps remove staging and unpublished objects. Tests assert empty staging after each case and remove published originals/working objects if the DB transaction fails.

### Measured production-worker results (Windows, 29 December 2026)

Environment: Windows 11, AMD Ryzen 5 5600H, 15.34 GB RAM, Python 3.11.9 worker in `.venv`, Pillow 13.0.0. Two fresh production-worker runs per accepted fixture; values are medians except worker time is the slowest run. The harness sampled the worker process tree RSS every 20 ms. Synthetic fixtures under ignored `tmp/phase03d-bench/verify-fixtures/`; no customer data. The estimate is RGBA bytes (`width × height × 4`) for every source mode, so every 24 MP fixture reports 96,000,000 bytes.

| Fixture | Dimensions | File size | Wall time (median) | Sampled peak RSS (median) | Worker time (max) | Estimated RGBA bytes |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| JPEG 24 MP | 6,000×4,000 | 0.43 MB | 610 ms | 427.3 MB | 419 ms | 96,000,000 |
| PNG 24 MP | 6,000×4,000 | 0.08 MB | 597 ms | 427.2 MB | 419 ms | 96,000,000 |
| WebP 24 MP | 6,000×4,000 | 0.08 MB | 818 ms | 609.6 MB | 668 ms | 96,000,000 |
| PNG 24 MP RGBA | 6,000×4,000 | 0.10 MB | 696 ms | 424.5 MB | 515 ms | 96,000,000 |
| High-detail JPEG 24 MP | 6,000×4,000 | 10.57 MB | 723 ms | 424.2 MB | 545 ms | 96,000,000 |
| High-detail JPEG boundary | 8,000×3,000 | 9.68 MB | 553 ms | 429.1 MB | 384 ms | 96,000,000 |

All accepted runs kept the original SHA-256 unchanged, produced previews with the expected oriented dimensions and metadata-free JPEG info keys, and measured peak RSS at most 609.6 MB against the 1,024 MiB OS ceiling. The slowest measured worker finished in 668 ms against the 15 s timeout. Stage A measured higher 48 MP WebP memory, but 48 MP exceeds the approved 24,000,000-pixel limit and is rejected at header time under this decision.

Linux measured production-worker results in WSL Ubuntu 24.04 (CPython 3.11.18, Pillow 13.0.0, 7.6 GB RAM, `RLIMIT_AS` 1,024 MiB, `/usr/bin/time -v` max RSS): WebP 24 MP 6,000×4,000 — 1.67 s wall, 607.0 MiB max RSS, 1,520 ms worker elapsed, accepted; PNG 24 MP RGBA 6,000×4,000 — 1.44 s wall, 423.5 MiB max RSS, 1,296 ms worker elapsed, accepted; high-detail JPEG boundary 8,000×3,000 — 1.28 s wall, 428.0 MiB max RSS, 1,134 ms worker elapsed, accepted. All stayed below the 1,024 MiB virtual-memory guard and the 15 s timeout.

Rejected headers under the production worker: `8001×100` → `DIMENSION_LIMIT`; `6000×4001` → `PIXEL_LIMIT`; `7000×7000` → `PIXEL_LIMIT`; `1×100` → `INVALID_DIMENSIONS`. The automated API suite also verifies 50,000,000 vs 50,000,001 bytes, `8000×3000` accepted, `6000×4000` RGBA accepted, all eight EXIF orientations and mirroring, alpha flattening on warm ivory `#f8f3ea`, CMYK conversion, sRGB ICC normalization, PNG text/EXIF stripping, WebP/JPEG metadata stripping, EXIF/XMP/ICC marker absence in preview bytes, decompression bombs, animated WebP, spoofed types, busy refusal, unavailable memory, timeout/crash cleanup, restart staging sweep, database-failure compensation, cross-owner denial and response shape.

### Dependency vulnerability note

Pillow 13.0.0 has OSV advisory **GHSA-rr9w-vmjp-9cg9 / CVE-2026-137940** (moderate): ImageMath divide/modulo on crafted mode-I TIFF. No fixed release existed as of 29 December 2026. Application mitigation: no `ImageMath` usage anywhere in `backend/app` (tested), and TIFF is rejected before decode because only JPEG/PNG/WebP signatures are accepted. `osv-scanner.toml` records one exception limited to this advisory with `effectiveUntil = 2027-03-31` and a reason. Local OSV-Scanner 2.8.1 scan of 34 Python pins and 325 npm packages reported **one unsuppressed medium advisory** (this Pillow entry, CVSS 5.7, no fixed version) before applying the config; with `--config osv-scanner.toml` it reported **one suppressed advisory** (GHSA-rr9w-vmjp-9cg9 and one alias) and `No issues found`, with no other vulnerabilities. The exception file previously had the wrong hidden name and deprecated `ignoreUntil` key, so the scan could not apply it; that was corrected and CI now passes `--config osv-scanner.toml`. This is a documented residual dependency risk; it does not change the accepted decode limits but must be revisited for production use.

### Limitations

- Linux `RLIMIT_AS` enforcement, `/proc/meminfo` headroom and representative benchmark runs were verified locally in WSL Ubuntu 24.04, not on a native GitHub Actions Linux runner. Native Linux CI must confirm the committed gates before release.
- Measurements use synthetic images on one Windows laptop and WSL on the same host; real phone photographs will vary in compressed size but cannot exceed the pixel/side limits.
- PB-13 retention, encryption and durable deletion remain OPEN. Uploads are for local development and controlled testing only. Originals keep their metadata in private storage; only the working preview and response are stripped.
- The owner has not yet run the live UI upload and preview check; see [Phase 03D live room upload check](PHASE_03D_LIVE_ROOM_UPLOAD_CHECK.md).

## Stage A owner decisions requested (resolved 29 December 2026)

1. Approve or change the initial format set: **JPEG, PNG and WebP**, with HEIC deferred and rejected.
2. Approve adding pinned **Pillow 13.0.0** to the backend runtime lockfile, and approve a small memory-observation dependency only if needed for the worker guard.
3. Approve or adjust the proposed limits: **50,000,000-byte compressed cap; 12,000 px side; 50,000,000 pixels; 200,000,000 estimated decoded bytes; 1,536 MiB worker ceiling; 15 s timeout; one active decoder worker**.
4. Confirm the waiting behaviour for concurrent uploads: bounded queue or immediate busy error.
5. Confirm interim PB-13 handling for uploads while durable purge remains OPEN.
6. Approve Stage B/C implementation only after these limits are accepted.
