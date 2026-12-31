# Phase 03C live dashboard check (owner-operated)

**Status:** PASS — owner-confirmed live verification on 28 December 2026. All 12 checks passed. Only observed results belong in this record; do not mark a step passed from synthetic tests.

**Scope:** real Supabase accounts with the local Next.js project studio. The BFF target is still the local-only literal `http://127.0.0.1:8000`; this check does not approve a production configuration.

## Before you start

1. Use two disposable Supabase accounts, **Account A** and **Account B**, with confirmed email addresses. Do not use customer data.
2. Confirm `frontend/.env.local` contains `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for the Supabase project.
3. Run the backend from the project root with the matching Supabase settings and a local database:

   ```powershell
   $env:INTERIORLENS_AUTH_PROVIDER = 'supabase'
   $env:SUPABASE_URL = '<same project URL>'
   $env:SUPABASE_JWT_ISSUER = '<same project URL>/auth/v1'
   $env:SUPABASE_JWT_AUDIENCE = 'authenticated'
   .\.venv\Scripts\python.exe -m alembic -c backend/alembic.ini upgrade head
   .\.venv\Scripts\python.exe -B -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --no-access-log --no-proxy-headers
   ```

4. In another terminal, from `frontend`, run `npm.cmd run build` and `npm.cmd run start`. Open `http://127.0.0.1:3000`.
5. Keep both servers loopback-only. Do not commit `.env.local`. Stop both servers when the check ends.

## Manual checks

Use normal browser windows or private windows so the two accounts never share a session.

The owner confirmed all 12 checks passed on 28 December 2026. The original draft combined Account B isolation and Account B creation/reload in one step. That step is split into checks 8 and 9 so each result has its own row. All 12 actions are covered by the owner's confirmation.

| # | Action | Expected result | Actual result |
| --- | --- | --- | --- |
| 1 | Sign in as Account A and open `/workspace`. | The project studio loads. No access token or refresh token appears on the page. Room upload is described as not enabled. | PASS — owner-confirmed |
| 2 | Create a project named `Phase 03C check A` with a short description. | A success notice appears, the card is listed, and the project detail panel opens. | PASS — owner-confirmed |
| 3 | Create a second project named `Phase 03C check A2`. | Both projects are listed with active status and zero rooms. | PASS — owner-confirmed |
| 4 | Reload the page. | Both projects remain after reload. | PASS — owner-confirmed |
| 5 | Edit `Phase 03C check A`: rename it to `Phase 03C check A revised`, change the description, and set status to `Archived`. Save. | The saved notice appears, the detail heading and status pill update, and the card shows archived status. Reload and confirm the changes persist. | PASS — owner-confirmed |
| 6 | Search for `revised`. | Only the archived renamed project remains in the list. Clear the search. | PASS — owner-confirmed |
| 7 | Filter status to `Archived`. | The archived project is listed and the active project is hidden. Reset the filter to `All projects`. | PASS — owner-confirmed |
| 8 | Sign in as Account B in a separate browser context and open `/workspace`. | Account B sees only Account B's projects. Account A's projects are absent from the list. | PASS — owner-confirmed |
| 9 | As Account B, create `Phase 03C check B`. | The project is listed and persists after reload. | PASS — owner-confirmed |
| 10 | Return to Account A and reload. | Account A still sees the two Account A projects and does not see `Phase 03C check B`. | PASS — owner-confirmed |
| 11 | As Account A, open `Phase 03C check A2`, choose Delete project, and confirm. | The project disappears from the list and reads as absent after reload. Account B's project is unchanged. | PASS — owner-confirmed |
| 12 | Sign out of both accounts. | Both sessions end and `/workspace` redirects to sign-in. | PASS — owner-confirmed |

**Optional API cross-account check:** run `scripts/live_projects_check.py` against the same local backend and disposable accounts. It checks create, read, update, delete and cross-account denial at the Project API 3.0.0 level.

**Cleanup note:** project deletion is a soft delete. Rows stay in the local database until the future retention and purge work under PB-13. Use a disposable local database for this check and remove only that disposable file when finished.

## Result record

- **Date run:** 28 December 2026
- **Tester:** Owner (owner-operated)
- **Overall result:** PASS — all 12 owner-confirmed checks passed
- **Notes / failures:** No failures reported. The assistant did not repeat or observe this live check. The owner confirmed the result. No real account email, account ID, token, password or credential is recorded in this document.

## Asset privacy review

- On 28 December 2026, all committed screenshots and the motion video were reviewed for personal information.
- The dashboard screenshots show only the synthetic test identity `owner@example.test` and the deterministic test UUID `3f0c2a9e-8b1d-4c7a-9e2f-1a2b3c4d5e6f`, both from the test fixtures. They are not real account data.
- The landing screenshots and video show only public landing-page content. PNG files have no text metadata chunks. The WebM file has only creation-time and encoder tags.
- No real emails, account IDs, tokens, credentials or other personal information were found. No committed asset needed replacement or redaction.

**Historical Phase 03C result (28 December 2026):** PB-02 remains CLOSED; PB-13 remains OPEN. At that date ADR-014 was PENDING and room photograph upload was disabled. Phase 03D later accepted ADR-014 under revised limits and enabled controlled local upload; see [Phase 03D live room upload check](PHASE_03D_LIVE_ROOM_UPLOAD_CHECK.md).
