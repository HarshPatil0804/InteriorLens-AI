# Phase 03C live dashboard check (owner-operated)

**Status:** prepared on 28 December 2026. **Not run yet.** Only record results that you actually observe. Do not mark a step passed from synthetic tests.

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

| # | Action | Expected result | Actual result |
| --- | --- | --- | --- |
| 1 | Sign in as Account A and open `/workspace`. | The project studio loads. No access token or refresh token appears on the page. Room upload is described as not enabled. | |
| 2 | Create a project named `Phase 03C check A` with a short description. | A success notice appears, the card is listed, and the project detail panel opens. | |
| 3 | Create a second project named `Phase 03C check A2`. | Both projects are listed with active status and zero rooms. | |
| 4 | Reload the page. | Both projects remain after reload. | |
| 5 | Edit `Phase 03C check A`: rename it to `Phase 03C check A revised`, change the description, and set status to `Archived`. Save. | The saved notice appears, the detail heading and status pill update, and the card shows archived status. Reload and confirm the changes persist. | |
| 6 | Search for `revised`. | Only the archived renamed project remains in the list. Clear the search. | |
| 7 | Filter status to `Archived`. | The archived project is listed and the active project is hidden. Reset the filter to `All projects`. | |
| 8 | Sign in as Account B in a separate browser context and open `/workspace`. | Account B sees only Account B's projects. Account A's projects are absent from the list. Account B creates `Phase 03C check B` and sees it persist after reload. | |
| 9 | Return to Account A and reload. | Account A still sees the two Account A projects and does not see `Phase 03C check B`. | |
| 10 | As Account A, open `Phase 03C check A2`, choose Delete project, and confirm. | The project disappears from the list and reads as absent after reload. Account B's project is unchanged. | |
| 11 | Sign out of both accounts. | Both sessions end and `/workspace` redirects to sign-in. | |

**Optional API cross-account check:** run `scripts/live_projects_check.py` against the same local backend and disposable accounts. It checks create, read, update, delete and cross-account denial at the Project API 3.0.0 level.

**Cleanup note:** project deletion is a soft delete. Rows stay in the local database until the future retention and purge work under PB-13. Use a disposable local database for this check and remove only that disposable file when finished.

## Result record

- **Date run:** Not run
- **Tester:** Not run
- **Overall result:** Not run — pending owner live verification
- **Notes / failures:** None recorded yet. Record only observed results in the table above; do not copy synthetic test results here.

PB-02 remains CLOSED. PB-13 remains OPEN. Room photograph upload remains disabled while the ADR-014 decoder budgets are PENDING.
