# Step 18, part 2: approval of IPDR reports (maker and checker)

Built 2026-12-17 at the owner's request. It first applied to IPDR signed reports only; since 2026-12-22 it also applies to CDR and Case reports (last section).

## The rule
A report is **requested**, then **approved or rejected** by someone else. Only an approved report can be downloaded.

| Who asks | Who approves | Who can download after approval |
|---|---|---|
| Investigator or Sub-investigator | the Supervisor or Administrator of the **case's own station**, or any Super Admin | the requester, that station's Supervisor/Administrator, Super Admins, and Analysts and Viewers who may open the case |
| Supervisor or Administrator | a **Super Admin** only | that Supervisor/Administrator and Super Admins (**not** the Investigator, Analyst or Viewer) |
| Super Admin | nobody: approved on the spot | Super Admins |

- Nobody approves their own request.
- **Analysts and Viewers cannot request** reports. They can download the approved reports of Investigators for cases they may open.
- A station has **one Supervisor** (see below), so the approver of a station is clear. A Super Admin approves any station.
- **Rejected** (a reason of at least 5 characters is required): the requester can **fix and send again** (the same package plus a note) or make a new request. A report with different content needs a new request.
- An approver may **review** (open) the report before deciding. Opening it is recorded.
- Approvers get a Knight Hawk notice when a request waits; the requester gets one when it is approved or rejected.
- Reports made before this change count as **approved**, so nothing existing was locked.
- IPDR's own login (not through Knight Hawk) carries no Knight Hawk role and stays unrestricted.

## What the screens show
- **IPDR Analysis → Exports** is now a plain list: Created, By, Source, Recipient, **Status** (Waiting for approval / Approved by NAME / Rejected: reason). The button reads **Request signed report** (since 2026-12-22: **Create**, and the Source column is gone; see "Screen clean-up" below). The "By" column shows the real person, no longer `ipdr_admin`. The **Integrity** and **Files** columns were removed from this tab.
- **Report approvals** (new item in the left menu, for every role that can see IPDR Analysis, including Analyst and Viewer):
  - **Waiting for my decision** (approvers): Review, Approve, Reject.
  - **My requests** (everyone who can request): status, Download, Fix and send again.
  - **Approved reports** (everyone): the approved reports the person may download. There is no Verify button: the server checks the signature and the file hashes on **every** download, and refuses an altered report (409). A report made on another server (its files are not on this one) also gets a clear 409 message. **Delete** (with a reason) is for the requester and Super Admins.

## One Supervisor per station
Creating, promoting or moving a second active Supervisor at a station is refused ("Station X already has a Supervisor (Name). A station can have only one."). Done in `backend/app/casemgmt/accounts.py` (`_one_supervisor_per_station`, used by account creation and role change).

## How it works (files)
| File | What it does |
|---|---|
| `backend/ipdr_alembic/versions/0026_export_approval.py` (new) | the table `export_approvals`: append-only events (requested, approved, rejected, resubmitted) with who, role, reason and time. The latest event is the status; no events means an older, approved report. The existing `exports` table is append-only, so approvals live beside it |
| `backend/app/ipdr/exports/approval.py` (new) | the rules above as plain functions (who may request, decide, download, see, resubmit) |
| `backend/app/ipdr/exports/notices.py` (new) | the Knight Hawk notices `ipdr.report_requested` and `ipdr.report_decided` |
| `backend/app/ipdr/api/export_routes.py` | create, list, verify, download and delete follow the rules (download re-checks the report's integrity itself, helper `_integrity`); new `GET /exports/{id}/review/{name}`, `POST /exports/{id}/approve`, `/reject`, `/resubmit`; list filters `status` and `mine` |
| `backend/app/ipdr/security/tokens.py`, `accounts.py`, `api/deps.py`, `api/ipdr_proxy.py` | the IPDR token carries the Knight Hawk username and role (`khu`, `khr`) |
| `frontend/src/kh/pages/IpdrApprovalsPage.tsx` (new) | the Report approvals page |
| `frontend/src/App.tsx`, `components/AppLayout.tsx`, `kh/labels.ts` | the route, the menu item, the notice texts |
| `frontend/ipdr-dist/assets/index-KhNamed1.js` | the IPDR screen is a prebuilt file with no source in the project; the button text, the Status column and the removal of the Integrity and Files columns were patched in this file directly |

The audit trail records every request, approval, rejection, review, resubmission and download (`export.approve`, `export.reject`, `export.resubmit`, `export.review`).

## Tests
- `backend/tests/test_ipdr_report_approval.py` (new): the role rules and the token claims.
- `backend/tests/test_cm_stations_roles.py`: two tests adapted to the one-Supervisor rule, one new test for it.
- An end-to-end run against the running app with an Investigator, a Supervisor, a Super Admin and a Viewer: request, review, approve, reject, resubmit, download and the refusals all behaved as in the table. The run's test notices and audit entries stay in the shared database; its test reports were deleted.
- Two older backend tests fail with or without this work: `test_the_prefix_can_be_set_until_the_first_case` and `test_cases_are_registered_only_at_the_creators_own_stations`.

## Not covered
The patched IPDR screen has not been checked in every role in a browser. An Administrator's and a Sub-investigator's requests follow the Supervisor and the Investigator rules, but were only covered by the rule tests.

## Later changes (2026-12-18)
- **Verify removed from the Report approvals page.** The result of a manual Verify was lost on every refresh, so people had to repeat it. Now `download` runs the same check (`_integrity`) every time. An altered report returns 409 "failed its integrity check"; a report whose files are on another server returns 409 "made on another server: open it there". The `/verify` route still exists.
- **Reports are per server.** The report record is in the shared database, but its files stay on the disk of the server that made them (local Docker volume or Azure `/home/data`), so a report made on one cannot be downloaded from the other.
- **CDR location screens:** the explanatory notices (approximate location, serving tower, investigative indicators, Limitations, server notices) were removed from Map & Location screens (Tower map, Geographic search, Movement, Common towers, Co-location, Anomalies, Tower master data and the map itself). Warnings about the data (incomplete result, map data unavailable, no tower data) and the "NOT CERTIFIED" notice on Reports remain. Rebuild with `npm run build:cdr` before `docker compose ... up -d --build`.
- ~~Not built yet: the same approval workflow for CDR reports.~~ Built 2026-12-22, see below.

## CDR and Case reports (2026-12-22)
The same rules (`app/ipdr/exports/approval.py`) now apply to **CDR reports** (the analysis report and the location reports) and to **Case reports** (signed PDF and evidence register). All of them appear on the same Report approvals page, with the name **IPDR REPORT**, **CDR REPORT** or **CASE REPORT** in the Report column.
- **Store:** migration `0030_report_approvals` (main alembic) adds `report_approvals` (one row per request) and `report_approval_events` (append-only). A report with no request was made before this rule and counts as approved, as for IPDR.
- **Routes:** `app/report_approvals/api.py` at `/api/v1/report-approvals`: list (`?status=`, `?mine=true`), `/{id}/file`, `/{id}/review`, `/{id}/approve`, `/reject`, `/resubmit`, `/delete`.
- **Case reports:** generating one creates the request (the purpose is the "Why"). The download link answers 403 until it is approved. Analysts and viewers can no longer generate one.
- **CDR analysis report:** "Create and send for approval" (`POST /analytics/report` with a justification). The file is made at once and kept with the request until it is approved. The old direct download (`GET`) answers 403 inside Knight Hawk.
- **CDR location reports:** creating one needs a "Why" and creates the request. Downloads are made from Report approvals once the report is approved (the content and export routes answer 403 before that).
- **File names:** `KH-…-IPDR-REPORT-0001-v1.pdf`, `KH-…-CDR-REPORT-0001-v1.pdf` (analysis), `KH-…-CDR-LOCATION-REPORT-0001-v1.pdf`, `KH-…-CASE-REPORT-0001-v1.pdf`. Reports made earlier keep their old names. The Report approvals page saves each file under the name the server gives it.

### Exports lists (2026-12-22, later the same day)
- **IPDR → Exports:** the **Source** column was removed. The list shows Created, By, Recipient, Status. This is a patch in the prebuilt bundle `frontend/ipdr-dist/assets/index-KhNamed1.js`.
- **CDR → Reports → Analysis report:** a new **"Exports for <case>"** list under the form shows Created, By, Format and Status. Status reads "Waiting for approval", "Approved by …" or "Rejected: reason (by …)". It comes from `GET /analytics/reports`, which lists the `report.export` events of the CDR audit trail with the approval of each requested report. Reports made before approvals show as "Approved".
- **CDR → Reports → Location reports:** the big history table (size, SHA-256, integrity, Download, Preview, Export with justification) was replaced by the same simple list. Option A, owner decision: there are no buttons, and approved reports are downloaded from **Report approvals**. `GET /cases/{case}/reports` now also returns `decided_by` and `decision_reason`, and leaves out deleted requests.
- No "Report" column in the CDR lists (owner decision).

### Screen clean-up (2026-12-22, evening; owner requests, local only)
- **Buttons:** "Create and send for approval" (CDR Analysis Report, CDR Location Report) and "Request signed report" / "Request signed export" (IPDR Exports) all read **Create**. The behaviour is unchanged: the report still waits for approval.
- **Exports tables:** the CDR Analysis Report and IPDR Exports lists now use the same bordered table as the CDR Location Report (grey header row, light alternate rows). No Refresh button on any of the three lists; they reload after Create and when the page opens.
- **CDR tab names:** the top tab next to Audit & Custody is **Exports** (was Reports). Its two tabs are **Location Report** and **Analysis Report**. Menu labels are in `frontend/public-cdr/cdr-workspace-shell.js`.
- **CDR Location Report screen** (`frontend/src/pages/cdr-location/ReportsScreen.tsx`):
  - The "Exports" page heading is hidden (kept for screen readers through `ScreenFrame hideTitle`), and the yellow NOT CERTIFIED notice was removed.
  - **More options** (optional report title and co-location window) was removed; reports use the standard title and window.
  - **Period** is now two fields, **From (IST)** and **To (IST)**, laid out as on the Analysis Report, each with a **date and a time**. The To minute is included (sent as hh:mm:59). Other CDR screens keep the shared Period box.
  - A line under the Exports table says what the report covers (serving-tower locations, common sites, co-location, data quality and limitations, audit trail, chain of custody).
- **CDR Analysis Report screen** (`frontend/src/pages/cdr-search/Report.tsx`): **From (IST)** and **To (IST)** take a date and a time (default 00:00 a year ago to 23:59 today) and are sent as `start_time` / `end_time` with the UTC offset (the To minute included); page heading "Exports"; the form is a **Create a report** card laid out as the Location one (labels on one line, Create on its own row). The NOT CERTIFIED line after the Exports table was removed.
- **"Why is this report needed?" box** (both CDR screens): two columns wide, about three lines high, a light border with a blue focus ring, an example inside the box and the note "The approver sees this · at least 10 characters".
- **IPDR Exports form:** the Recipient box is lined up with the Justification box.
- IPDR is a patch of the prebuilt bundle (`frontend/ipdr-dist/assets/index-KhNamed1.js` and `index-BOf_ragT.css`); the CDR screens are rebuilt with `npm run build:cdr`.

- **Deployment:** local only. The shared database is at main migration `0030`. The Azure app (still at `0029`) will not start if it is restarted before it is deployed with this version (`alembic upgrade head` cannot find `0030`).

