# Step 18, part 1: logout after 6 minutes of inactivity

Built 2026-12-17 at the owner's request. It replaces the old fixed 30-minute session clock.

## What the user sees
1. **Nothing for the first 5 idle minutes.** There is no clock in the top bar while someone is working or has only just stopped.
2. **A 1:00 countdown in the last minute** (top right, where the old clock was). Any activity (mouse, key, touch, scroll) hides it and starts the 6 minutes again.
3. **At 0:00 the person is logged out of Knight Hawk only.** Other websites and other browser windows stay as they are. A tab of Knight Hawk that is open in another window is logged out too.

## What counts as activity
- Using Knight Hawk in any tab. The time of the last activity is kept in the browser (`localStorage`, key `case-search.last-activity`), so **all tabs share one clock**.
- **A running upload** (a file, a CDR or IPDR import) keeps the session alive until it is finished.
- **The CDR and IPDR screens** (they are shown inside Knight Hawk) count like the rest of the application.
- **Working in another tab or program of the computer.** Chrome and Edge can tell whether the person is using the device at all (the Idle Detection API). The browser asks once for the permission "Know when you're actively using your device". If it is allowed, using any other tab or program counts as activity, and only 6 minutes of no use of the device at all logs the person out. If it is refused, or the browser does not offer it (Firefox, Safari), only activity inside Knight Hawk counts.

## How it works (files)
| File | What it does |
|---|---|
| `frontend/src/auth/idle.ts` (new) | the shared activity time, the upload guard, the listeners for the page and for the CDR and IPDR frames, the system idle watcher, the logout broadcast between tabs |
| `frontend/src/auth/idle.test.ts` (new) | 6 tests (limit, countdown, sharing, uploads, system idle) |
| `frontend/src/auth/AuthContext.tsx` | uses the idle time instead of a fixed expiry; every 5 minutes asks the server for a fresh token while the person is signed in |
| `frontend/src/components/AppLayout.tsx` | `IdleTimer` (only visible in the last minute) replaces `SessionTimer` |
| `frontend/src/api/client.ts`, `endpoints.ts` | the 30-minute expiry key is gone; `refreshToken()` calls `POST /api/auth/refresh` |
| `backend/app/api/auth.py` | `POST /api/auth/refresh` gives a new 30-minute token and keeps the two-step state of the login |
| `backend/app/auth/dependencies.py` | `/auth/refresh` also works while a password change is pending |
| `backend/tests/test_auth.py` | a test for the refresh |

The server's token still lasts 30 minutes (`access_token_minutes`), but it is renewed every 5 minutes while the person is active, so the **6 minutes of inactivity is the real limit**.

## IPDR session
The old rule that refreshed the IPDR token every 20 minutes is **removed**. The IPDR token that Knight Hawk hands to the IPDR screen now lasts 8 hours (`EMBED_TOKEN_MINUTES` in `backend/app/ipdr/api/security_routes.py`), so IPDR never expires before Knight Hawk's own 6-minute rule logs the person out. The CDR session cookie keeps its 8-hour limit for the same reason.

## Things to know
- A tab that was open before an update keeps running the old code until it is refreshed (or a new tab is opened). Any new tab gets the new behaviour.
- Browsers may run a tab in the background slowly; the logout is checked again as soon as the tab is used.

## Tests
`idle.test.ts` (6), `test_auth.py` (23 including the refresh test), the full frontend suite (734 tests) passes, and the type check is clean.
