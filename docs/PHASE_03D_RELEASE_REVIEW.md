# Phase 03D release review

**Date:** 31 December 2026
**Branch:** `feature/phase-03d-room-photographs` (uncommitted Phase 03D work on top of `af1c77c`)
**Status:** OWNER LIVE VERIFICATION PASS — **COMMIT AND PUSH APPROVED 31 DECEMBER 2026; PR CI PENDING**. No merge, deployment or production change was done. Local automated gates passed; native Windows/Linux CI, OSV confirmation on the committed branch and separate merge approval remain open.

This review prepares the Phase 03D release decision for room photograph upload and authenticated preview. It separates owner-confirmed live results from automated tests and records only observed or reported results.

## 1. Owner-observed live room upload checklist

Reviewed file: [Phase 03D live room upload check](PHASE_03D_LIVE_ROOM_UPLOAD_CHECK.md).

- The checklist has 16 owner-operated checks. The owner completed the remaining actions and reported **R1 PASS, R2 PASS and R3 PASS** on 31 December 2026.
- **R1 (owner-confirmed PASS):** four Account A room photographs persisted after reload. Room previews worked after reload. No tokens or private storage paths were visible in the rendered page or page HTML. Preview GET returned HTTP `200` and `image/jpeg`. Observed headers: `Cache-Control: private, no-store`, `Pragma: no-cache`, `Expires: 0`, `Vary` includes `Cookie`, `X-Content-Type-Options: nosniff`, and `Access-Control-Allow-Origin` absent.
- **R2 (owner-confirmed PASS):** Account B could not access Account A's projects. Unauthorized preview access was rejected. Account B uploaded `room-png.png`; the actual room name was `png`. Preview and sign-out isolation checks passed.
- **R3 (owner-confirmed PASS):** observed messages were `Enter a room name.`, `Choose a photograph to upload.`, `Animated and multi-frame images are not supported.`, and `Choose a JPEG, PNG or WebP image. HEIC and animated images are not supported.`
- **Stored evidence reviewed:** `tmp/phase03d-live.db` contains the live Account A project `Phase 03D check A` and four ready rooms (`Reading corner`, `Kitchen light`, `Study shelf`, `Rotated sample`, created 29 December 2026 06:05–06:10 UTC). After R2, `tmp/phase03d-live-storage` contains six originals and six working previews across two disposable projects, and both project `tmp` staging folders are empty after server stop. `docs/screenshots/phase-03d/room-photographs-{desktop,tablet,mobile}.png` are synthetic Playwright screenshots and are not counted as live owner results.
- **Conclusion:** the live room upload and preview check is **PASS** (owner-confirmed for R1–R3 and stored evidence for the earlier checks). Owner-confirmed results are kept separate from automated tests. No account email, account ID, token, credential, customer image or private path is recorded here.

## 2. Automated and engineering evidence

| Area | Result | Source |
| --- | --- | --- |
| Backend pytest | **347 passed, 2 skipped** | Assistant rerun on 31 December 2026; matches recorded Windows/WSL results |
| Frontend ESLint | **Passed** | Assistant rerun on 31 December 2026 |
| Frontend TypeScript (`tsc --noEmit`) | **Passed** | Assistant rerun on 31 December 2026 |
| Frontend Vitest | **13 files, 188 tests passed** | Assistant rerun on 31 December 2026 |
| Frontend production build | **Passed** | Assistant rerun on 31 December 2026 |
| Playwright | **28/28 passed** | Owner-reported on 31 December 2026 (not rerun by the assistant) |
| Total automated tests | **563 passed, 0 failed** (347 + 2 skipped backend, 188 Vitest, 28 Playwright; owner count) | Owner-reported summary plus assistant local reruns |
| Local backend check | `tmp/phase03d-live.db` at Alembic head `0002_room_photographs`; `/health` returned `200 {"status":"ok"}`; BFF `/api/connection` returned `200 {"connected":true}` | Assistant observed on 31 December 2026 before stopping test servers |
| ADR-014 decoding limits | Approved JPEG/PNG/WebP limits; unsupported HEIC/animated; 50,000,000 bytes; 8,000 px side; 24,000,000 px; 96,000,000 estimated RGBA bytes; 1,024 MiB worker guard; 15 s timeout; one active decoder; 1,536 MiB headroom; 1,600 px preview | ADR-014 ACCEPTED; evidence in `docs/PHASE_03D_ADR014_DECODER_EVIDENCE.md` |
| Room contract | Room 2.2.0 upload and preview; legacy upload 2.1.0 compatibility; owner-scoped preview; hash verification; metadata-free JPEG; no-store headers | Implemented and covered by backend/frontend tests |
| Dependency scan | OSV-Scanner 2.8.1 found only the Pillow advisory `GHSA-rr9w-vmjp-9cg9`, suppressed by the exact time-limited exception in `osv-scanner.toml` (`effectiveUntil = 2027-03-31`) | Prior local scan; rerun on the committed branch in PR CI |
| Native Linux CI | **Pending** for this committed branch | Must confirm backend/frontend gates, `RLIMIT_AS` path and OSV in PR CI |

## 3. Open release blockers

1. **Native Windows/Linux CI and OSV confirmation** — the branch is uncommitted; PR CI must pass on the committed work before merge approval.
2. **Separate merge approval** — commit and push approval does not approve merge, deployment or production use.
3. **PB-13 remains OPEN** — retention, deletion and encryption controls are not approved. Room deletion is soft delete and uploaded files remain until durable purge work exists. Uploads stay local development / controlled testing only.
4. **Pillow advisory** — `GHSA-rr9w-vmjp-9cg9` remains a documented, time-limited residual risk (`effectiveUntil = 2027-03-31`) in `osv-scanner.toml`. Mitigation is no `ImageMath` usage and TIFF rejection before decode. The exception must stay unchanged.
5. **Working-tree separation** — Phase 03E experimental files, Phase 03E edits inside shared docs and unrelated landing/editor-planning changes stay unstaged and are preserved in the working tree outside the Phase 03D commits.

## 4. Release review conclusion

- **Local and owner live verification:** SATISFIED — owner-confirmed R1–R3 PASS; all 16 live checks supported; local regression gates passed.
- **Release decision:** **LOCAL VERIFICATION PASS; COMMIT AND PUSH APPROVED.** Merge and release are **NOT APPROVED** until native CI, OSV and separate owner merge approval complete.
- **Required next actions:**
  1. Commit and push only the Phase 03D change set on `feature/phase-03d-room-photographs`, then open the PR to `main`.
  2. Confirm native Windows and Linux backend/frontend jobs and the OSV job pass on the PR.
  3. Stop for separate explicit owner approval before merge. Do not deploy.
- **Preserved:** PB-02 CLOSED; PB-13 OPEN; ADR-014 ACCEPTED; ADR-023 and ADR-024 accepted for implementation planning; Pillow exception unchanged; no production change, commit, push, merge or deploy yet.

## 5. Phase 03D commit and PR plan (approved 31 December 2026; merge not approved)

### 5.1 Files excluded from the Phase 03D commit

- **Phase 03E experimental docs and scripts:** `docs/PHASE_03E_*`, `docs/PROPOSED_*`, `scripts/prepare_catalogue_assets.py`, `scripts/prepare_paint_swatches.py`, `scripts/mirage_eval.py`, `scripts/sam2_*.py`, `scripts/wall_colour_poc.py`.
- **Phase 03E edits inside shared files:** ADR-022/023/024 and Phase 03E experimental notes in `docs/ARCHITECTURE_DECISIONS.md`; `docs/DATA_CONTRACTS.md` §12 and the Phase 03E contract-version rows (Room 2.3.0, Catalogue 2.1.0, Segmentation 2.1.0, Variant 2.1.0); the Phase 03E catalogue/ADR paragraph in `README.md`. Those hunks stay in the working tree for the later Phase 03E commit.
- **Unrelated landing/style/planning changes:** the landing-page refresh (`frontend/src/components/landing/landing-page.tsx`, `frontend/src/components/header.tsx`, `frontend/src/components/auth/auth-shell.tsx`, related atelier CSS in `frontend/src/app/globals.css`, `frontend/e2e/shell.spec.ts`, `frontend/tests/components/shell.test.tsx`) and `DESIGN.md` §11 future-editor planning. Leave these uncommitted unless the owner explicitly includes them.
- **Never stage:** `datasets/`, `tmp/`, `/storage/`, `.venv/`, `frontend/.env.local`, any `.env*` except `.env.example`, SQLite databases, model weights (`*.pt`, `*.pth`, `*.safetensors`, `*.onnx`, etc.), logs, credentials, customer photographs or real account identifiers. `storage/catalogue/interiorlens/` prepared assets stay gitignored.

**Mixed-file handling:** for shared files with both Phase 03D and excluded hunks (`README.md`, `docs/ARCHITECTURE_DECISIONS.md`, `docs/DATA_CONTRACTS.md`, `DESIGN.md`, `frontend/src/app/globals.css`, and the shared shell tests if they are not included), save a backup patch in ignored `tmp/` first, stage only Phase 03D hunks, and verify the remaining Phase 03E/unrelated edits stay unstaged after the commit.

### 5.2 Phase 03D staging list after approval

- **Backend:** modified `backend/app/api.py`, `backend/app/authz/access.py`, `backend/app/db/models.py`, `backend/app/main.py`, `backend/app/projects_api.py`, `backend/app/schemas.py`, `backend/app/storage/service.py`; new `backend/app/rooms_api.py`, `backend/app/images/`, `backend/migrations/versions/0002_room_photographs.py`; tests `backend/tests/security/test_decoder.py`, `test_room_preview_api.py`, `test_room_upload_api.py`, modified test files; `backend/requirements.in`, `requirements.lock`, `requirements-linux.lock`.
- **Frontend (Phase 03D only):** `frontend/next.config.ts`, `frontend/tsconfig.json`, `frontend/src/app/workspace/page.tsx`, `frontend/src/components/projects/project-dashboard.tsx`, Phase 03D hunks in `frontend/src/app/globals.css`; new `frontend/src/app/api/projects/[projectId]/rooms/`, `frontend/src/lib/rooms/`; `frontend/e2e/room-photographs.spec.ts`; `frontend/tests/components/dashboard.test.tsx`, `frontend/tests/unit/rooms-routes.test.ts`.
- **Repository/tooling:** `.github/workflows/ci.yml`, `.gitignore`, `osv-scanner.toml`, `scripts/create_room_upload_samples.py`.
- **Docs:** Phase 03D portions of `README.md`, `DESIGN.md`, `docs/ARCHITECTURE_DECISIONS.md`, `docs/DATA_CONTRACTS.md`, `docs/PRODUCT_REQUIREMENTS.md`, `docs/SECURITY_AND_DATA_ISOLATION.md`, `docs/SYSTEM_ARCHITECTURE.md`, `docs/TESTING_STRATEGY.md`, `docs/PHASE_03C_LIVE_DASHBOARD_CHECK.md`, `docs/PHASE_03D_ROOM_UPLOAD_PREPARATION.md`; new `docs/PHASE_03D_ADR014_DECODER_EVIDENCE.md`, `docs/PHASE_03D_LIVE_ROOM_UPLOAD_CHECK.md`, `docs/PHASE_03D_RELEASE_REVIEW.md`, and the three synthetic screenshots in `docs/screenshots/phase-03d/`.

### 5.3 Security inspection before commit

1. Run `git diff --cached --check` and `git status --short`; confirm no excluded file is staged.
2. Scan staged file names and diff for secrets/tokens/emails, database files, model weights, dataset archives, private storage and absolute paths. Keep scan output free of real values.
3. Confirm `datasets/`, `tmp/`, `/storage/`, `.venv/`, `frontend/.env.local` and databases remain ignored with `git check-ignore -v`.
4. Confirm the three screenshots contain only synthetic demo data and have no unsafe metadata.
5. Confirm `osv-scanner.toml` still contains only the exact `GHSA-rr9w-vmjp-9cg9` exception with `effectiveUntil = 2027-03-31`.

### 5.4 Commit and PR sequence

1. Commit 1: `feat(rooms): add secure room photograph upload and preview` — backend, migration, BFF, frontend room UI, tests, dependencies, CI/OSV config.
2. Commit 2: `docs(phase-03d): record verification evidence and release review` — Phase 03D docs, checklists, release review, synthetic screenshots and shared Phase 03D documentation hunks.
3. Push only `feature/phase-03d-room-photographs` after owner approval. No direct push to `main`.
4. Open a PR to `main`. Required checks: Backend quality gates (Windows), Backend quality gates (Linux), Frontend quality gates (Windows), Frontend quality gates (Linux), OSV dependency scan.
5. Review the PR diff and wait for green checks. Stop for separate owner approval before merge. Do not deploy; keep PB-13 OPEN.
