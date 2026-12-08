# Schema `public`: Main application (accounts, case management, similar-case search)

Database `pramod-test-2` (PostgreSQL 14.24) on the shared Azure server, read on **2026-12-07 07:03 UTC**. Row counts and sizes are a snapshot: they change as people work. Structure (tables, columns, keys, indexes, triggers) is read from the database itself. No data values are shown in this file, only names, types and counts.

Other schemas of the same database: [`cdr`](cdr.md), [`ipdr`](ipdr.md). New here? Start with [README.md](README.md): how the three schemas connect, where to look, and a glossary of terms.

## Quick reference: tables, what they store, when it is stored and where it's read

One row per table, grouped by area: what it stores, **when it is stored** (the action that saves the data) and **where it's read** (the screens, checks and features that use it). Click a name for its full details. New to these terms? See the glossary in [README.md](README.md#glossary).

**Organisation, people and access**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **1** | [`organizations`](#public-organizations) | A police organisation (tenant) | **Stored:** Once, at database setup (the default organisation); an admin can rename it or change its case-number prefix. **Read:** New cases (number prefix), new accounts, the organisation overview. |
| **2** | [`police_stations`](#public-police_stations) | A police station of an organisation | **Stored:** An admin adds a station or edits its details. **Read:** Station pickers when creating an account or registering, profile pages, station dashboards and officer views. |
| **3** | [`officer_registry`](#public-officer_registry) | The list of real officers | **Stored:** An admin adds an officer to the registry. **Read:** When someone registers themselves (they must match a listed officer), when a role changes, and on the People lists and profiles. |
| **4** | [`users`](#public-users) | Application accounts: username, name, role, clearance, station, contact, photo, login state | **Stored:** Admin creates an account, an officer registers, or the `create_user` script; logins and profile edits update it. **Read:** Every signed-in request (who is calling), audit log, CDR and IPDR sessions. |
| **5** | [`user_stations`](#public-user_stations) | Which police stations each user may see | **Stored:** When an account is created, and when an admin changes a user's stations. **Read:** Access checks ("my stations"), the case-team colleague picker, people and station dashboards. |
| **6** | [`user_mfa`](#public-user_mfa) | Each user's two-step verification setup (encrypted secret, when confirmed) | **Stored:** When a user sets up two-step verification (start, confirm) or turns it off. **Read:** At login, the second step checks the code against this secret; the account page shows whether it is on. |
| **7** | [`authorization_events`](#public-authorization_events) | Changes to case access, or to an account's role, stations or password | **Stored:** Each time case access is given or used, or an account's role, stations or password changes (also by the `create_user` script). **Read:** The case's Access history, for the team and for admins. |
| **8** | [`case_access_grants`](#public-case_access_grants) | Need-to-know access to one case above the user's clearance | **Stored:** Only by the command-line script `scripts/grant_access.py`; there is no screen for it. **Read:** Every access check, so a user can open that one case above their clearance. |

**Case management: case, team, status and history**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **9** | [`case_families`](#public-case_families) | The cases: number, title, type, priority, classification, statuses, reporter details | **Stored:** A user creates a new case; status, number and details change later through case actions. **Read:** Case lists, case pages, dashboards, every access check, and when CDR or IPDR opens a case. |
| **10** | [`case_members`](#public-case_members) | Team members of each case and their role (who added or removed them, when) | **Stored:** Case created (creator becomes lead); the lead adds or removes officers or hands over the lead role. **Read:** Every access check (is this user on the team?), Team tab, case chat, dashboards. |
| **11** | [`case_folders`](#public-case_folders) | A folder of a case | **Stored:** Standard folders are made with each case; users add more; some actions create one when needed. **Read:** Case files list, adding notes and evidence, withdrawing files. |
| **12** | [`case_entries`](#public-case_entries) | The case history: one hash-chained entry per change to a case | **Stored:** Automatically, one entry for every change to a case (created, notes, evidence, status, team...). **Read:** Case History tab, dashboard totals, and the chain check that detects tampering. |
| **13** | [`case_status_events`](#public-case_status_events) | Every status change of a case: field, old value, new value, who, why, when | **Stored:** When a case is created, when its status changes, and when an item is sealed. **Read:** The case detail page, dashboards (date closed), and the retention review (how long since the case closed). |
| **14** | [`case_official_references`](#public-case_official_references) | Official references of a case: FIR, complaint, court case number | **Stored:** When a case is created with references, or a user adds one later. **Read:** Case summaries and labels, search by reference, the case timeline, and the case record the chat assistant reads. |
| **15** | [`case_number_changes`](#public-case_number_changes) | Changes of a case's number (KH-2026-0001 → ...), and who made them | **Stored:** When a case's number is changed. **Read:** Case search (old numbers still match), the case detail page, and the check that a number is not reused. |
| **16** | [`case_links`](#public-case_links) | Links from a case to another case or a historical judgment (type, reason, who) | **Stored:** A user links a case to another case or to a historical judgment. **Read:** The case Links panel; imports from outside systems use it to find linked cases. |
| **17** | [`investigation_tasks`](#public-investigation_tasks) | A task on a case's board | **Stored:** A user creates a task on a case's board; status and assignee changes update it. **Read:** The case task board, My tasks, task details, comments on tasks, dashboards and the admin overview. |
| **18** | [`task_events`](#public-task_events) | Every change of a task (created, status, assignee) | **Stored:** When a task is created, assigned to someone, or its status changes. **Read:** The task's detail page (its history). |
| **19** | [`comments`](#public-comments) | A comment on a case, an exhibit, a note or a task | **Stored:** A user adds a comment. **Read:** The comment list under the case, exhibit, note or task. |
| **20** | [`notifications`](#public-notifications) | A notice for one user | **Stored:** When something concerns a user: added to a team, task assigned, chat message, legal hold, CDR evidence alert. **Read:** The notification bell and list, live updates. |
| **21** | [`case_messages`](#public-case_messages) | Chat messages on a case: to the whole team or privately to one member | **Stored:** A team member sends a message in the case chat. **Read:** The case chat: conversations and their messages. |
| **22** | [`case_chat_reads`](#public-case_chat_reads) | How far one person has read one conversation of one case ("group" or the other person's id) | **Stored:** When a user opens a case conversation (marks it read). **Read:** Unread message counts. |

**Case content: notes and versions**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **23** | [`artifacts`](#public-artifacts) | Notes, analyses and summaries in a case folder (content kept in artifact_versions) | **Stored:** A user writes a new note, analysis or summary in a case folder. **Read:** The case files list, revising and sealing notes, case reports, and access checks for hidden items. |
| **24** | [`artifact_versions`](#public-artifact_versions) | One version of an artifact | **Stored:** Every save or revision of a note adds one version. **Read:** Showing a note and its history, case reports, and descriptions of imported findings. |

**Evidence**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **25** | [`evidence_items`](#public-evidence_items) | An original exhibit, in one folder of the case | **Stored:** A user uploads an exhibit into a case folder. **Read:** Case files, exhibit pages, access checks, integrity reports and case reports. |
| **26** | [`evidence_versions`](#public-evidence_versions) | The original version of each exhibit (exactly one per item) | **Stored:** Once, when the exhibit is added (the original version). **Read:** Exhibit pages, integrity reports, case report previews, the admin overview and `scripts/verify_evidence.py`. |
| **27** | [`evidence_objects`](#public-evidence_objects) | File bytes in the write-once evidence store, stored once per SHA-256 | **Stored:** When an exhibit is added and its file is stored in the write-once store. **Read:** Downloads and integrity checks, the daily sweep, and Case Intelligence indexing of the file. |
| **28** | [`evidence_source_references`](#public-evidence_source_references) | Where an exhibit came from in another system (provenance) | **Stored:** When an exhibit is added with a source in another system. **Read:** The exhibit's detail page (where it came from). |
| **29** | [`evidence_integrity_checks`](#public-evidence_integrity_checks) | A re-computation of a stored file's SHA-256 | **Stored:** The worker's daily evidence sweep, or a user asking to verify an exhibit. **Read:** Exhibit pages (last check), integrity reports, and accepting a custody hand-over (is the file intact?). |
| **30** | [`chain_of_custody_events`](#public-chain_of_custody_events) | One event in an exhibit's chain of custody | **Stored:** When an exhibit is added, handed over, accepted, declined, or opened or downloaded. **Read:** The exhibit's custody chain and current holder, evidence views and downloads. |

**Reports and audit**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **31** | [`report_exports`](#public-report_exports) | PDF reports generated for a case: file SHA-256 and where it is kept | **Stored:** A user generates a signed PDF report for a case. **Read:** The case's report list, download links, and "Check a report file". |
| **32** | [`report_verifications`](#public-report_verifications) | Checks of a report file against its recorded hash (stored or submitted copy) | **Stored:** When someone checks a stored report, or uploads a copy in "Check a report file". **Read:** The report's check history and report pages. |
| **33** | [`report_downloads`](#public-report_downloads) | Report files handed out through one-time links (the export log) | **Stored:** When a one-time download link for a report is used. **Read:** The report's history (who downloaded it, when). |
| **34** | [`audit_events`](#public-audit_events) | Who did what, when | **Stored:** Logins, searches, case actions and admin actions in the main application. **Read:** The admin audit log, a case's admin audit, the governance overview and audit checkpoints. |
| **35** | [`audit_checkpoints`](#public-audit_checkpoints) | Signed snapshots of the audit chain, also kept as files in the write-once store | **Stored:** The worker's scheduled job (or an admin running it by hand) creates a checkpoint. **Read:** The governance page and the audit verification. |
| **36** | [`job_runs`](#public-job_runs) | Runs of the worker's scheduled jobs (or the same checks started by hand) | **Stored:** Each time the worker runs a scheduled job (checkpoints, chain and evidence checks). **Read:** The governance page, the worker (what is due) and `scripts/readiness_check.py`. |

**Governance**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **37** | [`legal_holds`](#public-legal_holds) | Legal holds on cases: while active, no archiving or retention decision | **Stored:** An admin places or releases a legal hold on a case. **Read:** Case pages, the governance page, and the retention review (a held case is skipped). |
| **38** | [`retention_policies`](#public-retention_policies) | How long closed cases are kept before their retention is reviewed | **Stored:** An admin creates or retires a policy. **Read:** The retention review that proposes decisions for closed cases. |
| **39** | [`retention_decisions`](#public-retention_decisions) | Retention decisions per case: proposed by one person, decided by another | **Stored:** When a retention decision is proposed, decided or withdrawn. **Read:** The governance and retention pages. |

**Integrations**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **40** | [`integration_sources`](#public-integration_sources) | Outside systems allowed to add findings to cases, with their access policy | **Stored:** An admin registers a source, rotates its key, or enables or disables it. **Read:** Every request from that system (key and policy check), and the sources list. |
| **41** | [`integration_source_events`](#public-integration_source_events) | Changes to integration sources: registered, disabled, enabled, key rotated | **Stored:** When a source is registered, enabled, disabled or its key rotated. **Read:** The integration sources list. |
| **42** | [`integration_imports`](#public-integration_imports) | Findings received from outside systems and added to cases (provenance) | **Stored:** When an outside system sends findings that are added to a case. **Read:** Import details, the case timeline, case reports, and the sources list. |
| **43** | [`integration_indicators`](#public-integration_indicators) | Identifiers in imported findings (IP, domain, phone, IMEI...) to match across cases | **Stored:** With each import, one row per identifier in the findings. **Read:** "Other cases" matching: which cases share the same identifier. |

**Case Intelligence (search inside a case)**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **44** | [`object_texts`](#public-object_texts) | Extracted text of each case file or note, read once (Case Intelligence index) | **Stored:** When Case Intelligence indexes a new note or exhibit (in the background). **Read:** Re-indexing and the text shown by search inside a case. |
| **45** | [`object_pages`](#public-object_pages) | Cleaned text of each page of case content (for timelines and citations) | **Stored:** When Case Intelligence indexes a file. **Read:** The case timeline. |
| **46** | [`object_chunks`](#public-object_chunks) | Passages of case content (text, pages, embedding) used for search inside a case | **Stored:** When Case Intelligence indexes a file, and when missing embeddings are filled in. **Read:** Search inside a case, the case chat assistant, and similar investigations. |

**Similar-case search library and uploads**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **47** | [`cases`](#public-cases) | Historical Supreme Court judgments searched by Similar-case search (title, outcome, dates...) | **Stored:** The judgment import (ingestion scripts); marked as indexed after embedding. **Read:** Case search lists and filters, Similar-case results, links to judgments, and offence suggestions. |
| **48** | [`case_documents`](#public-case_documents) | A source file belonging to a case (e.g. a judgment PDF) | **Stored:** The judgment import. **Read:** Document processing, provision and timeline extraction, and the labels review script. |
| **49** | [`document_pages`](#public-document_pages) | Cleaned text of one page, kept so pages can be shown and cited without re-reading the file | **Stored:** When a judgment document is processed. **Read:** Provision and timeline extraction, and showing pages. |
| **50** | [`document_chunks`](#public-document_chunks) | A passage of document text: the unit that keyword and semantic search work on | **Stored:** When a judgment is processed; embeddings are added afterwards. **Read:** Keyword search, meaning-based search, Similar-case search, "explain", and the chat assistant. |
| **51** | [`document_provisions`](#public-document_provisions) | Statutory provisions cited in a judgment, found automatically | **Stored:** Provision extraction (`scripts/extract_provisions.py`). **Read:** Citations shown for a judgment, Similar-case matching, and offence suggestions. |
| **52** | [`case_events`](#public-case_events) | Dated events on a judgment's timeline, each linked to its document and page | **Stored:** Timeline extraction (`scripts/extract_timeline.py`). **Read:** The chat assistant's key events of a judgment. |
| **53** | [`case_entities`](#public-case_entities) | A named thing a document mentions (for now: courts and tribunals), found automatically | **Stored:** Timeline extraction (`scripts/extract_timeline.py`). **Read:** Case search (courts named in a judgment). |
| **54** | [`ingestion_runs`](#public-ingestion_runs) | One execution of an import, for provenance ("which run brought this record in?") | **Stored:** At the start and end of each judgment import run. **Read:** Provenance only (which run brought a record in). |
| **55** | [`uploads`](#public-uploads) | A new case document uploaded to find similar historical cases | **Stored:** A user uploads a document in Similar-case search. **Read:** The user's uploads list and the similar-case search for that upload. |
| **56** | [`upload_chunks`](#public-upload_chunks) | Passages of an uploaded document (text, pages, embedding) to find similar cases | **Stored:** When an upload is processed. **Read:** The similar-case search for that upload. |

**Technical**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **57** | [`idempotency_keys`](#public-idempotency_keys) | First answer to a repeated create request, so a retry doesn't make a duplicate | **Stored:** When a create request carries a retry key and succeeds. **Read:** When the same request is sent again (no duplicate is made). |
| **58** | [`alembic_version`](#public-alembic_version) | Migration marker: which version of the main database structure is applied | **Stored:** `alembic upgrade head` when the backend starts. **Read:** Alembic, to know which migrations are still to run. |

**PostGIS system objects**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **59** | [`spatial_ref_sys`](#9-postgis-system-objects) (PostGIS) | Coordinate-system reference list from the PostGIS extension, not app data | **Stored:** Once, when the PostGIS extension was installed (about 8,500 standard coordinate systems). **Read:** PostGIS itself, when converting map coordinates (CDR location analysis). |

Also: PostGIS views `geography_columns` and `geometry_columns`: map reference views from the PostGIS extension, not app data.

Count check (as pgAdmin shows it): **59 tables** (58 app tables + 1 PostGIS table) and **2 views** (both PostGIS).

## Contents

- [Quick reference: tables, what they store, when it is stored and where it's read](#quick-reference-tables-what-they-store-when-it-is-stored-and-where-its-read)
- [1. Overview](#1-overview)
- [2. Tables at a glance](#2-tables-at-a-glance)
- [3. Table details](#3-table-details)
- [4. Views](#4-views)
- [5. Relationships](#5-relationships)
- [6. Triggers and functions](#6-triggers-and-functions)
- [7. Sequences](#7-sequences)
- [8. Access (roles and rights)](#8-access-roles-and-rights)
- [9. PostGIS system objects](#9-postgis-system-objects)

## 1. Overview

The system of record of Knight Hawk: the organisation, police stations and people with their logins and access, case management (cases, team, hash-chained history, notes, evidence, signed reports, audit), integrations, the search inside a case, and the library of historical Supreme Court judgments used by Similar-case search. It also holds the system objects of the PostGIS extension.

| | |
|---|---|
| Database | `pramod-test-2` |
| Schema owner | `azure_pg_admin` |
| Size (tables and indexes) | 27.6 MB |
| Tables | 59 (58 app tables + 1 PostGIS table, `spatial_ref_sys`) |
| Views | 2 (both PostGIS: `geography_columns`, `geometry_columns`); no app views |
| PostGIS system objects | 3 (1 table + 2 views), holding 8,500 rows of reference data (see the last section) |
| Rows (58 app tables) | 7,782 (plus 8,500 PostGIS reference rows) |
| Sequences | 26 |
| Triggers | 44 on 42 tables |
| Own functions | 14 (plus 1,107 that belong to extensions) |
| Extensions installed here | `btree_gist` 1.6, `pg_trgm` 1.6, `postgis` 3.6.4, `vector` 0.8.7 |
| Used by | The main backend (`backend/app`: `api`, `casemgmt`, `auth`, `search`, `chat`) and the worker (`python -m scripts.worker`). |
| Migrations | `backend/alembic/versions` at `0029` (table `public.alembic_version`) |

**Good to know**

- **Case id.** `KH-YYYY-NNNN` is the common case key across schemas: `public.case_families.display_id`, `ipdr.case_links.case_ref`, and `case_id` in the `cdr` tables.
- **Append-only tables.** Many tables are write-once: triggers refuse UPDATE and DELETE (see section "Triggers and functions"). A correction is a new row, never an edit.
- **Hash chains.** The case history (`case_entries`) and the Case Management audit log (`audit_events`, actions `cm.*`) link each row to the one before with a SHA-256 hash, so a changed row breaks the chain and is detected.
- **Files outside the database.** Evidence files and report PDFs are kept in the write-once evidence store (Docker volume `case-search_appdata`); these tables hold their SHA-256 and where they are kept.
- **Embeddings.** `document_chunks`, `upload_chunks` and `object_chunks` store 384-number vectors (`vector(384)`, model `BAAI/bge-small-en-v1.5`) used by meaning-based search.

### How the data flows

The main path through this schema, from setup to an audited case. Each box names the tables involved; dotted arrows are records made automatically.

```mermaid
flowchart TD
  ORG["Admin setup<br/>organizations, police_stations, officer_registry"] --> USR["Accounts<br/>users, user_stations, user_mfa"]
  USR -->|"an officer creates a case"| CASE["Case<br/>case_families, case_official_references"]
  CASE --> TEAM["Team and work<br/>case_members, investigation_tasks, comments, case_messages"]
  CASE --> FOLD["Folders<br/>case_folders"]
  FOLD --> NOTE["Notes<br/>artifacts, artifact_versions"]
  FOLD --> EVID["Exhibits<br/>evidence_items, evidence_versions, evidence_objects"]
  EVID --> CUST["Custody and checks<br/>chain_of_custody_events, evidence_integrity_checks"]
  NOTE --> IDX["Case Intelligence index<br/>object_texts, object_pages, object_chunks"]
  EVID --> IDX
  IDX --> SRCH["Search inside the case, chat assistant"]
  CASE --> REP["Signed PDF report<br/>report_exports"]
  REP --> RCHK["Downloads and checks<br/>report_downloads, report_verifications"]
  EXT["Outside systems<br/>integration_sources"] -->|"send findings"| IMP["integration_imports, integration_indicators"]
  IMP --> CASE
  CASE -.->|"every change"| HIST["Hash-chained history<br/>case_entries, case_status_events"]
  USR -.->|"every action"| AUD["Audit log<br/>audit_events"]
  AUD -.->|"worker, daily"| CP["audit_checkpoints, job_runs"]
  CASE -.-> GOV["Governance<br/>legal_holds, retention_policies, retention_decisions"]
```

A separate part of the schema is the **Similar-case search library**. It doesn't belong to any investigation:

```mermaid
flowchart LR
  RUN["Judgment import<br/>ingestion_runs"] --> LIB["Judgments<br/>cases, case_documents"]
  LIB --> PROC["Processing<br/>document_pages, document_chunks"]
  PROC --> EXTR["Extraction<br/>document_provisions, case_events, case_entities"]
  PROC --> SS["Keyword, meaning-based and similar-case search"]
  EXTR --> SS
  UP["A user's document<br/>uploads, upload_chunks"] --> SS
```

## 2. Tables at a glance

Grouped by subject. Click a table name for its columns, keys, indexes and triggers.

### Organisation, people and access

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`organizations`](#public-organizations) | table | 1 | 40 kB | A police organisation (tenant) |
| [`police_stations`](#public-police_stations) | table | 1 | 56 kB | A police station of an organisation. Only its status fields can change. |
| [`officer_registry`](#public-officer_registry) | table | 5 | 72 kB | The list of real officers. Only its status fields can change. |
| [`users`](#public-users) | table | 7 | 128 kB | All application accounts (username, name, password hash, role, clearance, organisation, station role, officer link, e-mail, phone, photo, lock state, last login). |
| [`user_stations`](#public-user_stations) | table | 6 | 72 kB | Which station a user may see (an Administrator several, a Supervisor or Investigator one; a Super Admin needs none). Only its status fields can change. |
| [`user_mfa`](#public-user_mfa) | table | 0 | 16 kB | A user's two-step verification (TOTP, phase CM-7) |
| [`authorization_events`](#public-authorization_events) | table | 26 | 64 kB | A change to who may access a case, or to an account's role, stations or password. Append-only: rows are never edited or deleted. |
| [`case_access_grants`](#public-case_access_grants) | table | 0 | 40 kB | Need-to-know access to one case above the user's clearance. |

### Case management: case, team, status and history

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`case_families`](#public-case_families) | table | 8 | 152 kB | One investigation for its whole life. Only its status fields can change. |
| [`case_members`](#public-case_members) | table | 10 | 88 kB | A person's part in one case. Only its status fields can change. |
| [`case_folders`](#public-case_folders) | table | 73 | 88 kB | A folder of a case. Append-only: rows are never edited or deleted. |
| [`case_entries`](#public-case_entries) | table | 27 | 96 kB | One entry of a case's history. Append-only: rows are never edited or deleted. |
| [`case_status_events`](#public-case_status_events) | table | 14 | 48 kB | Every change of one of the four statuses. Append-only: rows are never edited or deleted. |
| [`case_official_references`](#public-case_official_references) | table | 5 | 40 kB | An official reference (FIR, complaint, court case number). Append-only: rows are never edited or deleted. |
| [`case_number_changes`](#public-case_number_changes) | table | 0 | 32 kB | A change of a case's number (KH-2026-0001 -> ...), made by whoever oversees the case. Append-only: rows are never edited or deleted. |
| [`case_links`](#public-case_links) | table | 0 | 40 kB | The index of case links (links.py). Append-only: rows are never edited or deleted. |
| [`investigation_tasks`](#public-investigation_tasks) | table | 0 | 40 kB | A task on a case's board. Only its status fields can change. |
| [`task_events`](#public-task_events) | table | 0 | 24 kB | Every change of a task (created, status, assignee). Append-only: rows are never edited or deleted. |
| [`comments`](#public-comments) | table | 0 | 24 kB | A comment on a case, an exhibit, a note or a task. Append-only: rows are never edited or deleted. |
| [`notifications`](#public-notifications) | table | 23 | 48 kB | A notice for one user. Only its status fields can change. |
| [`case_messages`](#public-case_messages) | table | 2 | 64 kB | A message between people on a case's team: to the whole team (recipient empty) or privately to one member. |
| [`case_chat_reads`](#public-case_chat_reads) | table | 2 | 40 kB | How far one person has read one conversation of one case ("group" or the other person's id) |

### Case content: notes and versions

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`artifacts`](#public-artifacts) | table | 18 | 80 kB | A note, analysis, summary… as a whole, in one folder of the case; its content is in its versions. Only its status fields can change. |
| [`artifact_versions`](#public-artifact_versions) | table | 19 | 152 kB | One version of an artifact. Append-only: rows are never edited or deleted. |

### Evidence

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`evidence_items`](#public-evidence_items) | table | 1 | 80 kB | An original exhibit, in one folder of the case. Only its status fields can change. |
| [`evidence_versions`](#public-evidence_versions) | table | 1 | 64 kB | The original version of an exhibit: exactly one per item. Append-only: rows are never edited or deleted. |
| [`evidence_objects`](#public-evidence_objects) | table | 1 | 24 kB | The bytes of a file, stored once per SHA-256 in the write-once evidence store (storage.py). Append-only: rows are never edited or deleted. |
| [`evidence_source_references`](#public-evidence_source_references) | table | 0 | 24 kB | Where an exhibit came from in another system (provenance). Append-only: rows are never edited or deleted. |
| [`evidence_integrity_checks`](#public-evidence_integrity_checks) | table | 8 | 56 kB | A re-computation of a stored file's SHA-256. Append-only: rows are never edited or deleted. |
| [`chain_of_custody_events`](#public-chain_of_custody_events) | table | 2 | 64 kB | One event in an exhibit's chain of custody. Append-only: rows are never edited or deleted. |

### Reports and audit

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`report_exports`](#public-report_exports) | table | 1 | 96 kB | A PDF report generated for a case as of one history entry: the file's SHA-256 and where it is kept. Append-only: rows are never edited or deleted. |
| [`report_verifications`](#public-report_verifications) | table | 18 | 40 kB | A check of a report file against its recorded hash: the stored copy, or a copy someone submitted. Append-only: rows are never edited or deleted. |
| [`report_downloads`](#public-report_downloads) | table | 1 | 56 kB | A report file handed out through a one-time link: the export log. Append-only: rows are never edited or deleted. |
| [`audit_events`](#public-audit_events) | table | 4,141 | 1.8 MB | Who did what, when. |
| [`audit_checkpoints`](#public-audit_checkpoints) | table | 12 | 48 kB | A signed record of the audit chain at one point, also kept as a file in the write-once store. Append-only: rows are never edited or deleted. |
| [`job_runs`](#public-job_runs) | table | 39 | 88 kB | One run of a scheduled job of the worker (scripts/worker.py), or of the same check started by hand. Append-only: rows are never edited or deleted. |

### Governance

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`legal_holds`](#public-legal_holds) | table | 0 | 24 kB | A legal hold on a case: while it is active, the case can't be archived and no retention decision can be approved. Only its status fields can change. |
| [`retention_policies`](#public-retention_policies) | table | 0 | 24 kB | How long closed cases are kept before their retention is reviewed. Only its status fields can change. |
| [`retention_decisions`](#public-retention_decisions) | table | 0 | 24 kB | A formal retention decision about one case: proposed by one person, decided by another (two-person rule). Only its status fields can change. |

### Integrations

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`integration_sources`](#public-integration_sources) | table | 1 | 64 kB | An outside system allowed to add findings to cases (Log Analyzer, CDR/IPDR, OSINT, alerts…), with its access policy. Only its status fields can change. |
| [`integration_source_events`](#public-integration_source_events) | table | 1 | 48 kB | A change to an integration source: registered, disabled, enabled, key rotated. Append-only: rows are never edited or deleted. |
| [`integration_imports`](#public-integration_imports) | table | 0 | 56 kB | One finding received from an outside system and added to a case: its provenance. Append-only: rows are never edited or deleted. |
| [`integration_indicators`](#public-integration_indicators) | table | 0 | 32 kB | An identifier named by an imported finding (IP, domain, phone, IMEI, IMSI…), to match it across cases. Append-only: rows are never edited or deleted. |

### Case Intelligence (search inside a case)

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`object_texts`](#public-object_texts) | table | 18 | 32 kB | The text of one content, read once (Case Intelligence's index). Append-only: rows are never edited or deleted. |
| [`object_pages`](#public-object_pages) | table | 18 | 96 kB | The cleaned text of one page (timelines and citations read it). Append-only: rows are never edited or deleted. |
| [`object_chunks`](#public-object_chunks) | table | 12 | 224 kB | A passage, the unit of search inside a case. Only its status fields can change. |

### Similar-case search library and uploads

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`cases`](#public-cases) | table | 100 | 272 kB | The historical case library searched by Similar-case search: Indian Supreme Court judgments (see docs/DATASET.md) with title, category, court, status, summary, outcome, dates, parties, officials and the search vector. Imported, not created by investigators. |
| [`case_documents`](#public-case_documents) | table | 100 | 160 kB | A source file belonging to a case (e.g. a judgment PDF) |
| [`document_pages`](#public-document_pages) | table | 838 | 1.6 MB | Cleaned text of one page, kept so pages can be shown and cited without re-reading the file. |
| [`document_chunks`](#public-document_chunks) | table | 1,240 | 13.2 MB | A passage of document text: the unit that keyword and semantic search work on. |
| [`document_provisions`](#public-document_provisions) | table | 253 | 200 kB | A statutory provision cited in a document, found automatically (see app/explain/provisions.py) |
| [`case_events`](#public-case_events) | table | 623 | 400 kB | One entry on a case timeline, always linked back to where it came from. |
| [`case_entities`](#public-case_entities) | table | 89 | 120 kB | A named thing a document mentions (for now: courts and tribunals), found automatically. |
| [`ingestion_runs`](#public-ingestion_runs) | table | 1 | 32 kB | One execution of an import, for provenance ("which run brought this record in?") |
| [`uploads`](#public-uploads) | table | 0 | 24 kB | A new case document uploaded to find similar historical cases. |
| [`upload_chunks`](#public-upload_chunks) | table | 0 | 32 kB | Passages of an uploaded document (page range, text, word count, embedding) used to find similar historical cases. Empty: no upload pending. |

### Technical

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`idempotency_keys`](#public-idempotency_keys) | table | 15 | 80 kB | The first answer to a create request sent with an Idempotency-Key, so a repeat returns it instead of a duplicate. Append-only: rows are never edited or deleted. |
| [`alembic_version`](#public-alembic_version) | table | 1 | 24 kB | Alembic marker: which revision of the main migration chain (`backend/alembic`) is applied. |

## 3. Table details

For each table: what it holds, its columns, and the rules the database enforces on it. **Key**: PK primary key, FK foreign key (links to another table), UQ part of a unique rule. **Personal**: the column holds personal or sensitive data (a person's identity, contact details, device identifiers, IP addresses, secrets).

<a id="public-organizations"></a>
### `public.organizations`

*Table, 1 rows, 40 kB, 4 columns.*

A police organisation (tenant)

**When it is stored & where it's read**

- **Stored:** Created once by the database setup (migration 0007) as the default organisation. An admin can rename it, and can change its case-number prefix while it has no cases.
- **Read:** When a case is created (the case number takes the prefix), when an account is created or someone registers, and on the admin organisation overview.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `code` | character varying(8) | no |  | UQ |  |
| 3 | `name` | character varying(200) | no |  |  |  |
| 4 | `created_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Unique `uq_organizations_code`: `UNIQUE (code)`

**Indexes** (besides the primary key)

- `uq_organizations_code` (unique): `USING btree (code)`

**Triggers**

- `cm_organizations_rules` (BEFORE DELETE, UPDATE (per row)): An organisation can't be deleted; only its name and code may change.

<a id="public-police_stations"></a>
### `public.police_stations`

*Table, 1 rows, 56 kB, 8 columns.*

A police station of an organisation. Only its status fields can change.

**When it is stored & where it's read**

- **Stored:** An admin adds a station or edits its details.
- **Read:** Station pickers when creating an account or registering, profile pages, station dashboards and officer views.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `organization_id` | uuid | no |  | FK → `organizations`, UQ |  |
| 3 | `code` | character varying(16) | no |  | UQ |  |
| 4 | `name` | character varying(200) | no |  |  |  |
| 5 | `district` | character varying(200) | yes |  |  |  |
| 6 | `status` | character varying(16) | no | `'active'::character varying` |  |  |
| 7 | `created_by` | uuid | yes |  | FK → `users` |  |
| 8 | `created_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_police_stations_created_by_users`: `FOREIGN KEY (created_by) REFERENCES users(id)`
- Foreign key `fk_police_stations_organization_id_organizations`: `FOREIGN KEY (organization_id) REFERENCES organizations(id)`
- Unique `uq_police_stations_organization_id_code`: `UNIQUE (organization_id, code)`
- Check `ck_police_stations_status_allowed`: `CHECK (status IN ('active', 'inactive'))`

**Indexes** (besides the primary key)

- `ix_police_stations_organization_id`: `USING btree (organization_id)`
- `uq_police_stations_organization_id_code` (unique): `USING btree (organization_id, code)`

**Triggers**

- `cm_police_stations_status_only` (BEFORE DELETE, UPDATE (per row)): Refuses DELETE; on UPDATE only `name`, `district`, `status` may change.

<a id="public-officer_registry"></a>
### `public.officer_registry`

*Table, 5 rows, 72 kB, 9 columns.*

The list of real officers. Only its status fields can change.

**When it is stored & where it's read**

- **Stored:** An admin adds an officer to the registry.
- **Read:** When someone registers themselves (they must match a listed officer), when a role changes, and on the People lists and profiles.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `organization_id` | uuid | no |  | FK → `organizations`, UQ |  |
| 3 | `officer_number` | character varying(32) | no |  | UQ |  |
| 4 | `full_name` | character varying(200) | no |  |  | yes |
| 5 | `rank` | character varying(64) | no |  |  |  |
| 6 | `station_id` | uuid | no |  | FK → `police_stations` |  |
| 7 | `highest_role` | character varying(16) | no |  |  |  |
| 8 | `created_by` | uuid | yes |  | FK → `users` |  |
| 9 | `created_at` | timestamp with time zone | no | `now()` |  |  |

Personal or sensitive columns: `full_name`.

**Rules (constraints)**

- Foreign key `fk_officer_registry_created_by_users`: `FOREIGN KEY (created_by) REFERENCES users(id)`
- Foreign key `fk_officer_registry_organization_id_organizations`: `FOREIGN KEY (organization_id) REFERENCES organizations(id)`
- Foreign key `fk_officer_registry_station_id_police_stations`: `FOREIGN KEY (station_id) REFERENCES police_stations(id)`
- Unique `uq_officer_registry_organization_id_officer_number`: `UNIQUE (organization_id, officer_number)`
- Check `ck_officer_registry_highest_role_allowed`: `CHECK (highest_role IN ('super_admin', 'administrator', 'supervisor', 'investigator', 'sub_investigator', 'analyst', 'viewer'))`

**Indexes** (besides the primary key)

- `ix_officer_registry_organization_id`: `USING btree (organization_id)`
- `ix_officer_registry_station_id`: `USING btree (station_id)`
- `uq_officer_registry_organization_id_officer_number` (unique): `USING btree (organization_id, officer_number)`

**Triggers**

- `cm_officer_registry_status_only` (BEFORE DELETE, UPDATE (per row)): Refuses DELETE; on UPDATE only `full_name`, `rank`, `station_id`, `highest_role` may change.

<a id="public-users"></a>
### `public.users`

*Table, 7 rows, 128 kB, 22 columns.*

All application accounts (username, name, password hash, role, clearance, organisation, station role, officer link, e-mail, phone, photo, lock state, last login).

**When it is stored & where it's read**

- **Stored:** A new account is created (by an admin, by self-registration, or by the `create_user` script). Logins, password, role and profile changes update it.
- **Read:** On every signed-in request (who is calling, what they may do), and by the audit log, the CDR and IPDR session checks, profile photos and uploads.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `username` | character varying(64) | no |  | UQ |  |
| 3 | `display_name` | character varying(128) | no |  |  |  |
| 4 | `password_hash` | text | no |  |  | yes |
| 5 | `role` | character varying(16) | no |  |  |  |
| 6 | `clearance` | character varying(16) | no |  |  |  |
| 7 | `is_active` | boolean | no | `true` |  |  |
| 8 | `failed_logins` | integer | no | `0` |  |  |
| 9 | `locked_until` | timestamp with time zone | yes |  |  |  |
| 10 | `last_login_at` | timestamp with time zone | yes |  |  |  |
| 11 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 12 | `organization_id` | uuid | yes |  | FK → `organizations` |  |
| 13 | `org_role` | character varying(16) | no | `'viewer'::character varying` |  |  |
| 14 | `officer_id` | uuid | yes |  | FK → `officer_registry`, UQ |  |
| 15 | `org_role_since` | timestamp with time zone | yes |  |  |  |
| 16 | `must_change_password` | boolean | no | `false` |  | yes |
| 17 | `email` | character varying(200) | yes |  |  | yes |
| 18 | `phone` | character varying(40) | yes |  |  | yes |
| 19 | `job_title` | character varying(100) | yes |  |  |  |
| 20 | `profile_updated_at` | timestamp with time zone | yes |  |  |  |
| 21 | `photo_data` | bytea | yes |  |  | yes |
| 22 | `photo_updated_at` | timestamp with time zone | yes |  |  | yes |

Personal or sensitive columns: `password_hash`, `must_change_password`, `email`, `phone`, `photo_data`, `photo_updated_at`.

**Rules (constraints)**

- Foreign key `fk_users_officer_id_officer_registry`: `FOREIGN KEY (officer_id) REFERENCES officer_registry(id)`
- Foreign key `fk_users_organization_id_organizations`: `FOREIGN KEY (organization_id) REFERENCES organizations(id)`
- Unique `uq_users_officer_id`: `UNIQUE (officer_id)`
- Unique `uq_users_username`: `UNIQUE (username)`
- Check `ck_users_clearance_allowed`: `CHECK (clearance IN ('public', 'internal', 'restricted', 'confidential'))`
- Check `ck_users_org_role_allowed`: `CHECK (org_role IN ('super_admin', 'administrator', 'supervisor', 'investigator', 'sub_investigator', 'analyst', 'viewer'))`
- Check `ck_users_role_allowed`: `CHECK (role IN ('viewer', 'analyst', 'admin'))`

**Indexes** (besides the primary key)

- `ix_users_organization_id`: `USING btree (organization_id)`
- `uq_users_officer_id` (unique): `USING btree (officer_id)`
- `uq_users_username` (unique): `USING btree (username)`

<a id="public-user_stations"></a>
### `public.user_stations`

*Table, 6 rows, 72 kB, 7 columns.*

Which station a user may see (an Administrator several, a Supervisor or Investigator one; a Super Admin needs none). Only its status fields can change.

**When it is stored & where it's read**

- **Stored:** When an account is created, and when an admin changes a user's stations.
- **Read:** Access checks ("my stations"), the colleague picker when building a case team, and the people and station dashboards.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `user_id` | uuid | no |  | FK → `users` |  |
| 3 | `station_id` | uuid | no |  | FK → `police_stations` |  |
| 4 | `assigned_by` | uuid | yes |  | FK → `users` |  |
| 5 | `assigned_at` | timestamp with time zone | no | `now()` |  |  |
| 6 | `revoked_by` | uuid | yes |  | FK → `users` |  |
| 7 | `revoked_at` | timestamp with time zone | yes |  |  |  |

**Rules (constraints)**

- Foreign key `fk_user_stations_assigned_by_users`: `FOREIGN KEY (assigned_by) REFERENCES users(id)`
- Foreign key `fk_user_stations_revoked_by_users`: `FOREIGN KEY (revoked_by) REFERENCES users(id)`
- Foreign key `fk_user_stations_station_id_police_stations`: `FOREIGN KEY (station_id) REFERENCES police_stations(id)`
- Foreign key `fk_user_stations_user_id_users`: `FOREIGN KEY (user_id) REFERENCES users(id)`

**Indexes** (besides the primary key)

- `ix_user_stations_station_id`: `USING btree (station_id)`
- `ix_user_stations_user_id`: `USING btree (user_id)`
- `uq_user_stations_active` (unique): `USING btree (user_id, station_id) WHERE (revoked_at IS NULL)`

**Triggers**

- `cm_user_stations_status_only` (BEFORE DELETE, UPDATE (per row)): Refuses DELETE; on UPDATE only `revoked_by`, `revoked_at` may change.

<a id="public-user_mfa"></a>
### `public.user_mfa`

*Table, 0 rows, 16 kB, 5 columns.*

A user's two-step verification (TOTP, phase CM-7)

**When it is stored & where it's read**

- **Stored:** When a user sets up two-step verification (start, confirm) or turns it off.
- **Read:** At login, the second step checks the code against this secret; the account page shows whether it is on.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `user_id` | uuid | no |  | PK, FK → `users` |  |
| 2 | `secret_encrypted` | text | no |  |  | yes |
| 3 | `confirmed_at` | timestamp with time zone | yes |  |  |  |
| 4 | `last_step` | bigint | yes |  |  |  |
| 5 | `created_at` | timestamp with time zone | no | `now()` |  |  |

Personal or sensitive columns: `secret_encrypted`.

**Rules (constraints)**

- Foreign key `fk_user_mfa_user_id_users`: `FOREIGN KEY (user_id) REFERENCES users(id)`

<a id="public-authorization_events"></a>
### `public.authorization_events`

*Table, 26 rows, 64 kB, 10 columns.*

A change to who may access a case, or to an account's role, stations or password. Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** Each time case access is given or used, or an account's role, stations or password changes (also by the `create_user` script).
- **Read:** The case's Access history, for the team and for admins.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `organization_id` | uuid | no |  | FK → `organizations` |  |
| 3 | `case_family_id` | uuid | yes |  | FK → `case_families` |  |
| 4 | `user_id` | uuid | no |  | FK → `users` |  |
| 5 | `change` | character varying(32) | no |  |  |  |
| 6 | `old_value` | character varying(64) | yes |  |  |  |
| 7 | `new_value` | character varying(64) | yes |  |  |  |
| 8 | `actor_id` | uuid | no |  | FK → `users` |  |
| 9 | `reason` | text | yes |  |  |  |
| 10 | `at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_authorization_events_actor_id_users`: `FOREIGN KEY (actor_id) REFERENCES users(id)`
- Foreign key `fk_authorization_events_case_family_id_case_families`: `FOREIGN KEY (case_family_id) REFERENCES case_families(id)`
- Foreign key `fk_authorization_events_organization_id_organizations`: `FOREIGN KEY (organization_id) REFERENCES organizations(id)`
- Foreign key `fk_authorization_events_user_id_users`: `FOREIGN KEY (user_id) REFERENCES users(id)`
- Check `ck_authorization_events_change_allowed`: `CHECK (change IN ('membership_granted', 'membership_revoked', 'account_created', 'role_changed', 'station_granted', 'station_revoked', 'password_reset', 'account_deactivated', 'account_reactivated', 'clearance_changed'))`

**Indexes** (besides the primary key)

- `ix_authorization_events_case`: `USING btree (case_family_id, id)`
- `ix_authorization_events_user_id`: `USING btree (user_id)`

**Triggers**

- `cm_authorization_events_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-case_access_grants"></a>
### `public.case_access_grants`

*Table, 0 rows, 40 kB, 7 columns.*

Need-to-know access to one case above the user's clearance.

**When it is stored & where it's read**

- **Stored:** Only by the command-line script `scripts/grant_access.py`; there is no screen for it.
- **Read:** Every access check, so a user can open that one case above their clearance.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `case_id` | uuid | no |  | FK → `cases`, UQ |  |
| 3 | `user_id` | uuid | no |  | FK → `users`, UQ |  |
| 4 | `reason` | text | no |  |  |  |
| 5 | `granted_by` | character varying(64) | no |  |  |  |
| 6 | `expires_at` | timestamp with time zone | yes |  |  |  |
| 7 | `created_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_case_access_grants_case_id_cases`: `FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE`
- Foreign key `fk_case_access_grants_user_id_users`: `FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`
- Unique `uq_case_access_grants_case_id_user_id`: `UNIQUE (case_id, user_id)`

**Indexes** (besides the primary key)

- `ix_case_access_grants_case_id`: `USING btree (case_id)`
- `ix_case_access_grants_user_id`: `USING btree (user_id)`
- `uq_case_access_grants_case_id_user_id` (unique): `USING btree (case_id, user_id)`

<a id="public-case_families"></a>
### `public.case_families`

*Table, 8 rows, 152 kB, 23 columns.*

One investigation for its whole life. Only its status fields can change.

**When it is stored & where it's read**

- **Stored:** A user creates a new case; status, number and details change later through case actions.
- **Read:** Case lists, case pages, dashboards, every access check, and when CDR or IPDR opens a case.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `organization_id` | uuid | no |  | FK → `organizations`, UQ |  |
| 3 | `display_id` | character varying(32) | no |  | UQ |  |
| 4 | `year` | integer | no |  | UQ |  |
| 5 | `sequence` | integer | no |  | UQ |  |
| 6 | `title` | character varying(300) | no |  |  |  |
| 7 | `case_type` | character varying(64) | no |  |  |  |
| 8 | `description` | text | no |  |  |  |
| 9 | `priority` | character varying(16) | no |  |  |  |
| 10 | `classification` | character varying(16) | no |  |  |  |
| 11 | `jurisdiction` | character varying(200) | yes |  |  |  |
| 12 | `supervisor_id` | uuid | yes |  | FK → `users` |  |
| 13 | `created_by` | uuid | no |  | FK → `users` |  |
| 14 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 15 | `workflow_status` | character varying(32) | no |  |  |  |
| 16 | `official_status` | character varying(64) | yes |  |  |  |
| 17 | `station_id` | uuid | no |  | FK → `police_stations` |  |
| 18 | `description_html` | text | yes |  |  |  |
| 19 | `reported_by_unknown` | boolean | no | `false` |  |  |
| 20 | `reported_by_name` | character varying(200) | yes |  |  | yes |
| 21 | `reported_by_phone` | character varying(40) | yes |  |  | yes |
| 22 | `reported_by_email` | character varying(200) | yes |  |  | yes |
| 23 | `reported_by_address` | character varying(500) | yes |  |  | yes |

Personal or sensitive columns: `reported_by_phone`, `reported_by_email`, `reported_by_address`, `reported_by_name`.

**Rules (constraints)**

- Foreign key `fk_case_families_created_by_users`: `FOREIGN KEY (created_by) REFERENCES users(id)`
- Foreign key `fk_case_families_organization_id_organizations`: `FOREIGN KEY (organization_id) REFERENCES organizations(id)`
- Foreign key `fk_case_families_station_id_police_stations`: `FOREIGN KEY (station_id) REFERENCES police_stations(id)`
- Foreign key `fk_case_families_supervisor_id_users`: `FOREIGN KEY (supervisor_id) REFERENCES users(id)`
- Unique `uq_case_families_organization_id_display_id`: `UNIQUE (organization_id, display_id)`
- Unique `uq_case_families_organization_id_year_sequence`: `UNIQUE (organization_id, year, sequence)`
- Check `ck_case_families_classification_allowed`: `CHECK (classification IN ('public', 'internal', 'restricted', 'confidential'))`
- Check `ck_case_families_priority_allowed`: `CHECK (priority IN ('low', 'medium', 'high', 'critical'))`
- Check `ck_case_families_workflow_status_allowed`: `CHECK (workflow_status IN ('registered', 'open', 'under_investigation', 'pending_evidence', 'pending_review', 'approved_for_reporting', 'investigation_completed', 'closed', 'archived', 'reopened'))`

**Indexes** (besides the primary key)

- `ix_case_families_organization_id`: `USING btree (organization_id)`
- `ix_case_families_station_id`: `USING btree (station_id)`
- `uq_case_families_organization_id_display_id` (unique): `USING btree (organization_id, display_id)`
- `uq_case_families_organization_id_year_sequence` (unique): `USING btree (organization_id, year, sequence)`

**Triggers**

- `cm_case_families_status_only` (BEFORE DELETE, UPDATE (per row)): Refuses DELETE; on UPDATE only `workflow_status`, `official_status`, `supervisor_id`, `display_id` may change.

<a id="public-case_members"></a>
### `public.case_members`

*Table, 10 rows, 88 kB, 8 columns.*

A person's part in one case. Only its status fields can change.

**When it is stored & where it's read**

- **Stored:** The creator becomes lead when the case is created; the lead adds or removes officers or hands the lead role to someone else.
- **Read:** Every access check (is this user on the team?), the case Team tab, case chat, dashboards, and notices for legal holds and imports.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `case_family_id` | uuid | no |  | FK → `case_families` |  |
| 3 | `user_id` | uuid | no |  | FK → `users` |  |
| 4 | `role` | character varying(16) | no |  |  |  |
| 5 | `granted_by` | uuid | no |  | FK → `users` |  |
| 6 | `granted_at` | timestamp with time zone | no | `now()` |  |  |
| 7 | `revoked_by` | uuid | yes |  | FK → `users` |  |
| 8 | `revoked_at` | timestamp with time zone | yes |  |  |  |

**Rules (constraints)**

- Foreign key `fk_case_members_case_family_id_case_families`: `FOREIGN KEY (case_family_id) REFERENCES case_families(id)`
- Foreign key `fk_case_members_granted_by_users`: `FOREIGN KEY (granted_by) REFERENCES users(id)`
- Foreign key `fk_case_members_revoked_by_users`: `FOREIGN KEY (revoked_by) REFERENCES users(id)`
- Foreign key `fk_case_members_user_id_users`: `FOREIGN KEY (user_id) REFERENCES users(id)`
- Check `ck_case_members_role_allowed`: `CHECK (role IN ('lead', 'sub_investigator', 'analyst', 'viewer'))`

**Indexes** (besides the primary key)

- `ix_case_members_case_family_id`: `USING btree (case_family_id)`
- `ix_case_members_user_id`: `USING btree (user_id)`
- `uq_case_members_one_active` (unique): `USING btree (case_family_id, user_id) WHERE (revoked_at IS NULL)`
- `uq_case_members_one_lead` (unique): `USING btree (case_family_id) WHERE (((role)::text = 'lead'::text) AND (revoked_at IS NULL))`

**Triggers**

- `cm_case_members_status_only` (BEFORE DELETE, UPDATE (per row)): Refuses DELETE; on UPDATE only `revoked_by`, `revoked_at` may change.

<a id="public-case_folders"></a>
### `public.case_folders`

*Table, 73 rows, 88 kB, 6 columns.*

A folder of a case. Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** The standard folders are created with the case; users add more; some actions create a folder when it is needed.
- **Read:** Showing a case's files, adding or revising notes, adding evidence and withdrawing files.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `case_family_id` | uuid | no |  | FK → `case_families` |  |
| 3 | `name` | character varying(100) | no |  |  |  |
| 4 | `system` | boolean | no | `false` |  |  |
| 5 | `added_by` | uuid | no |  | FK → `users` |  |
| 6 | `added_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_case_folders_added_by_users`: `FOREIGN KEY (added_by) REFERENCES users(id)`
- Foreign key `fk_case_folders_case_family_id_case_families`: `FOREIGN KEY (case_family_id) REFERENCES case_families(id)`

**Indexes** (besides the primary key)

- `ix_case_folders_case_family_id`: `USING btree (case_family_id)`
- `uq_case_folders_name` (unique): `USING btree (case_family_id, lower((name)::text))`

**Triggers**

- `cm_case_folders_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-case_entries"></a>
### `public.case_entries`

*Table, 27 rows, 96 kB, 12 columns.*

One entry of a case's history. Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** Automatically: one entry for every change to a case (created, notes, evidence, status, team...).
- **Read:** The case History tab, dashboard and admin totals, and the chain check that detects a changed row.
- **Automatic:** Append-only: database triggers refuse UPDATE and DELETE.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `case_family_id` | uuid | no |  | FK → `case_families`, UQ |  |
| 3 | `seq` | integer | no |  | UQ |  |
| 4 | `kind` | character varying(24) | no |  |  |  |
| 5 | `actor_id` | uuid | no |  | FK → `users` |  |
| 6 | `at` | timestamp with time zone | no |  |  |  |
| 7 | `subject_type` | character varying(24) | yes |  |  |  |
| 8 | `subject_id` | character varying(64) | yes |  |  |  |
| 9 | `summary` | text | no |  |  |  |
| 10 | `details` | jsonb | no | `'{}'::jsonb` |  |  |
| 11 | `prev_hash` | character varying(64) | yes |  |  |  |
| 12 | `entry_hash` | character varying(64) | no |  |  |  |

**Rules (constraints)**

- Foreign key `fk_case_entries_actor_id_users`: `FOREIGN KEY (actor_id) REFERENCES users(id)`
- Foreign key `fk_case_entries_case_family_id_case_families`: `FOREIGN KEY (case_family_id) REFERENCES case_families(id)`
- Unique `uq_case_entries_case_family_id_seq`: `UNIQUE (case_family_id, seq)`
- Check `ck_case_entries_kind_allowed`: `CHECK (kind IN ('case_registered', 'folder_added', 'note_added', 'note_revised', 'evidence_added', 'file_withdrawn', 'file_sealed', 'file_unsealed', 'status_changed', 'reference_added', 'member_added', 'member_removed', 'lead_changed', 'link_added', 'import_added', 'timeline_generated', 'report_generated', 'case_renumbered'))`

**Indexes** (besides the primary key)

- `ix_case_entries_case_family_id`: `USING btree (case_family_id)`
- `uq_case_entries_case_family_id_seq` (unique): `USING btree (case_family_id, seq)`

**Triggers**

- `cm_case_entries_in_order` (BEFORE INSERT (per row)): Accepts a case history entry only if it is exactly the next number for its case and carries the previous entry's hash.
- `cm_case_entries_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-case_status_events"></a>
### `public.case_status_events`

*Table, 14 rows, 48 kB, 8 columns.*

Every change of one of the four statuses. Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** When a case is created, when its status changes, and when an item is sealed.
- **Read:** The case detail page, dashboards (date closed), and the retention review (how long since the case closed).

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `case_family_id` | uuid | no |  | FK → `case_families` |  |
| 3 | `field` | character varying(16) | no |  |  |  |
| 4 | `old_value` | character varying(64) | yes |  |  |  |
| 5 | `new_value` | character varying(64) | no |  |  |  |
| 6 | `actor_id` | uuid | no |  | FK → `users` |  |
| 7 | `reason` | text | yes |  |  |  |
| 8 | `at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_case_status_events_actor_id_users`: `FOREIGN KEY (actor_id) REFERENCES users(id)`
- Foreign key `fk_case_status_events_case_family_id_case_families`: `FOREIGN KEY (case_family_id) REFERENCES case_families(id)`
- Check `ck_case_status_events_field_allowed`: `CHECK (field IN ('workflow', 'official', 'seal'))`

**Indexes** (besides the primary key)

- `ix_case_status_events_case_family_id`: `USING btree (case_family_id)`

**Triggers**

- `cm_case_status_events_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-case_official_references"></a>
### `public.case_official_references`

*Table, 5 rows, 40 kB, 9 columns.*

An official reference (FIR, complaint, court case number). Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** When a case is created with references, or a user adds one later.
- **Read:** Case summaries and labels, search by reference, the case timeline, and the case record the chat assistant reads.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `case_family_id` | uuid | no |  | FK → `case_families` |  |
| 3 | `ref_type` | character varying(32) | no |  |  |  |
| 4 | `number` | character varying(64) | no |  |  |  |
| 5 | `issuing_authority` | character varying(200) | yes |  |  |  |
| 6 | `ref_date` | date | yes |  |  |  |
| 7 | `source` | character varying(64) | no | `'manual'::character varying` |  |  |
| 8 | `recorded_by` | uuid | no |  | FK → `users` |  |
| 9 | `recorded_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_case_official_references_case_family_id_case_families`: `FOREIGN KEY (case_family_id) REFERENCES case_families(id)`
- Foreign key `fk_case_official_references_recorded_by_users`: `FOREIGN KEY (recorded_by) REFERENCES users(id)`

**Indexes** (besides the primary key)

- `ix_case_official_references_case_family_id`: `USING btree (case_family_id)`

**Triggers**

- `cm_case_official_references_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-case_number_changes"></a>
### `public.case_number_changes`

*Table, 0 rows, 32 kB, 8 columns.*

A change of a case's number (KH-2026-0001 -> ...), made by whoever oversees the case. Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** When a case's number is changed.
- **Read:** Case search (old numbers still match), the case detail page, and the check that a number is not reused.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `case_family_id` | uuid | no |  | FK → `case_families` |  |
| 3 | `organization_id` | uuid | no |  | FK → `organizations` |  |
| 4 | `old_number` | character varying(32) | no |  |  |  |
| 5 | `new_number` | character varying(32) | no |  |  |  |
| 6 | `reason` | text | no |  |  |  |
| 7 | `changed_by` | uuid | no |  | FK → `users` |  |
| 8 | `changed_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_case_number_changes_case_family_id_case_families`: `FOREIGN KEY (case_family_id) REFERENCES case_families(id)`
- Foreign key `fk_case_number_changes_changed_by_users`: `FOREIGN KEY (changed_by) REFERENCES users(id)`
- Foreign key `fk_case_number_changes_organization_id_organizations`: `FOREIGN KEY (organization_id) REFERENCES organizations(id)`

**Indexes** (besides the primary key)

- `ix_case_number_changes_case_family_id`: `USING btree (case_family_id)`
- `ix_case_number_changes_old`: `USING btree (organization_id, old_number)`

**Triggers**

- `cm_case_number_changes_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-case_links"></a>
### `public.case_links`

*Table, 0 rows, 40 kB, 10 columns.*

The index of case links (links.py). Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** A user links a case to another case or to a historical judgment.
- **Read:** The case Links panel; imports from outside systems use it to find linked cases.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `organization_id` | uuid | no |  | FK → `organizations` |  |
| 3 | `case_family_id` | uuid | no |  | FK → `case_families` |  |
| 4 | `artifact_id` | uuid | no |  | FK → `artifacts`, UQ |  |
| 5 | `target_family_id` | uuid | yes |  | FK → `case_families` |  |
| 6 | `knowledge_case_id` | uuid | yes |  | FK → `cases` |  |
| 7 | `link_type` | character varying(32) | no |  |  |  |
| 8 | `reason` | text | no |  |  |  |
| 9 | `created_by` | uuid | no |  | FK → `users` |  |
| 10 | `created_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_case_links_artifact_id_artifacts`: `FOREIGN KEY (artifact_id) REFERENCES artifacts(id)`
- Foreign key `fk_case_links_case_family_id_case_families`: `FOREIGN KEY (case_family_id) REFERENCES case_families(id)`
- Foreign key `fk_case_links_created_by_users`: `FOREIGN KEY (created_by) REFERENCES users(id)`
- Foreign key `fk_case_links_knowledge_case_id_cases`: `FOREIGN KEY (knowledge_case_id) REFERENCES cases(id)`
- Foreign key `fk_case_links_organization_id_organizations`: `FOREIGN KEY (organization_id) REFERENCES organizations(id)`
- Foreign key `fk_case_links_target_family_id_case_families`: `FOREIGN KEY (target_family_id) REFERENCES case_families(id)`
- Unique `uq_case_links_artifact_id`: `UNIQUE (artifact_id)`
- Check `ck_case_links_link_type_allowed`: `CHECK (link_type IN ('related', 'same_person', 'same_victim', 'same_method', 'shared_evidence', 'same_place', 'possible_duplicate', 'part_of'))`
- Check `ck_case_links_not_itself`: `CHECK (((target_family_id IS NULL) OR (target_family_id <> case_family_id)))`
- Check `ck_case_links_one_target`: `CHECK (((target_family_id IS NULL) <> (knowledge_case_id IS NULL)))`

**Indexes** (besides the primary key)

- `ix_case_links_case_family_id`: `USING btree (case_family_id)`
- `ix_case_links_target_family_id`: `USING btree (target_family_id)`
- `uq_case_links_artifact_id` (unique): `USING btree (artifact_id)`

**Triggers**

- `cm_case_links_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-investigation_tasks"></a>
### `public.investigation_tasks`

*Table, 0 rows, 40 kB, 11 columns.*

A task on a case's board. Only its status fields can change.

**When it is stored & where it's read**

- **Stored:** A user creates a task on a case's board; status and assignee changes update it.
- **Read:** The case task board, My tasks, task details, comments on tasks, dashboards and the admin overview.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `case_family_id` | uuid | no |  | FK → `case_families`, UQ |  |
| 3 | `display_id` | character varying(32) | no |  | UQ |  |
| 4 | `title` | character varying(300) | no |  |  |  |
| 5 | `description` | text | yes |  |  |  |
| 6 | `assignee_id` | uuid | yes |  | FK → `users` |  |
| 7 | `due_at` | timestamp with time zone | yes |  |  |  |
| 8 | `status` | character varying(16) | no |  |  |  |
| 9 | `version` | integer | no | `0` |  |  |
| 10 | `created_by` | uuid | no |  | FK → `users` |  |
| 11 | `created_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_investigation_tasks_assignee_id_users`: `FOREIGN KEY (assignee_id) REFERENCES users(id)`
- Foreign key `fk_investigation_tasks_case_family_id_case_families`: `FOREIGN KEY (case_family_id) REFERENCES case_families(id)`
- Foreign key `fk_investigation_tasks_created_by_users`: `FOREIGN KEY (created_by) REFERENCES users(id)`
- Unique `uq_investigation_tasks_case_family_id_display_id`: `UNIQUE (case_family_id, display_id)`
- Check `ck_investigation_tasks_status_allowed`: `CHECK (status IN ('open', 'in_progress', 'done', 'cancelled'))`

**Indexes** (besides the primary key)

- `ix_investigation_tasks_assignee_id`: `USING btree (assignee_id)`
- `ix_investigation_tasks_case_family_id`: `USING btree (case_family_id)`
- `uq_investigation_tasks_case_family_id_display_id` (unique): `USING btree (case_family_id, display_id)`

**Triggers**

- `cm_investigation_tasks_status_only` (BEFORE DELETE, UPDATE (per row)): Refuses DELETE; on UPDATE only `status`, `assignee_id`, `version` may change.

<a id="public-task_events"></a>
### `public.task_events`

*Table, 0 rows, 24 kB, 8 columns.*

Every change of a task (created, status, assignee). Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** When a task is created, assigned to someone, or its status changes.
- **Read:** The task's detail page (its history).

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `task_id` | uuid | no |  | FK → `investigation_tasks` |  |
| 3 | `field` | character varying(16) | no |  |  |  |
| 4 | `old_value` | character varying(64) | yes |  |  |  |
| 5 | `new_value` | character varying(64) | yes |  |  |  |
| 6 | `actor_id` | uuid | no |  | FK → `users` |  |
| 7 | `reason` | text | yes |  |  |  |
| 8 | `at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_task_events_actor_id_users`: `FOREIGN KEY (actor_id) REFERENCES users(id)`
- Foreign key `fk_task_events_task_id_investigation_tasks`: `FOREIGN KEY (task_id) REFERENCES investigation_tasks(id)`

**Indexes** (besides the primary key)

- `ix_task_events_task_id`: `USING btree (task_id)`

**Triggers**

- `cm_task_events_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-comments"></a>
### `public.comments`

*Table, 0 rows, 24 kB, 8 columns.*

A comment on a case, an exhibit, a note or a task. Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** A user adds a comment.
- **Read:** The comment list under the case, exhibit, note or task.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `case_family_id` | uuid | no |  | FK → `case_families` |  |
| 3 | `target_type` | character varying(16) | no |  |  |  |
| 4 | `target_id` | character varying(64) | no |  |  |  |
| 5 | `author_id` | uuid | no |  | FK → `users` |  |
| 6 | `body` | text | no |  |  |  |
| 7 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 8 | `replaces_comment_id` | uuid | yes |  | FK → `comments` |  |

**Rules (constraints)**

- Foreign key `fk_comments_author_id_users`: `FOREIGN KEY (author_id) REFERENCES users(id)`
- Foreign key `fk_comments_case_family_id_case_families`: `FOREIGN KEY (case_family_id) REFERENCES case_families(id)`
- Foreign key `fk_comments_replaces_comment_id_comments`: `FOREIGN KEY (replaces_comment_id) REFERENCES comments(id)`
- Check `ck_comments_target_type_allowed`: `CHECK (target_type IN ('case', 'evidence', 'artifact', 'task'))`

**Indexes** (besides the primary key)

- `ix_comments_target`: `USING btree (case_family_id, target_type, target_id)`

**Triggers**

- `cm_comments_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-notifications"></a>
### `public.notifications`

*Table, 23 rows, 48 kB, 7 columns.*

A notice for one user. Only its status fields can change.

**When it is stored & where it's read**

- **Stored:** When something concerns a user (added to a team, task assigned, chat message, legal hold, a CDR evidence mismatch); marked read when opened.
- **Read:** The notification bell and list, and the live update stream.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `user_id` | uuid | no |  | FK → `users` |  |
| 3 | `kind` | character varying(48) | no |  |  |  |
| 4 | `case_family_id` | uuid | yes |  | FK → `case_families` |  |
| 5 | `payload` | jsonb | no | `'{}'::jsonb` |  |  |
| 6 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 7 | `read_at` | timestamp with time zone | yes |  |  |  |

**Rules (constraints)**

- Foreign key `fk_notifications_case_family_id_case_families`: `FOREIGN KEY (case_family_id) REFERENCES case_families(id)`
- Foreign key `fk_notifications_user_id_users`: `FOREIGN KEY (user_id) REFERENCES users(id)`

**Indexes** (besides the primary key)

- `ix_notifications_user`: `USING btree (user_id, id)`

**Triggers**

- `cm_notifications_status_only` (BEFORE DELETE, UPDATE (per row)): Refuses DELETE; on UPDATE only `read_at` may change.

<a id="public-case_messages"></a>
### `public.case_messages`

*Table, 2 rows, 64 kB, 6 columns.*

A message between people on a case's team: to the whole team (recipient empty) or privately to one member.

**When it is stored & where it's read**

- **Stored:** A team member sends a message in the case chat.
- **Read:** The case chat: conversations and their messages.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `case_family_id` | uuid | no |  | FK → `case_families` |  |
| 3 | `sender_id` | uuid | no |  | FK → `users` |  |
| 4 | `recipient_id` | uuid | yes |  | FK → `users` |  |
| 5 | `body` | text | no |  |  |  |
| 6 | `created_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_case_messages_case_family_id_case_families`: `FOREIGN KEY (case_family_id) REFERENCES case_families(id)`
- Foreign key `fk_case_messages_recipient_id_users`: `FOREIGN KEY (recipient_id) REFERENCES users(id)`
- Foreign key `fk_case_messages_sender_id_users`: `FOREIGN KEY (sender_id) REFERENCES users(id)`
- Check `ck_case_messages_body_length`: `CHECK (((char_length(btrim(body)) >= 1) AND (char_length(btrim(body)) <= 4000)))`
- Check `ck_case_messages_not_to_oneself`: `CHECK (((recipient_id IS NULL) OR (recipient_id <> sender_id)))`

**Indexes** (besides the primary key)

- `ix_case_messages_case`: `USING btree (case_family_id, id)`
- `ix_case_messages_direct`: `USING btree (case_family_id, sender_id, recipient_id, id)`

**Triggers**

- `cm_case_messages_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-case_chat_reads"></a>
### `public.case_chat_reads`

*Table, 2 rows, 40 kB, 6 columns.*

How far one person has read one conversation of one case ("group" or the other person's id)

**When it is stored & where it's read**

- **Stored:** When a user opens a case conversation (marks it read).
- **Read:** Unread message counts.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `user_id` | uuid | no |  | FK → `users`, UQ |  |
| 3 | `case_family_id` | uuid | no |  | FK → `case_families`, UQ |  |
| 4 | `thread` | character varying(40) | no |  | UQ |  |
| 5 | `last_read_id` | bigint | no | `'0'::bigint` |  |  |
| 6 | `updated_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_case_chat_reads_case_family_id_case_families`: `FOREIGN KEY (case_family_id) REFERENCES case_families(id)`
- Foreign key `fk_case_chat_reads_user_id_users`: `FOREIGN KEY (user_id) REFERENCES users(id)`
- Unique `uq_case_chat_reads_user_id_case_family_id_thread`: `UNIQUE (user_id, case_family_id, thread)`

**Indexes** (besides the primary key)

- `uq_case_chat_reads_user_id_case_family_id_thread` (unique): `USING btree (user_id, case_family_id, thread)`

<a id="public-artifacts"></a>
### `public.artifacts`

*Table, 18 rows, 80 kB, 16 columns.*

A note, analysis, summary… as a whole, in one folder of the case; its content is in its versions. Only its status fields can change.

**When it is stored & where it's read**

- **Stored:** A user writes a new note, analysis or summary in a case folder.
- **Read:** The case files list, revising and sealing notes, case reports, and access checks for hidden items.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `case_family_id` | uuid | no |  | FK → `case_families`, UQ |  |
| 3 | `display_id` | character varying(32) | no |  | UQ |  |
| 4 | `artifact_type` | character varying(32) | no |  |  |  |
| 5 | `title` | character varying(300) | no |  |  |  |
| 6 | `created_by` | uuid | no |  | FK → `users` |  |
| 7 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 8 | `sealed` | boolean | no | `false` |  |  |
| 9 | `sealed_reason` | text | yes |  |  |  |
| 10 | `sealed_by` | uuid | yes |  | FK → `users` |  |
| 11 | `sealed_at` | timestamp with time zone | yes |  |  |  |
| 12 | `folder_id` | uuid | no |  | FK → `case_folders` |  |
| 13 | `status` | character varying(16) | no | `'active'::character varying` |  |  |
| 14 | `withdrawn_reason` | text | yes |  |  |  |
| 15 | `withdrawn_by` | uuid | yes |  | FK → `users` |  |
| 16 | `withdrawn_at` | timestamp with time zone | yes |  |  |  |

**Rules (constraints)**

- Foreign key `fk_artifacts_case_family_id_case_families`: `FOREIGN KEY (case_family_id) REFERENCES case_families(id)`
- Foreign key `fk_artifacts_created_by_users`: `FOREIGN KEY (created_by) REFERENCES users(id)`
- Foreign key `fk_artifacts_folder_id_case_folders`: `FOREIGN KEY (folder_id) REFERENCES case_folders(id)`
- Foreign key `fk_artifacts_sealed_by_users`: `FOREIGN KEY (sealed_by) REFERENCES users(id)`
- Foreign key `fk_artifacts_withdrawn_by_users`: `FOREIGN KEY (withdrawn_by) REFERENCES users(id)`
- Unique `uq_artifacts_case_family_id_display_id`: `UNIQUE (case_family_id, display_id)`
- Check `ck_artifacts_artifact_type_allowed`: `CHECK (artifact_type IN ('case_summary', 'official_references', 'note', 'analysis', 'transcription', 'timeline', 'report', 'import', 'link'))`
- Check `ck_artifacts_status_allowed`: `CHECK (status IN ('active', 'withdrawn'))`

**Indexes** (besides the primary key)

- `ix_artifacts_case_family_id`: `USING btree (case_family_id)`
- `ix_artifacts_folder_id`: `USING btree (folder_id)`
- `uq_artifacts_case_family_id_display_id` (unique): `USING btree (case_family_id, display_id)`

**Triggers**

- `cm_artifacts_status_only` (BEFORE DELETE, UPDATE (per row)): Refuses DELETE; on UPDATE only `sealed`, `sealed_reason`, `sealed_by`, `sealed_at`, `status`, `withdrawn_reason`, `withdrawn_by`, `withdrawn_at` may change.

<a id="public-artifact_versions"></a>
### `public.artifact_versions`

*Table, 19 rows, 152 kB, 9 columns.*

One version of an artifact. Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** Every save or revision of a note adds one version.
- **Read:** Showing a note and its history, case reports, and descriptions of imported findings.
- **Automatic:** Append-only: database triggers refuse UPDATE and DELETE.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `artifact_id` | uuid | no |  | FK → `artifacts`, UQ |  |
| 3 | `version_number` | integer | no |  | UQ |  |
| 4 | `content` | jsonb | no |  |  |  |
| 5 | `content_sha256` | character varying(64) | no |  |  |  |
| 6 | `derived_from` | jsonb | no | `'[]'::jsonb` |  |  |
| 7 | `author_id` | uuid | no |  | FK → `users` |  |
| 8 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 9 | `change_note` | text | yes |  |  |  |

**Rules (constraints)**

- Foreign key `fk_artifact_versions_artifact_id_artifacts`: `FOREIGN KEY (artifact_id) REFERENCES artifacts(id)`
- Foreign key `fk_artifact_versions_author_id_users`: `FOREIGN KEY (author_id) REFERENCES users(id)`
- Unique `uq_artifact_versions_artifact_id_version_number`: `UNIQUE (artifact_id, version_number)`

**Indexes** (besides the primary key)

- `ix_artifact_versions_artifact_id`: `USING btree (artifact_id)`
- `ix_artifact_versions_derived_from`: `USING gin (derived_from)`
- `uq_artifact_versions_artifact_id_version_number` (unique): `USING btree (artifact_id, version_number)`

**Triggers**

- `cm_artifact_versions_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-evidence_items"></a>
### `public.evidence_items`

*Table, 1 rows, 80 kB, 24 columns.*

An original exhibit, in one folder of the case. Only its status fields can change.

**When it is stored & where it's read**

- **Stored:** A user uploads an exhibit into a case folder.
- **Read:** Case files, exhibit pages, access checks, integrity reports and case reports.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `case_family_id` | uuid | no |  | FK → `case_families`, UQ |  |
| 3 | `display_id` | character varying(32) | no |  | UQ |  |
| 4 | `title` | character varying(300) | no |  |  |  |
| 5 | `evidence_type` | character varying(64) | no |  |  |  |
| 6 | `category` | character varying(16) | no |  |  |  |
| 7 | `classification` | character varying(16) | no |  |  |  |
| 8 | `description` | text | yes |  |  |  |
| 9 | `source` | character varying(300) | yes |  |  |  |
| 10 | `collected_at` | timestamp with time zone | yes |  |  |  |
| 11 | `collected_tz` | character varying(6) | yes |  |  |  |
| 12 | `collected_by` | character varying(200) | yes |  |  |  |
| 13 | `collection_authority` | character varying(300) | yes |  |  |  |
| 14 | `created_by` | uuid | no |  | FK → `users` |  |
| 15 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 16 | `sealed` | boolean | no | `false` |  |  |
| 17 | `sealed_reason` | text | yes |  |  |  |
| 18 | `sealed_by` | uuid | yes |  | FK → `users` |  |
| 19 | `sealed_at` | timestamp with time zone | yes |  |  |  |
| 20 | `folder_id` | uuid | no |  | FK → `case_folders` |  |
| 21 | `status` | character varying(16) | no | `'active'::character varying` |  |  |
| 22 | `withdrawn_reason` | text | yes |  |  |  |
| 23 | `withdrawn_by` | uuid | yes |  | FK → `users` |  |
| 24 | `withdrawn_at` | timestamp with time zone | yes |  |  |  |

**Rules (constraints)**

- Foreign key `fk_evidence_items_case_family_id_case_families`: `FOREIGN KEY (case_family_id) REFERENCES case_families(id)`
- Foreign key `fk_evidence_items_created_by_users`: `FOREIGN KEY (created_by) REFERENCES users(id)`
- Foreign key `fk_evidence_items_folder_id_case_folders`: `FOREIGN KEY (folder_id) REFERENCES case_folders(id)`
- Foreign key `fk_evidence_items_sealed_by_users`: `FOREIGN KEY (sealed_by) REFERENCES users(id)`
- Foreign key `fk_evidence_items_withdrawn_by_users`: `FOREIGN KEY (withdrawn_by) REFERENCES users(id)`
- Unique `uq_evidence_items_case_family_id_display_id`: `UNIQUE (case_family_id, display_id)`
- Check `ck_evidence_items_category_allowed`: `CHECK (category IN ('document', 'image', 'audio', 'video', 'archive', 'text', 'data', 'executable', 'binary'))`
- Check `ck_evidence_items_classification_allowed`: `CHECK (classification IN ('public', 'internal', 'restricted', 'confidential'))`
- Check `ck_evidence_items_status_allowed`: `CHECK (status IN ('active', 'withdrawn'))`

**Indexes** (besides the primary key)

- `ix_evidence_items_case_family_id`: `USING btree (case_family_id)`
- `ix_evidence_items_folder_id`: `USING btree (folder_id)`
- `uq_evidence_items_case_family_id_display_id` (unique): `USING btree (case_family_id, display_id)`

**Triggers**

- `cm_evidence_items_status_only` (BEFORE DELETE, UPDATE (per row)): Refuses DELETE; on UPDATE only `sealed`, `sealed_reason`, `sealed_by`, `sealed_at`, `status`, `withdrawn_reason`, `withdrawn_by`, `withdrawn_at` may change.

<a id="public-evidence_versions"></a>
### `public.evidence_versions`

*Table, 1 rows, 64 kB, 12 columns.*

The original version of an exhibit: exactly one per item. Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** Once, when the exhibit is added (the original version).
- **Read:** Exhibit pages, integrity reports, case report previews, the admin overview and `scripts/verify_evidence.py`.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `evidence_item_id` | uuid | no |  | FK → `evidence_items`, UQ |  |
| 3 | `version_number` | integer | no | `1` |  |  |
| 4 | `object_sha256` | character varying(64) | no |  | FK → `evidence_objects` |  |
| 5 | `original_filename` | character varying(255) | no |  |  |  |
| 6 | `display_filename` | character varying(255) | no |  |  |  |
| 7 | `mime_type` | character varying(100) | no |  |  |  |
| 8 | `declared_mime_type` | character varying(100) | yes |  |  |  |
| 9 | `size_bytes` | bigint | no |  |  |  |
| 10 | `active_content` | boolean | no |  |  |  |
| 11 | `uploaded_by` | uuid | no |  | FK → `users` |  |
| 12 | `uploaded_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_evidence_versions_evidence_item_id_evidence_items`: `FOREIGN KEY (evidence_item_id) REFERENCES evidence_items(id)`
- Foreign key `fk_evidence_versions_object_sha256_evidence_objects`: `FOREIGN KEY (object_sha256) REFERENCES evidence_objects(sha256)`
- Foreign key `fk_evidence_versions_uploaded_by_users`: `FOREIGN KEY (uploaded_by) REFERENCES users(id)`
- Unique `uq_evidence_versions_evidence_item_id`: `UNIQUE (evidence_item_id)`
- Check `ck_evidence_versions_original_only`: `CHECK ((version_number = 1))`

**Indexes** (besides the primary key)

- `ix_evidence_versions_object_sha256`: `USING btree (object_sha256)`
- `uq_evidence_versions_evidence_item_id` (unique): `USING btree (evidence_item_id)`

**Triggers**

- `cm_evidence_versions_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-evidence_objects"></a>
### `public.evidence_objects`

*Table, 1 rows, 24 kB, 6 columns.*

The bytes of a file, stored once per SHA-256 in the write-once evidence store (storage.py). Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** When an exhibit is added and its file is stored in the write-once store.
- **Read:** Downloads and integrity checks, the daily sweep, and Case Intelligence indexing of the file.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `sha256` | character varying(64) | no |  | PK |  |
| 2 | `size_bytes` | bigint | no |  |  |  |
| 3 | `mime_type` | character varying(100) | no |  |  |  |
| 4 | `storage_backend` | character varying(16) | no |  |  |  |
| 5 | `storage_key` | character varying(300) | no |  |  |  |
| 6 | `stored_at` | timestamp with time zone | no | `now()` |  |  |

**Triggers**

- `cm_evidence_objects_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-evidence_source_references"></a>
### `public.evidence_source_references`

*Table, 0 rows, 24 kB, 8 columns.*

Where an exhibit came from in another system (provenance). Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** When an exhibit is added with a source in another system.
- **Read:** The exhibit's detail page (where it came from).

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `evidence_version_id` | uuid | no |  | FK → `evidence_versions` |  |
| 3 | `source_system` | character varying(100) | no |  |  |  |
| 4 | `source_record_id` | character varying(200) | yes |  |  |  |
| 5 | `source_hash` | character varying(128) | yes |  |  |  |
| 6 | `original_reference` | text | yes |  |  |  |
| 7 | `imported_by` | uuid | no |  | FK → `users` |  |
| 8 | `imported_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_evidence_source_references_evidence_version_id_evide_f2c9`: `FOREIGN KEY (evidence_version_id) REFERENCES evidence_versions(id)`
- Foreign key `fk_evidence_source_references_imported_by_users`: `FOREIGN KEY (imported_by) REFERENCES users(id)`

**Indexes** (besides the primary key)

- `ix_evidence_source_references_evidence_version_id`: `USING btree (evidence_version_id)`

**Triggers**

- `cm_evidence_source_references_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-evidence_integrity_checks"></a>
### `public.evidence_integrity_checks`

*Table, 8 rows, 56 kB, 8 columns.*

A re-computation of a stored file's SHA-256. Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** The worker's daily evidence sweep, or a user asking to verify an exhibit.
- **Read:** Exhibit pages (last check), integrity reports, and accepting a custody hand-over (is the file intact?).

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `object_sha256` | character varying(64) | no |  | FK → `evidence_objects` |  |
| 3 | `evidence_item_id` | uuid | yes |  | FK → `evidence_items` |  |
| 4 | `checked_at` | timestamp with time zone | no | `now()` |  |  |
| 5 | `checked_by` | uuid | yes |  | FK → `users` |  |
| 6 | `trigger` | character varying(16) | no |  |  |  |
| 7 | `result` | character varying(16) | no |  |  |  |
| 8 | `computed_sha256` | character varying(64) | yes |  |  |  |

**Rules (constraints)**

- Foreign key `fk_evidence_integrity_checks_checked_by_users`: `FOREIGN KEY (checked_by) REFERENCES users(id)`
- Foreign key `fk_evidence_integrity_checks_evidence_item_id_evidence_items`: `FOREIGN KEY (evidence_item_id) REFERENCES evidence_items(id)`
- Foreign key `fk_evidence_integrity_checks_object_sha256_evidence_objects`: `FOREIGN KEY (object_sha256) REFERENCES evidence_objects(sha256)`
- Check `ck_evidence_integrity_checks_result_allowed`: `CHECK (result IN ('match', 'mismatch', 'missing'))`
- Check `ck_evidence_integrity_checks_trigger_allowed`: `CHECK (trigger IN ('manual', 'scheduled', 'download', 'preview', 'acknowledgement', 'upload', 'indexing'))`

**Indexes** (besides the primary key)

- `ix_evidence_integrity_checks_item`: `USING btree (evidence_item_id, id)`
- `ix_evidence_integrity_checks_object`: `USING btree (object_sha256, checked_at)`

**Triggers**

- `cm_evidence_integrity_checks_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-chain_of_custody_events"></a>
### `public.chain_of_custody_events`

*Table, 2 rows, 64 kB, 19 columns.*

One event in an exhibit's chain of custody. Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** When an exhibit is added, handed over, accepted, declined, or opened or downloaded.
- **Read:** The exhibit's custody chain and current holder, evidence views and downloads.
- **Automatic:** Append-only: corrections are new events.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `evidence_item_id` | uuid | no |  | FK → `evidence_items` |  |
| 3 | `evidence_version_id` | uuid | no |  | FK → `evidence_versions` |  |
| 4 | `event_type` | character varying(16) | no |  |  |  |
| 5 | `actor_id` | uuid | no |  | FK → `users` |  |
| 6 | `from_custodian_id` | uuid | yes |  | FK → `users` |  |
| 7 | `from_custodian_name` | character varying(200) | yes |  |  |  |
| 8 | `to_custodian_id` | uuid | yes |  | FK → `users` |  |
| 9 | `to_custodian_name` | character varying(200) | yes |  |  |  |
| 10 | `occurred_at` | timestamp with time zone | no |  |  |  |
| 11 | `occurred_tz` | character varying(6) | yes |  |  |  |
| 12 | `recorded_at` | timestamp with time zone | no | `now()` |  |  |
| 13 | `reason` | text | yes |  |  |  |
| 14 | `method` | character varying(100) | yes |  |  |  |
| 15 | `verification_sha256` | character varying(64) | yes |  |  |  |
| 16 | `related_event_id` | bigint | yes |  | FK → `chain_of_custody_events` |  |
| 17 | `authorization_ref` | character varying(200) | yes |  |  |  |
| 18 | `token_id` | character varying(64) | yes |  | UQ |  |
| 19 | `details` | jsonb | no | `'{}'::jsonb` |  |  |

**Rules (constraints)**

- Foreign key `fk_chain_of_custody_events_actor_id_users`: `FOREIGN KEY (actor_id) REFERENCES users(id)`
- Foreign key `fk_chain_of_custody_events_evidence_item_id_evidence_items`: `FOREIGN KEY (evidence_item_id) REFERENCES evidence_items(id)`
- Foreign key `fk_chain_of_custody_events_evidence_version_id_evidence_408d`: `FOREIGN KEY (evidence_version_id) REFERENCES evidence_versions(id)`
- Foreign key `fk_chain_of_custody_events_from_custodian_id_users`: `FOREIGN KEY (from_custodian_id) REFERENCES users(id)`
- Foreign key `fk_chain_of_custody_events_related_event_id_chain_of_cu_d17e`: `FOREIGN KEY (related_event_id) REFERENCES chain_of_custody_events(id)`
- Foreign key `fk_chain_of_custody_events_to_custodian_id_users`: `FOREIGN KEY (to_custodian_id) REFERENCES users(id)`
- Unique `uq_chain_of_custody_events_token_id`: `UNIQUE (token_id)`
- Check `ck_chain_of_custody_events_event_type_allowed`: `CHECK (event_type IN ('collected', 'ingested', 'transferred', 'acknowledged', 'declined', 'accessed', 'verified', 'sealed', 'unsealed', 'exported'))`

**Indexes** (besides the primary key)

- `ix_chain_of_custody_events_item`: `USING btree (evidence_item_id, id)`
- `uq_chain_of_custody_events_token_id` (unique): `USING btree (token_id)`

**Triggers**

- `cm_chain_of_custody_events_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-report_exports"></a>
### `public.report_exports`

*Table, 1 rows, 96 kB, 17 columns.*

A PDF report generated for a case as of one history entry: the file's SHA-256 and where it is kept. Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** A user generates a signed PDF report for a case.
- **Read:** The case's report list, download links, and "Check a report file".

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `organization_id` | uuid | no |  | FK → `organizations` |  |
| 3 | `case_family_id` | uuid | no |  | FK → `case_families` |  |
| 4 | `artifact_id` | uuid | no |  | FK → `artifacts` |  |
| 5 | `artifact_version_id` | uuid | no |  | FK → `artifact_versions`, UQ |  |
| 6 | `report_type` | character varying(32) | no |  |  |  |
| 7 | `purpose` | text | no |  |  |  |
| 8 | `file_format` | character varying(8) | no |  |  |  |
| 9 | `sha256` | character varying(64) | no |  |  |  |
| 10 | `size_bytes` | bigint | no |  |  |  |
| 11 | `page_count` | integer | no |  |  |  |
| 12 | `storage_backend` | character varying(16) | no |  |  |  |
| 13 | `storage_key` | character varying(300) | no |  |  |  |
| 14 | `withheld_entries` | integer | no |  |  |  |
| 15 | `generated_by` | uuid | no |  | FK → `users` |  |
| 16 | `generated_at` | timestamp with time zone | no | `now()` |  |  |
| 17 | `subject_entry_seq` | integer | no |  |  |  |

**Rules (constraints)**

- Foreign key `fk_report_exports_artifact_id_artifacts`: `FOREIGN KEY (artifact_id) REFERENCES artifacts(id)`
- Foreign key `fk_report_exports_artifact_version_id_artifact_versions`: `FOREIGN KEY (artifact_version_id) REFERENCES artifact_versions(id)`
- Foreign key `fk_report_exports_case_family_id_case_families`: `FOREIGN KEY (case_family_id) REFERENCES case_families(id)`
- Foreign key `fk_report_exports_generated_by_users`: `FOREIGN KEY (generated_by) REFERENCES users(id)`
- Foreign key `fk_report_exports_organization_id_organizations`: `FOREIGN KEY (organization_id) REFERENCES organizations(id)`
- Unique `uq_report_exports_artifact_version_id`: `UNIQUE (artifact_version_id)`
- Check `ck_report_exports_report_type_allowed`: `CHECK (report_type IN ('case_report', 'evidence_register'))`

**Indexes** (besides the primary key)

- `ix_report_exports_artifact_id`: `USING btree (artifact_id)`
- `ix_report_exports_case_family_id`: `USING btree (case_family_id)`
- `ix_report_exports_sha256`: `USING btree (sha256)`
- `uq_report_exports_artifact_version_id` (unique): `USING btree (artifact_version_id)`

**Triggers**

- `cm_report_exports_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-report_verifications"></a>
### `public.report_verifications`

*Table, 18 rows, 40 kB, 7 columns.*

A check of a report file against its recorded hash: the stored copy, or a copy someone submitted. Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** When someone checks a stored report, or uploads a copy in "Check a report file".
- **Read:** The report's check history and report pages.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `report_export_id` | uuid | yes |  | FK → `report_exports` |  |
| 3 | `method` | character varying(16) | no |  |  |  |
| 4 | `result` | character varying(16) | no |  |  |  |
| 5 | `computed_sha256` | character varying(64) | yes |  |  |  |
| 6 | `checked_by` | uuid | yes |  | FK → `users` |  |
| 7 | `checked_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_report_verifications_checked_by_users`: `FOREIGN KEY (checked_by) REFERENCES users(id)`
- Foreign key `fk_report_verifications_report_export_id_report_exports`: `FOREIGN KEY (report_export_id) REFERENCES report_exports(id)`
- Check `ck_report_verifications_method_allowed`: `CHECK (method IN ('stored_copy', 'submitted_copy'))`
- Check `ck_report_verifications_result_allowed`: `CHECK (result IN ('match', 'mismatch', 'missing', 'unknown'))`

**Indexes** (besides the primary key)

- `ix_report_verifications_report`: `USING btree (report_export_id, id)`

**Triggers**

- `cm_report_verifications_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-report_downloads"></a>
### `public.report_downloads`

*Table, 1 rows, 56 kB, 6 columns.*

A report file handed out through a one-time link: the export log. Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** When a one-time download link for a report is used.
- **Read:** The report's history (who downloaded it, when).

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `report_export_id` | uuid | no |  | FK → `report_exports` |  |
| 3 | `token_id` | character varying(64) | no |  | UQ |  |
| 4 | `downloaded_by` | uuid | no |  | FK → `users` |  |
| 5 | `downloaded_at` | timestamp with time zone | no | `now()` |  |  |
| 6 | `verified_sha256` | character varying(64) | yes |  |  |  |

**Rules (constraints)**

- Foreign key `fk_report_downloads_downloaded_by_users`: `FOREIGN KEY (downloaded_by) REFERENCES users(id)`
- Foreign key `fk_report_downloads_report_export_id_report_exports`: `FOREIGN KEY (report_export_id) REFERENCES report_exports(id)`
- Unique `uq_report_downloads_token_id`: `UNIQUE (token_id)`

**Indexes** (besides the primary key)

- `ix_report_downloads_report_export_id`: `USING btree (report_export_id)`
- `uq_report_downloads_token_id` (unique): `USING btree (token_id)`

**Triggers**

- `cm_report_downloads_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-audit_events"></a>
### `public.audit_events`

*Table, 4,141 rows, 1.8 MB, 13 columns.*

Who did what, when.

**When it is stored & where it's read**

- **Stored:** Logins, searches, case actions and admin actions in the main application.
- **Read:** The admin audit log, a case's admin audit, the governance overview and audit checkpoints.
- **Automatic:** The retention job can delete expired entries that are not case history, only when `AUDIT_RETENTION_DAYS` is set.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `occurred_at` | timestamp with time zone | no | `now()` |  |  |
| 3 | `user_id` | uuid | yes |  |  |  |
| 4 | `username` | character varying(64) | yes |  |  |  |
| 5 | `action` | character varying(64) | no |  |  |  |
| 6 | `outcome` | character varying(16) | no |  |  |  |
| 7 | `target_type` | character varying(32) | yes |  |  |  |
| 8 | `target_id` | character varying(128) | yes |  |  |  |
| 9 | `details` | jsonb | no | `'{}'::jsonb` |  |  |
| 10 | `client_ip` | character varying(64) | yes |  |  | yes |
| 11 | `chain_seq` | bigint | yes |  | UQ |  |
| 12 | `prev_hash` | character varying(64) | yes |  |  |  |
| 13 | `hash` | character varying(64) | yes |  |  |  |

Personal or sensitive columns: `client_ip`.

**Rules (constraints)**

- Unique `uq_audit_events_chain_seq`: `UNIQUE (chain_seq)`
- Check `ck_audit_events_outcome_allowed`: `CHECK (outcome IN ('success', 'denied', 'not_found', 'rejected', 'error'))`

**Indexes** (besides the primary key)

- `ix_audit_events_action`: `USING btree (action)`
- `ix_audit_events_occurred_at`: `USING btree (occurred_at)`
- `ix_audit_events_user_id`: `USING btree (user_id)`
- `uq_audit_events_chain_seq` (unique): `USING btree (chain_seq)`

**Triggers**

- `cm_audit_events_chain` (BEFORE INSERT (per row)): Links each Case Management audit event (action `cm.*`) into a SHA-256 hash chain: gives it the next chain number and the previous event's hash. Other events stay outside the chain.
- `cm_audit_events_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses changing or deleting an audit event that is in the chain. Events outside the chain may be deleted (retention).

<a id="public-audit_checkpoints"></a>
### `public.audit_checkpoints`

*Table, 12 rows, 48 kB, 10 columns.*

A signed record of the audit chain at one point, also kept as a file in the write-once store. Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** The worker's scheduled job (or an admin running it by hand) creates a checkpoint.
- **Read:** The governance page and the audit verification.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `chain_seq` | bigint | no |  | UQ |  |
| 3 | `chain_hash` | character varying(64) | no |  |  |  |
| 4 | `signature` | character varying(64) | no |  |  | yes |
| 5 | `key_id` | character varying(16) | no |  |  |  |
| 6 | `reason` | character varying(16) | no |  |  |  |
| 7 | `stored_sha256` | character varying(64) | no |  |  |  |
| 8 | `storage_key` | character varying(300) | no |  |  |  |
| 9 | `created_by` | uuid | yes |  | FK → `users` |  |
| 10 | `created_at` | timestamp with time zone | no | `now()` |  |  |

Personal or sensitive columns: `signature`.

**Rules (constraints)**

- Foreign key `fk_audit_checkpoints_created_by_users`: `FOREIGN KEY (created_by) REFERENCES users(id)`
- Unique `uq_audit_checkpoints_chain_seq`: `UNIQUE (chain_seq)`
- Check `ck_audit_checkpoints_reason_allowed`: `CHECK (reason IN ('manual', 'scheduled'))`

**Indexes** (besides the primary key)

- `uq_audit_checkpoints_chain_seq` (unique): `USING btree (chain_seq)`

**Triggers**

- `cm_audit_checkpoints_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-job_runs"></a>
### `public.job_runs`

*Table, 39 rows, 88 kB, 7 columns.*

One run of a scheduled job of the worker (scripts/worker.py), or of the same check started by hand. Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** Each time the worker runs a scheduled job (checkpoints, chain and evidence checks).
- **Read:** The governance page, the worker (what is due) and `scripts/readiness_check.py`.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `job` | character varying(32) | no |  |  |  |
| 3 | `started_at` | timestamp with time zone | no |  |  |  |
| 4 | `finished_at` | timestamp with time zone | no | `now()` |  |  |
| 5 | `status` | character varying(16) | no |  |  |  |
| 6 | `summary` | jsonb | no | `'{}'::jsonb` |  |  |
| 7 | `started_by` | uuid | yes |  | FK → `users` |  |

**Rules (constraints)**

- Foreign key `fk_job_runs_started_by_users`: `FOREIGN KEY (started_by) REFERENCES users(id)`
- Check `ck_job_runs_status_allowed`: `CHECK (status IN ('ok', 'warning', 'failed'))`

**Indexes** (besides the primary key)

- `ix_job_runs_job`: `USING btree (job, started_at)`

**Triggers**

- `cm_job_runs_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-legal_holds"></a>
### `public.legal_holds`

*Table, 0 rows, 24 kB, 10 columns.*

A legal hold on a case: while it is active, the case can't be archived and no retention decision can be approved. Only its status fields can change.

**When it is stored & where it's read**

- **Stored:** An admin places or releases a legal hold on a case.
- **Read:** Case pages, the governance page, and the retention review (a held case is skipped).

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `organization_id` | uuid | no |  | FK → `organizations` |  |
| 3 | `case_family_id` | uuid | no |  | FK → `case_families` |  |
| 4 | `reason` | text | no |  |  |  |
| 5 | `authority_ref` | character varying(300) | yes |  |  |  |
| 6 | `placed_by` | uuid | no |  | FK → `users` |  |
| 7 | `placed_at` | timestamp with time zone | no | `now()` |  |  |
| 8 | `released_by` | uuid | yes |  | FK → `users` |  |
| 9 | `released_at` | timestamp with time zone | yes |  |  |  |
| 10 | `release_reason` | text | yes |  |  |  |

**Rules (constraints)**

- Foreign key `fk_legal_holds_case_family_id_case_families`: `FOREIGN KEY (case_family_id) REFERENCES case_families(id)`
- Foreign key `fk_legal_holds_organization_id_organizations`: `FOREIGN KEY (organization_id) REFERENCES organizations(id)`
- Foreign key `fk_legal_holds_placed_by_users`: `FOREIGN KEY (placed_by) REFERENCES users(id)`
- Foreign key `fk_legal_holds_released_by_users`: `FOREIGN KEY (released_by) REFERENCES users(id)`

**Indexes** (besides the primary key)

- `ix_legal_holds_case_family_id`: `USING btree (case_family_id)`

**Triggers**

- `cm_legal_holds_status_only` (BEFORE DELETE, UPDATE (per row)): Refuses DELETE; on UPDATE only `released_by`, `released_at`, `release_reason` may change.

<a id="public-retention_policies"></a>
### `public.retention_policies`

*Table, 0 rows, 24 kB, 11 columns.*

How long closed cases are kept before their retention is reviewed. Only its status fields can change.

**When it is stored & where it's read**

- **Stored:** An admin creates or retires a policy.
- **Read:** The retention review that proposes decisions for closed cases.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `organization_id` | uuid | no |  | FK → `organizations`, UQ |  |
| 3 | `code` | character varying(64) | no |  | UQ |  |
| 4 | `name` | character varying(200) | no |  |  |  |
| 5 | `description` | text | yes |  |  |  |
| 6 | `review_after_years` | integer | no |  |  |  |
| 7 | `case_types` | jsonb | no | `'[]'::jsonb` |  |  |
| 8 | `legal_basis` | text | no |  |  |  |
| 9 | `status` | character varying(16) | no |  |  |  |
| 10 | `created_by` | uuid | no |  | FK → `users` |  |
| 11 | `created_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_retention_policies_created_by_users`: `FOREIGN KEY (created_by) REFERENCES users(id)`
- Foreign key `fk_retention_policies_organization_id_organizations`: `FOREIGN KEY (organization_id) REFERENCES organizations(id)`
- Unique `uq_retention_policies_organization_id_code`: `UNIQUE (organization_id, code)`
- Check `ck_retention_policies_status_allowed`: `CHECK (status IN ('active', 'retired'))`

**Indexes** (besides the primary key)

- `uq_retention_policies_organization_id_code` (unique): `USING btree (organization_id, code)`

**Triggers**

- `cm_retention_policies_status_only` (BEFORE DELETE, UPDATE (per row)): Refuses DELETE; on UPDATE only `status` may change.

<a id="public-retention_decisions"></a>
### `public.retention_decisions`

*Table, 0 rows, 24 kB, 14 columns.*

A formal retention decision about one case: proposed by one person, decided by another (two-person rule). Only its status fields can change.

**When it is stored & where it's read**

- **Stored:** When a retention decision is proposed, decided or withdrawn.
- **Read:** The governance and retention pages.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `organization_id` | uuid | no |  | FK → `organizations` |  |
| 3 | `case_family_id` | uuid | no |  | FK → `case_families` |  |
| 4 | `policy_id` | uuid | yes |  | FK → `retention_policies` |  |
| 5 | `action` | character varying(16) | no |  |  |  |
| 6 | `reason` | text | no |  |  |  |
| 7 | `review_on` | date | yes |  |  |  |
| 8 | `transfer_to` | character varying(300) | yes |  |  |  |
| 9 | `proposed_by` | uuid | no |  | FK → `users` |  |
| 10 | `proposed_at` | timestamp with time zone | no | `now()` |  |  |
| 11 | `status` | character varying(16) | no |  |  |  |
| 12 | `decided_by` | uuid | yes |  | FK → `users` |  |
| 13 | `decided_at` | timestamp with time zone | yes |  |  |  |
| 14 | `decision_note` | text | yes |  |  |  |

**Rules (constraints)**

- Foreign key `fk_retention_decisions_case_family_id_case_families`: `FOREIGN KEY (case_family_id) REFERENCES case_families(id)`
- Foreign key `fk_retention_decisions_decided_by_users`: `FOREIGN KEY (decided_by) REFERENCES users(id)`
- Foreign key `fk_retention_decisions_organization_id_organizations`: `FOREIGN KEY (organization_id) REFERENCES organizations(id)`
- Foreign key `fk_retention_decisions_policy_id_retention_policies`: `FOREIGN KEY (policy_id) REFERENCES retention_policies(id)`
- Foreign key `fk_retention_decisions_proposed_by_users`: `FOREIGN KEY (proposed_by) REFERENCES users(id)`
- Check `ck_retention_decisions_action_allowed`: `CHECK (action IN ('retain', 'archive', 'transfer', 'dispose'))`
- Check `ck_retention_decisions_status_allowed`: `CHECK (status IN ('proposed', 'approved', 'rejected', 'withdrawn'))`
- Check `ck_retention_decisions_two_people`: `CHECK (((decided_by IS NULL) OR (decided_by <> proposed_by)))`

**Indexes** (besides the primary key)

- `ix_retention_decisions_case_family_id`: `USING btree (case_family_id)`

**Triggers**

- `cm_retention_decisions_status_only` (BEFORE DELETE, UPDATE (per row)): Refuses DELETE; on UPDATE only `status`, `decided_by`, `decided_at`, `decision_note` may change.

<a id="public-integration_sources"></a>
### `public.integration_sources`

*Table, 1 rows, 64 kB, 17 columns.*

An outside system allowed to add findings to cases (Log Analyzer, CDR/IPDR, OSINT, alerts…), with its access policy. Only its status fields can change.

**When it is stored & where it's read**

- **Stored:** An admin registers a source, rotates its key, or enables or disables it.
- **Read:** Every request from that system (key and policy check), and the sources list.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `organization_id` | uuid | no |  | FK → `organizations`, UQ |  |
| 3 | `code` | character varying(64) | no |  | UQ |  |
| 4 | `name` | character varying(200) | no |  |  |  |
| 5 | `kind` | character varying(32) | no |  |  |  |
| 6 | `description` | text | yes |  |  |  |
| 7 | `legal_basis` | text | yes |  |  |  |
| 8 | `allowed_item_types` | jsonb | no | `'[]'::jsonb` |  |  |
| 9 | `authority_required_for` | jsonb | no | `'[]'::jsonb` |  |  |
| 10 | `min_case_classification` | character varying(16) | no |  |  |  |
| 11 | `fictional` | boolean | no | `false` |  |  |
| 12 | `status` | character varying(16) | no |  |  |  |
| 13 | `key_hash` | character varying(64) | no |  | UQ |  |
| 14 | `key_prefix` | character varying(16) | no |  |  |  |
| 15 | `key_issued_at` | timestamp with time zone | no | `now()` |  |  |
| 16 | `created_by` | uuid | no |  | FK → `users` |  |
| 17 | `created_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_integration_sources_created_by_users`: `FOREIGN KEY (created_by) REFERENCES users(id)`
- Foreign key `fk_integration_sources_organization_id_organizations`: `FOREIGN KEY (organization_id) REFERENCES organizations(id)`
- Unique `uq_integration_sources_key_hash`: `UNIQUE (key_hash)`
- Unique `uq_integration_sources_organization_id_code`: `UNIQUE (organization_id, code)`
- Check `ck_integration_sources_kind_allowed`: `CHECK (kind IN ('log_analyzer', 'alerting', 'telecom', 'osint', 'threat_intel', 'forensic_lab', 'other'))`
- Check `ck_integration_sources_min_case_classification_allowed`: `CHECK (min_case_classification IN ('public', 'internal', 'restricted', 'confidential'))`
- Check `ck_integration_sources_status_allowed`: `CHECK (status IN ('enabled', 'disabled'))`

**Indexes** (besides the primary key)

- `uq_integration_sources_key_hash` (unique): `USING btree (key_hash)`
- `uq_integration_sources_organization_id_code` (unique): `USING btree (organization_id, code)`

**Triggers**

- `cm_integration_sources_status_only` (BEFORE DELETE, UPDATE (per row)): Refuses DELETE; on UPDATE only `status`, `key_hash`, `key_prefix`, `key_issued_at` may change.

<a id="public-integration_source_events"></a>
### `public.integration_source_events`

*Table, 1 rows, 48 kB, 7 columns.*

A change to an integration source: registered, disabled, enabled, key rotated. Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** When a source is registered, enabled, disabled or its key rotated.
- **Read:** The integration sources list.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `source_id` | uuid | no |  | FK → `integration_sources` |  |
| 3 | `event_type` | character varying(16) | no |  |  |  |
| 4 | `actor_id` | uuid | no |  | FK → `users` |  |
| 5 | `reason` | text | yes |  |  |  |
| 6 | `key_prefix` | character varying(16) | yes |  |  |  |
| 7 | `occurred_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_integration_source_events_actor_id_users`: `FOREIGN KEY (actor_id) REFERENCES users(id)`
- Foreign key `fk_integration_source_events_source_id_integration_sources`: `FOREIGN KEY (source_id) REFERENCES integration_sources(id)`
- Check `ck_integration_source_events_event_type_allowed`: `CHECK (event_type IN ('registered', 'disabled', 'enabled', 'key_rotated'))`

**Indexes** (besides the primary key)

- `ix_integration_source_events_source`: `USING btree (source_id, id)`

**Triggers**

- `cm_integration_source_events_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-integration_imports"></a>
### `public.integration_imports`

*Table, 0 rows, 56 kB, 17 columns.*

One finding received from an outside system and added to a case: its provenance. Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** When an outside system sends findings that are added to a case.
- **Read:** Import details, the case timeline, case reports, and the sources list.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `organization_id` | uuid | no |  | FK → `organizations` |  |
| 3 | `source_id` | uuid | no |  | FK → `integration_sources` |  |
| 4 | `case_family_id` | uuid | no |  | FK → `case_families` |  |
| 5 | `artifact_id` | uuid | no |  | FK → `artifacts` |  |
| 6 | `artifact_version_id` | uuid | no |  | FK → `artifact_versions`, UQ |  |
| 7 | `item_type` | character varying(16) | no |  |  |  |
| 8 | `source_record_id` | character varying(200) | no |  |  |  |
| 9 | `source_hash` | character varying(140) | no |  |  |  |
| 10 | `payload_ref` | character varying(500) | yes |  |  |  |
| 11 | `authority_ref` | character varying(300) | yes |  |  |  |
| 12 | `observed_at` | timestamp with time zone | yes |  |  |  |
| 13 | `observed_tz` | character varying(6) | yes |  |  |  |
| 14 | `observed_until` | timestamp with time zone | yes |  |  |  |
| 15 | `key_prefix` | character varying(16) | yes |  |  |  |
| 16 | `imported_by` | uuid | no |  | FK → `users` |  |
| 17 | `imported_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_integration_imports_artifact_id_artifacts`: `FOREIGN KEY (artifact_id) REFERENCES artifacts(id)`
- Foreign key `fk_integration_imports_artifact_version_id_artifact_versions`: `FOREIGN KEY (artifact_version_id) REFERENCES artifact_versions(id)`
- Foreign key `fk_integration_imports_case_family_id_case_families`: `FOREIGN KEY (case_family_id) REFERENCES case_families(id)`
- Foreign key `fk_integration_imports_imported_by_users`: `FOREIGN KEY (imported_by) REFERENCES users(id)`
- Foreign key `fk_integration_imports_organization_id_organizations`: `FOREIGN KEY (organization_id) REFERENCES organizations(id)`
- Foreign key `fk_integration_imports_source_id_integration_sources`: `FOREIGN KEY (source_id) REFERENCES integration_sources(id)`
- Unique `uq_integration_imports_artifact_version_id`: `UNIQUE (artifact_version_id)`
- Check `ck_integration_imports_item_type_allowed`: `CHECK (item_type IN ('log_event', 'alert', 'cdr_result', 'ipdr_result', 'osint', 'indicator', 'report'))`

**Indexes** (besides the primary key)

- `ix_integration_imports_artifact_id`: `USING btree (artifact_id)`
- `ix_integration_imports_case_family_id`: `USING btree (case_family_id)`
- `ix_integration_imports_record`: `USING btree (case_family_id, source_id, source_record_id)`
- `ix_integration_imports_source_id`: `USING btree (source_id)`
- `uq_integration_imports_artifact_version_id` (unique): `USING btree (artifact_version_id)`

**Triggers**

- `cm_integration_imports_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-integration_indicators"></a>
### `public.integration_indicators`

*Table, 0 rows, 32 kB, 7 columns.*

An identifier named by an imported finding (IP, domain, phone, IMEI, IMSI…), to match it across cases. Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** With each import, one row per identifier in the findings.
- **Read:** "Other cases" matching: which cases share the same identifier.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `import_id` | uuid | no |  | FK → `integration_imports`, UQ |  |
| 3 | `organization_id` | uuid | no |  | FK → `organizations` |  |
| 4 | `case_family_id` | uuid | no |  | FK → `case_families` |  |
| 5 | `indicator_type` | character varying(16) | no |  | UQ |  |
| 6 | `value` | character varying(300) | no |  | UQ |  |
| 7 | `created_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_integration_indicators_case_family_id_case_families`: `FOREIGN KEY (case_family_id) REFERENCES case_families(id)`
- Foreign key `fk_integration_indicators_import_id_integration_imports`: `FOREIGN KEY (import_id) REFERENCES integration_imports(id)`
- Foreign key `fk_integration_indicators_organization_id_organizations`: `FOREIGN KEY (organization_id) REFERENCES organizations(id)`
- Unique `uq_integration_indicators_import_id_indicator_type_value`: `UNIQUE (import_id, indicator_type, value)`
- Check `ck_integration_indicators_indicator_type_allowed`: `CHECK (indicator_type IN ('ip', 'domain', 'url', 'email', 'phone', 'imei', 'imsi', 'account', 'file_hash'))`

**Indexes** (besides the primary key)

- `ix_integration_indicators_import_id`: `USING btree (import_id)`
- `ix_integration_indicators_value`: `USING btree (organization_id, indicator_type, value)`
- `uq_integration_indicators_import_id_indicator_type_value` (unique): `USING btree (import_id, indicator_type, value)`

**Triggers**

- `cm_integration_indicators_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-object_texts"></a>
### `public.object_texts`

*Table, 18 rows, 32 kB, 12 columns.*

The text of one content, read once (Case Intelligence's index). Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** When Case Intelligence indexes a new note or exhibit (in the background).
- **Read:** Re-indexing and the text shown by search inside a case.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `source_kind` | character varying(16) | no |  | PK |  |
| 2 | `sha256` | character varying(64) | no |  | PK |  |
| 3 | `status` | character varying(16) | no |  |  |  |
| 4 | `mime_type` | character varying(100) | yes |  |  |  |
| 5 | `extractor` | character varying(64) | yes |  |  |  |
| 6 | `page_count` | integer | yes |  |  |  |
| 7 | `char_count` | integer | no |  |  |  |
| 8 | `chunk_count` | integer | no |  |  |  |
| 9 | `scanned_pages` | jsonb | no | `'[]'::jsonb` |  |  |
| 10 | `provisions` | jsonb | no | `'[]'::jsonb` |  |  |
| 11 | `warnings` | jsonb | no | `'[]'::jsonb` |  |  |
| 12 | `processed_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Check `ck_object_texts_source_kind_allowed`: `CHECK (source_kind IN ('evidence', 'artifact'))`
- Check `ck_object_texts_status_allowed`: `CHECK (status IN ('indexed', 'no_text', 'unreadable'))`

**Triggers**

- `cm_object_texts_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-object_pages"></a>
### `public.object_pages`

*Table, 18 rows, 96 kB, 7 columns.*

The cleaned text of one page (timelines and citations read it). Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** When Case Intelligence indexes a file.
- **Read:** The case timeline.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `source_kind` | character varying(16) | no |  | FK → `object_texts`, UQ |  |
| 3 | `sha256` | character varying(64) | no |  | FK → `object_texts`, UQ |  |
| 4 | `page_index` | integer | no |  | UQ |  |
| 5 | `page_number` | integer | yes |  |  |  |
| 6 | `text` | text | no |  |  |  |
| 7 | `needs_ocr` | boolean | no | `false` |  |  |

**Rules (constraints)**

- Foreign key `fk_object_pages_source_kind_object_texts`: `FOREIGN KEY (source_kind, sha256) REFERENCES object_texts(source_kind, sha256)`
- Unique `uq_object_pages_source_kind_sha256_page_index`: `UNIQUE (source_kind, sha256, page_index)`

**Indexes** (besides the primary key)

- `uq_object_pages_source_kind_sha256_page_index` (unique): `USING btree (source_kind, sha256, page_index)`

**Triggers**

- `cm_object_pages_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-object_chunks"></a>
### `public.object_chunks`

*Table, 12 rows, 224 kB, 11 columns.*

A passage, the unit of search inside a case. Only its status fields can change.

**When it is stored & where it's read**

- **Stored:** When Case Intelligence indexes a file, and when missing embeddings are filled in.
- **Read:** Search inside a case, the case chat assistant, and similar investigations.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `source_kind` | character varying(16) | no |  | FK → `object_texts`, UQ |  |
| 3 | `sha256` | character varying(64) | no |  | FK → `object_texts`, UQ |  |
| 4 | `chunk_index` | integer | no |  | UQ |  |
| 5 | `page_start` | integer | yes |  |  |  |
| 6 | `page_end` | integer | yes |  |  |  |
| 7 | `text` | text | no |  |  |  |
| 8 | `word_count` | integer | no |  |  |  |
| 9 | `search_vector` | tsvector | no | `generated: to_tsvector('english'::regconfig, text)` |  |  |
| 10 | `embedding` | vector(384) | yes |  |  |  |
| 11 | `embedding_model` | character varying(128) | yes |  |  |  |

**Rules (constraints)**

- Foreign key `fk_object_chunks_source_kind_object_texts`: `FOREIGN KEY (source_kind, sha256) REFERENCES object_texts(source_kind, sha256)`
- Unique `uq_object_chunks_source_kind_sha256_chunk_index`: `UNIQUE (source_kind, sha256, chunk_index)`

**Indexes** (besides the primary key)

- `ix_object_chunks_embedding_hnsw`: `USING hnsw (embedding vector_cosine_ops) WITH (m='16', ef_construction='64')`
- `ix_object_chunks_search_vector`: `USING gin (search_vector)`
- `uq_object_chunks_source_kind_sha256_chunk_index` (unique): `USING btree (source_kind, sha256, chunk_index)`

<a id="public-cases"></a>
### `public.cases`

*Table, 100 rows, 272 kB, 27 columns.*

The historical case library searched by Similar-case search: Indian Supreme Court judgments (see docs/DATASET.md) with title, category, court, status, summary, outcome, dates, parties, officials and the search vector. Imported, not created by investigators.

**When it is stored & where it's read**

- **Stored:** The judgment import (ingestion scripts); marked as indexed after embedding.
- **Read:** Case search lists and filters, Similar-case results, links to judgments, and offence suggestions.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `display_id` | character varying(64) | no |  | UQ |  |
| 3 | `source_system` | character varying(64) | no |  | UQ |  |
| 4 | `source_record_id` | character varying(256) | no |  | UQ |  |
| 5 | `reference_numbers` | jsonb | no | `'{}'::jsonb` |  |  |
| 6 | `provenance` | jsonb | no | `'{}'::jsonb` |  |  |
| 7 | `last_ingestion_run_id` | uuid | yes |  | FK → `ingestion_runs` |  |
| 8 | `title` | text | yes |  |  |  |
| 9 | `category` | text | yes |  |  |  |
| 10 | `court_or_agency` | text | yes |  |  |  |
| 11 | `status` | text | yes |  |  |  |
| 12 | `summary` | text | yes |  |  |  |
| 13 | `outcome` | text | yes |  |  |  |
| 14 | `outcome_source_field` | text | yes |  |  |  |
| 15 | `outcome_date` | date | yes |  |  |  |
| 16 | `primary_date` | date | yes |  |  |  |
| 17 | `primary_date_kind` | character varying(64) | yes |  |  |  |
| 18 | `dates` | jsonb | no | `'[]'::jsonb` |  |  |
| 19 | `parties` | jsonb | no | `'[]'::jsonb` |  |  |
| 20 | `officials` | jsonb | no | `'[]'::jsonb` |  |  |
| 21 | `source_extra` | jsonb | no | `'{}'::jsonb` |  |  |
| 22 | `sensitivity` | character varying(16) | no |  |  |  |
| 23 | `processing_status` | character varying(32) | no | `'metadata_imported'::character varying` |  |  |
| 24 | `missing_fields` | jsonb | no | `'[]'::jsonb` |  |  |
| 25 | `warnings` | jsonb | no | `'[]'::jsonb` |  |  |
| 26 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 27 | `updated_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_cases_last_ingestion_run_id_ingestion_runs`: `FOREIGN KEY (last_ingestion_run_id) REFERENCES ingestion_runs(id) ON DELETE SET NULL`
- Unique `uq_cases_display_id`: `UNIQUE (display_id)`
- Unique `uq_cases_source_system_source_record_id`: `UNIQUE (source_system, source_record_id)`
- Check `ck_cases_processing_status_allowed`: `CHECK (processing_status IN ('metadata_imported', 'text_extracted', 'indexed', 'failed'))`
- Check `ck_cases_sensitivity_allowed`: `CHECK (sensitivity IN ('public', 'internal', 'restricted', 'confidential'))`

**Indexes** (besides the primary key)

- `ix_cases_primary_date`: `USING btree (primary_date)`
- `ix_cases_sensitivity`: `USING btree (sensitivity)`
- `ix_cases_source_system`: `USING btree (source_system)`
- `uq_cases_display_id` (unique): `USING btree (display_id)`
- `uq_cases_source_system_source_record_id` (unique): `USING btree (source_system, source_record_id)`

<a id="public-case_documents"></a>
### `public.case_documents`

*Table, 100 rows, 160 kB, 17 columns.*

A source file belonging to a case (e.g. a judgment PDF)

**When it is stored & where it's read**

- **Stored:** The judgment import.
- **Read:** Document processing, provision and timeline extraction, and the labels review script.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `case_id` | uuid | no |  | FK → `cases`, UQ |  |
| 3 | `doc_type` | character varying(64) | no |  |  |  |
| 4 | `title` | text | yes |  |  |  |
| 5 | `language` | character varying(16) | yes |  |  |  |
| 6 | `doc_date` | date | yes |  |  |  |
| 7 | `source_uri` | text | no |  | UQ |  |
| 8 | `local_path` | text | yes |  |  |  |
| 9 | `mime_type` | character varying(128) | yes |  |  |  |
| 10 | `sha256` | character varying(64) | yes |  |  |  |
| 11 | `page_count` | integer | yes |  |  |  |
| 12 | `extraction_status` | character varying(32) | no | `'pending'::character varying` |  |  |
| 13 | `extraction_warnings` | jsonb | no | `'[]'::jsonb` |  |  |
| 14 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 15 | `updated_at` | timestamp with time zone | no | `now()` |  |  |
| 16 | `extractor` | character varying(64) | yes |  |  |  |
| 17 | `extracted_at` | timestamp with time zone | yes |  |  |  |

**Rules (constraints)**

- Foreign key `fk_case_documents_case_id_cases`: `FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE`
- Unique `uq_case_documents_case_id_source_uri`: `UNIQUE (case_id, source_uri)`
- Check `ck_case_documents_extraction_status_allowed`: `CHECK (extraction_status IN ('pending', 'extracted', 'needs_ocr', 'failed'))`

**Indexes** (besides the primary key)

- `ix_case_documents_case_id`: `USING btree (case_id)`
- `uq_case_documents_case_id_source_uri` (unique): `USING btree (case_id, source_uri)`

<a id="public-document_pages"></a>
### `public.document_pages`

*Table, 838 rows, 1.6 MB, 6 columns.*

Cleaned text of one page, kept so pages can be shown and cited without re-reading the file.

**When it is stored & where it's read**

- **Stored:** When a judgment document is processed.
- **Read:** Provision and timeline extraction, and showing pages.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `document_id` | uuid | no |  | FK → `case_documents`, UQ |  |
| 3 | `page_number` | integer | yes |  | UQ |  |
| 4 | `text` | text | no |  |  |  |
| 5 | `char_count` | integer | no |  |  |  |
| 6 | `needs_ocr` | boolean | no | `false` |  |  |

**Rules (constraints)**

- Foreign key `fk_document_pages_document_id_case_documents`: `FOREIGN KEY (document_id) REFERENCES case_documents(id) ON DELETE CASCADE`
- Unique `uq_document_pages_document_id_page_number`: `UNIQUE (document_id, page_number)`

**Indexes** (besides the primary key)

- `ix_document_pages_document_id`: `USING btree (document_id)`
- `uq_document_pages_document_id_page_number` (unique): `USING btree (document_id, page_number)`

<a id="public-document_chunks"></a>
### `public.document_chunks`

*Table, 1,240 rows, 13.2 MB, 12 columns.*

A passage of document text: the unit that keyword and semantic search work on.

**When it is stored & where it's read**

- **Stored:** When a judgment is processed; embeddings are added afterwards.
- **Read:** Keyword search, meaning-based search, Similar-case search, "explain", and the chat assistant.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `document_id` | uuid | no |  | FK → `case_documents`, UQ |  |
| 3 | `case_id` | uuid | no |  | FK → `cases` |  |
| 4 | `chunk_index` | integer | no |  | UQ |  |
| 5 | `page_start` | integer | yes |  |  |  |
| 6 | `page_end` | integer | yes |  |  |  |
| 7 | `text` | text | no |  |  |  |
| 8 | `word_count` | integer | no |  |  |  |
| 9 | `search_vector` | tsvector | no | `generated: to_tsvector('english'::regconfig, text)` |  |  |
| 10 | `embedding` | vector(384) | yes |  |  |  |
| 11 | `embedding_model` | character varying(128) | yes |  |  |  |
| 12 | `created_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_document_chunks_case_id_cases`: `FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE`
- Foreign key `fk_document_chunks_document_id_case_documents`: `FOREIGN KEY (document_id) REFERENCES case_documents(id) ON DELETE CASCADE`
- Unique `uq_document_chunks_document_id_chunk_index`: `UNIQUE (document_id, chunk_index)`

**Indexes** (besides the primary key)

- `ix_document_chunks_case_id`: `USING btree (case_id)`
- `ix_document_chunks_document_id`: `USING btree (document_id)`
- `ix_document_chunks_embedding_hnsw`: `USING hnsw (embedding vector_cosine_ops) WITH (m='16', ef_construction='64')`
- `ix_document_chunks_search_vector`: `USING gin (search_vector)`
- `uq_document_chunks_document_id_chunk_index` (unique): `USING btree (document_id, chunk_index)`

<a id="public-document_provisions"></a>
### `public.document_provisions`

*Table, 253 rows, 200 kB, 10 columns.*

A statutory provision cited in a document, found automatically (see app/explain/provisions.py)

**When it is stored & where it's read**

- **Stored:** Provision extraction (`scripts/extract_provisions.py`).
- **Read:** Citations shown for a judgment, Similar-case matching, and offence suggestions.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `document_id` | uuid | no |  | FK → `case_documents`, UQ |  |
| 3 | `case_id` | uuid | no |  | FK → `cases` |  |
| 4 | `provision_key` | character varying(200) | no |  | UQ |  |
| 5 | `label` | text | no |  |  |  |
| 6 | `act` | text | no |  |  |  |
| 7 | `kind` | character varying(16) | no |  |  |  |
| 8 | `number` | character varying(32) | no |  |  |  |
| 9 | `mention_count` | integer | no |  |  |  |
| 10 | `pages` | jsonb | no | `'[]'::jsonb` |  |  |

**Rules (constraints)**

- Foreign key `fk_document_provisions_case_id_cases`: `FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE`
- Foreign key `fk_document_provisions_document_id_case_documents`: `FOREIGN KEY (document_id) REFERENCES case_documents(id) ON DELETE CASCADE`
- Unique `uq_document_provisions_document_id_provision_key`: `UNIQUE (document_id, provision_key)`

**Indexes** (besides the primary key)

- `ix_document_provisions_case_id`: `USING btree (case_id)`
- `ix_document_provisions_document_id`: `USING btree (document_id)`
- `ix_document_provisions_provision_key`: `USING btree (provision_key)`
- `uq_document_provisions_document_id_provision_key` (unique): `USING btree (document_id, provision_key)`

<a id="public-case_events"></a>
### `public.case_events`

*Table, 623 rows, 400 kB, 11 columns.*

One entry on a case timeline, always linked back to where it came from.

**When it is stored & where it's read**

- **Stored:** Timeline extraction (`scripts/extract_timeline.py`).
- **Read:** The chat assistant's key events of a judgment.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `case_id` | uuid | no |  | FK → `cases` |  |
| 3 | `event_date` | date | yes |  |  |  |
| 4 | `date_text` | text | yes |  |  |  |
| 5 | `description` | text | no |  |  |  |
| 6 | `document_id` | uuid | yes |  | FK → `case_documents` |  |
| 7 | `page_number` | integer | yes |  |  |  |
| 8 | `source_excerpt` | text | yes |  |  |  |
| 9 | `extraction_method` | character varying(32) | no |  |  |  |
| 10 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 11 | `event_type` | character varying(32) | no | `'other'::character varying` |  |  |

**Rules (constraints)**

- Foreign key `fk_case_events_case_id_cases`: `FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE`
- Foreign key `fk_case_events_document_id_case_documents`: `FOREIGN KEY (document_id) REFERENCES case_documents(id) ON DELETE SET NULL`
- Check `ck_case_events_event_type_allowed`: `CHECK (event_type IN ('judgment', 'order_under_appeal', 'dated_mention', 'other'))`
- Check `ck_case_events_extraction_method_allowed`: `CHECK (extraction_method IN ('source_field', 'rule_based', 'model', 'manual'))`

**Indexes** (besides the primary key)

- `ix_case_events_case_id`: `USING btree (case_id)`

<a id="public-case_entities"></a>
### `public.case_entities`

*Table, 89 rows, 120 kB, 7 columns.*

A named thing a document mentions (for now: courts and tribunals), found automatically.

**When it is stored & where it's read**

- **Stored:** Timeline extraction (`scripts/extract_timeline.py`).
- **Read:** Case search (courts named in a judgment).

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `document_id` | uuid | no |  | FK → `case_documents`, UQ |  |
| 3 | `case_id` | uuid | no |  | FK → `cases` |  |
| 4 | `kind` | character varying(32) | no |  | UQ |  |
| 5 | `value` | text | no |  | UQ |  |
| 6 | `mentions` | integer | no |  |  |  |
| 7 | `pages` | jsonb | no | `'[]'::jsonb` |  |  |

**Rules (constraints)**

- Foreign key `fk_case_entities_case_id_cases`: `FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE`
- Foreign key `fk_case_entities_document_id_case_documents`: `FOREIGN KEY (document_id) REFERENCES case_documents(id) ON DELETE CASCADE`
- Unique `uq_case_entities_document_id_kind_value`: `UNIQUE (document_id, kind, value)`

**Indexes** (besides the primary key)

- `ix_case_entities_case_id`: `USING btree (case_id)`
- `ix_case_entities_document_id`: `USING btree (document_id)`
- `uq_case_entities_document_id_kind_value` (unique): `USING btree (document_id, kind, value)`

<a id="public-ingestion_runs"></a>
### `public.ingestion_runs`

*Table, 1 rows, 32 kB, 9 columns.*

One execution of an import, for provenance ("which run brought this record in?")

**When it is stored & where it's read**

- **Stored:** At the start and end of each judgment import run.
- **Read:** Provenance only (which run brought a record in).

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `source_system` | character varying(64) | no |  |  |  |
| 3 | `connector_version` | character varying(32) | no |  |  |  |
| 4 | `status` | character varying(16) | no | `'running'::character varying` |  |  |
| 5 | `parameters` | jsonb | no | `'{}'::jsonb` |  |  |
| 6 | `stats` | jsonb | no | `'{}'::jsonb` |  |  |
| 7 | `error_summary` | text | yes |  |  |  |
| 8 | `started_at` | timestamp with time zone | no | `now()` |  |  |
| 9 | `finished_at` | timestamp with time zone | yes |  |  |  |

**Rules (constraints)**

- Check `ck_ingestion_runs_status_allowed`: `CHECK (status IN ('running', 'succeeded', 'partial', 'failed'))`

<a id="public-uploads"></a>
### `public.uploads`

*Table, 0 rows, 24 kB, 11 columns.*

A new case document uploaded to find similar historical cases.

**When it is stored & where it's read**

- **Stored:** A user uploads a document in Similar-case search.
- **Read:** The user's uploads list and the similar-case search for that upload.
- **Automatic:** The retention job deletes uploads older than `UPLOAD_RETENTION_DAYS`, with their passages.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no |  | PK |  |
| 2 | `original_filename` | text | no |  |  |  |
| 3 | `stored_path` | text | no |  |  |  |
| 4 | `sha256` | character varying(64) | no |  |  |  |
| 5 | `mime_type` | character varying(128) | no |  |  |  |
| 6 | `size_bytes` | integer | no |  |  |  |
| 7 | `page_count` | integer | yes |  |  |  |
| 8 | `provisions` | jsonb | no | `'[]'::jsonb` |  |  |
| 9 | `warnings` | jsonb | no | `'[]'::jsonb` |  |  |
| 10 | `owner_id` | character varying(128) | yes |  |  |  |
| 11 | `created_at` | timestamp with time zone | no | `now()` |  |  |

**Indexes** (besides the primary key)

- `ix_uploads_owner_id`: `USING btree (owner_id)`

<a id="public-upload_chunks"></a>
### `public.upload_chunks`

*Table, 0 rows, 32 kB, 9 columns.*

Passages of an uploaded document (page range, text, word count, embedding) used to find similar historical cases. Empty: no upload pending.

**When it is stored & where it's read**

- **Stored:** When an upload is processed.
- **Read:** The similar-case search for that upload.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `upload_id` | uuid | no |  | FK → `uploads`, UQ |  |
| 3 | `chunk_index` | integer | no |  | UQ |  |
| 4 | `page_start` | integer | yes |  |  |  |
| 5 | `page_end` | integer | yes |  |  |  |
| 6 | `text` | text | no |  |  |  |
| 7 | `word_count` | integer | no |  |  |  |
| 8 | `embedding` | vector(384) | yes |  |  |  |
| 9 | `embedding_model` | character varying(128) | yes |  |  |  |

**Rules (constraints)**

- Foreign key `fk_upload_chunks_upload_id_uploads`: `FOREIGN KEY (upload_id) REFERENCES uploads(id) ON DELETE CASCADE`
- Unique `uq_upload_chunks_upload_id_chunk_index`: `UNIQUE (upload_id, chunk_index)`

**Indexes** (besides the primary key)

- `ix_upload_chunks_upload_id`: `USING btree (upload_id)`
- `uq_upload_chunks_upload_id_chunk_index` (unique): `USING btree (upload_id, chunk_index)`

<a id="public-idempotency_keys"></a>
### `public.idempotency_keys`

*Table, 15 rows, 80 kB, 8 columns.*

The first answer to a create request sent with an Idempotency-Key, so a repeat returns it instead of a duplicate. Append-only: rows are never edited or deleted.

**When it is stored & where it's read**

- **Stored:** When a create request carries a retry key and succeeds.
- **Read:** When the same request is sent again (no duplicate is made).

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `user_id` | uuid | no |  | FK → `users`, UQ |  |
| 3 | `key` | character varying(100) | no |  | UQ |  |
| 4 | `endpoint` | character varying(200) | no |  |  |  |
| 5 | `request_hash` | character varying(64) | no |  |  |  |
| 6 | `status_code` | integer | no |  |  |  |
| 7 | `response` | jsonb | no |  |  |  |
| 8 | `created_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_idempotency_keys_user_id_users`: `FOREIGN KEY (user_id) REFERENCES users(id)`
- Unique `uq_idempotency_keys_user_id_key`: `UNIQUE (user_id, key)`

**Indexes** (besides the primary key)

- `uq_idempotency_keys_user_id_key` (unique): `USING btree (user_id, key)`

**Triggers**

- `cm_idempotency_keys_permanent` (BEFORE DELETE, UPDATE (per row)): Refuses every UPDATE and DELETE: the rows are permanent (append-only).

<a id="public-alembic_version"></a>
### `public.alembic_version`

*Table, 1 rows, 24 kB, 1 columns.*

Alembic marker: which revision of the main migration chain (`backend/alembic`) is applied.

**When it is stored & where it's read**

- **Stored:** `alembic upgrade head` when the backend starts.
- **Read:** Alembic, to know which migrations are still to run.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `version_num` | character varying(32) | no |  | PK |  |

## 4. Views

This schema has no views.

## 5. Relationships

134 foreign keys link tables of this schema. An arrow goes from the table holding the link to the table it points to.

```mermaid
flowchart LR
  artifact_versions -->|artifact_id| artifacts
  artifact_versions -->|author_id| users
  artifacts -->|case_family_id| case_families
  artifacts -->|folder_id| case_folders
  artifacts -->|created_by| users
  artifacts -->|sealed_by| users
  artifacts -->|withdrawn_by| users
  audit_checkpoints -->|created_by| users
  authorization_events -->|case_family_id| case_families
  authorization_events -->|organization_id| organizations
  authorization_events -->|actor_id| users
  authorization_events -->|user_id| users
  case_access_grants -->|case_id| cases
  case_access_grants -->|user_id| users
  case_chat_reads -->|case_family_id| case_families
  case_chat_reads -->|user_id| users
  case_documents -->|case_id| cases
  case_entities -->|document_id| case_documents
  case_entities -->|case_id| cases
  case_entries -->|case_family_id| case_families
  case_entries -->|actor_id| users
  case_events -->|document_id| case_documents
  case_events -->|case_id| cases
  case_families -->|organization_id| organizations
  case_families -->|station_id| police_stations
  case_families -->|created_by| users
  case_families -->|supervisor_id| users
  case_folders -->|case_family_id| case_families
  case_folders -->|added_by| users
  case_links -->|artifact_id| artifacts
  case_links -->|case_family_id| case_families
  case_links -->|target_family_id| case_families
  case_links -->|knowledge_case_id| cases
  case_links -->|organization_id| organizations
  case_links -->|created_by| users
  case_members -->|case_family_id| case_families
  case_members -->|granted_by| users
  case_members -->|revoked_by| users
  case_members -->|user_id| users
  case_messages -->|case_family_id| case_families
  case_messages -->|recipient_id| users
  case_messages -->|sender_id| users
  case_number_changes -->|case_family_id| case_families
  case_number_changes -->|organization_id| organizations
  case_number_changes -->|changed_by| users
  case_official_references -->|case_family_id| case_families
  case_official_references -->|recorded_by| users
  case_status_events -->|case_family_id| case_families
  case_status_events -->|actor_id| users
  cases -->|last_ingestion_run_id| ingestion_runs
  chain_of_custody_events -->|related_event_id| chain_of_custody_events
  chain_of_custody_events -->|evidence_item_id| evidence_items
  chain_of_custody_events -->|evidence_version_id| evidence_versions
  chain_of_custody_events -->|actor_id| users
  chain_of_custody_events -->|from_custodian_id| users
  chain_of_custody_events -->|to_custodian_id| users
  comments -->|case_family_id| case_families
  comments -->|replaces_comment_id| comments
  comments -->|author_id| users
  document_chunks -->|document_id| case_documents
  document_chunks -->|case_id| cases
  document_pages -->|document_id| case_documents
  document_provisions -->|document_id| case_documents
  document_provisions -->|case_id| cases
  evidence_integrity_checks -->|evidence_item_id| evidence_items
  evidence_integrity_checks -->|object_sha256| evidence_objects
  evidence_integrity_checks -->|checked_by| users
  evidence_items -->|case_family_id| case_families
  evidence_items -->|folder_id| case_folders
  evidence_items -->|created_by| users
  evidence_items -->|sealed_by| users
  evidence_items -->|withdrawn_by| users
  evidence_source_references -->|evidence_version_id| evidence_versions
  evidence_source_references -->|imported_by| users
  evidence_versions -->|evidence_item_id| evidence_items
  evidence_versions -->|object_sha256| evidence_objects
  evidence_versions -->|uploaded_by| users
  idempotency_keys -->|user_id| users
  integration_imports -->|artifact_version_id| artifact_versions
  integration_imports -->|artifact_id| artifacts
  integration_imports -->|case_family_id| case_families
  integration_imports -->|source_id| integration_sources
  integration_imports -->|organization_id| organizations
  integration_imports -->|imported_by| users
  integration_indicators -->|case_family_id| case_families
  integration_indicators -->|import_id| integration_imports
  integration_indicators -->|organization_id| organizations
  integration_source_events -->|source_id| integration_sources
  integration_source_events -->|actor_id| users
  integration_sources -->|organization_id| organizations
  integration_sources -->|created_by| users
  investigation_tasks -->|case_family_id| case_families
  investigation_tasks -->|assignee_id| users
  investigation_tasks -->|created_by| users
  job_runs -->|started_by| users
  legal_holds -->|case_family_id| case_families
  legal_holds -->|organization_id| organizations
  legal_holds -->|placed_by| users
  legal_holds -->|released_by| users
  notifications -->|case_family_id| case_families
  notifications -->|user_id| users
  object_chunks -->|source_kind, sha256| object_texts
  object_pages -->|source_kind, sha256| object_texts
  officer_registry -->|organization_id| organizations
  officer_registry -->|station_id| police_stations
  officer_registry -->|created_by| users
  police_stations -->|organization_id| organizations
  police_stations -->|created_by| users
  report_downloads -->|report_export_id| report_exports
  report_downloads -->|downloaded_by| users
  report_exports -->|artifact_version_id| artifact_versions
  report_exports -->|artifact_id| artifacts
  report_exports -->|case_family_id| case_families
  report_exports -->|organization_id| organizations
  report_exports -->|generated_by| users
  report_verifications -->|report_export_id| report_exports
  report_verifications -->|checked_by| users
  retention_decisions -->|case_family_id| case_families
  retention_decisions -->|organization_id| organizations
  retention_decisions -->|policy_id| retention_policies
  retention_decisions -->|decided_by| users
  retention_decisions -->|proposed_by| users
  retention_policies -->|organization_id| organizations
  retention_policies -->|created_by| users
  task_events -->|task_id| investigation_tasks
  task_events -->|actor_id| users
  upload_chunks -->|upload_id| uploads
  user_mfa -->|user_id| users
  user_stations -->|station_id| police_stations
  user_stations -->|assigned_by| users
  user_stations -->|revoked_by| users
  user_stations -->|user_id| users
  users -->|officer_id| officer_registry
  users -->|organization_id| organizations
```

<details><summary>The same links as a list</summary>

| Table | Column(s) | Points to |
|---|---|---|
| `artifact_versions` | `artifact_id` | `artifacts` |
| `artifact_versions` | `author_id` | `users` |
| `artifacts` | `case_family_id` | `case_families` |
| `artifacts` | `folder_id` | `case_folders` |
| `artifacts` | `created_by` | `users` |
| `artifacts` | `sealed_by` | `users` |
| `artifacts` | `withdrawn_by` | `users` |
| `audit_checkpoints` | `created_by` | `users` |
| `authorization_events` | `case_family_id` | `case_families` |
| `authorization_events` | `organization_id` | `organizations` |
| `authorization_events` | `actor_id` | `users` |
| `authorization_events` | `user_id` | `users` |
| `case_access_grants` | `case_id` | `cases` |
| `case_access_grants` | `user_id` | `users` |
| `case_chat_reads` | `case_family_id` | `case_families` |
| `case_chat_reads` | `user_id` | `users` |
| `case_documents` | `case_id` | `cases` |
| `case_entities` | `document_id` | `case_documents` |
| `case_entities` | `case_id` | `cases` |
| `case_entries` | `case_family_id` | `case_families` |
| `case_entries` | `actor_id` | `users` |
| `case_events` | `document_id` | `case_documents` |
| `case_events` | `case_id` | `cases` |
| `case_families` | `organization_id` | `organizations` |
| `case_families` | `station_id` | `police_stations` |
| `case_families` | `created_by` | `users` |
| `case_families` | `supervisor_id` | `users` |
| `case_folders` | `case_family_id` | `case_families` |
| `case_folders` | `added_by` | `users` |
| `case_links` | `artifact_id` | `artifacts` |
| `case_links` | `case_family_id` | `case_families` |
| `case_links` | `target_family_id` | `case_families` |
| `case_links` | `knowledge_case_id` | `cases` |
| `case_links` | `organization_id` | `organizations` |
| `case_links` | `created_by` | `users` |
| `case_members` | `case_family_id` | `case_families` |
| `case_members` | `granted_by` | `users` |
| `case_members` | `revoked_by` | `users` |
| `case_members` | `user_id` | `users` |
| `case_messages` | `case_family_id` | `case_families` |
| `case_messages` | `recipient_id` | `users` |
| `case_messages` | `sender_id` | `users` |
| `case_number_changes` | `case_family_id` | `case_families` |
| `case_number_changes` | `organization_id` | `organizations` |
| `case_number_changes` | `changed_by` | `users` |
| `case_official_references` | `case_family_id` | `case_families` |
| `case_official_references` | `recorded_by` | `users` |
| `case_status_events` | `case_family_id` | `case_families` |
| `case_status_events` | `actor_id` | `users` |
| `cases` | `last_ingestion_run_id` | `ingestion_runs` |
| `chain_of_custody_events` | `related_event_id` | `chain_of_custody_events` |
| `chain_of_custody_events` | `evidence_item_id` | `evidence_items` |
| `chain_of_custody_events` | `evidence_version_id` | `evidence_versions` |
| `chain_of_custody_events` | `actor_id` | `users` |
| `chain_of_custody_events` | `from_custodian_id` | `users` |
| `chain_of_custody_events` | `to_custodian_id` | `users` |
| `comments` | `case_family_id` | `case_families` |
| `comments` | `replaces_comment_id` | `comments` |
| `comments` | `author_id` | `users` |
| `document_chunks` | `document_id` | `case_documents` |
| `document_chunks` | `case_id` | `cases` |
| `document_pages` | `document_id` | `case_documents` |
| `document_provisions` | `document_id` | `case_documents` |
| `document_provisions` | `case_id` | `cases` |
| `evidence_integrity_checks` | `evidence_item_id` | `evidence_items` |
| `evidence_integrity_checks` | `object_sha256` | `evidence_objects` |
| `evidence_integrity_checks` | `checked_by` | `users` |
| `evidence_items` | `case_family_id` | `case_families` |
| `evidence_items` | `folder_id` | `case_folders` |
| `evidence_items` | `created_by` | `users` |
| `evidence_items` | `sealed_by` | `users` |
| `evidence_items` | `withdrawn_by` | `users` |
| `evidence_source_references` | `evidence_version_id` | `evidence_versions` |
| `evidence_source_references` | `imported_by` | `users` |
| `evidence_versions` | `evidence_item_id` | `evidence_items` |
| `evidence_versions` | `object_sha256` | `evidence_objects` |
| `evidence_versions` | `uploaded_by` | `users` |
| `idempotency_keys` | `user_id` | `users` |
| `integration_imports` | `artifact_version_id` | `artifact_versions` |
| `integration_imports` | `artifact_id` | `artifacts` |
| `integration_imports` | `case_family_id` | `case_families` |
| `integration_imports` | `source_id` | `integration_sources` |
| `integration_imports` | `organization_id` | `organizations` |
| `integration_imports` | `imported_by` | `users` |
| `integration_indicators` | `case_family_id` | `case_families` |
| `integration_indicators` | `import_id` | `integration_imports` |
| `integration_indicators` | `organization_id` | `organizations` |
| `integration_source_events` | `source_id` | `integration_sources` |
| `integration_source_events` | `actor_id` | `users` |
| `integration_sources` | `organization_id` | `organizations` |
| `integration_sources` | `created_by` | `users` |
| `investigation_tasks` | `case_family_id` | `case_families` |
| `investigation_tasks` | `assignee_id` | `users` |
| `investigation_tasks` | `created_by` | `users` |
| `job_runs` | `started_by` | `users` |
| `legal_holds` | `case_family_id` | `case_families` |
| `legal_holds` | `organization_id` | `organizations` |
| `legal_holds` | `placed_by` | `users` |
| `legal_holds` | `released_by` | `users` |
| `notifications` | `case_family_id` | `case_families` |
| `notifications` | `user_id` | `users` |
| `object_chunks` | `source_kind, sha256` | `object_texts` |
| `object_pages` | `source_kind, sha256` | `object_texts` |
| `officer_registry` | `organization_id` | `organizations` |
| `officer_registry` | `station_id` | `police_stations` |
| `officer_registry` | `created_by` | `users` |
| `police_stations` | `organization_id` | `organizations` |
| `police_stations` | `created_by` | `users` |
| `report_downloads` | `report_export_id` | `report_exports` |
| `report_downloads` | `downloaded_by` | `users` |
| `report_exports` | `artifact_version_id` | `artifact_versions` |
| `report_exports` | `artifact_id` | `artifacts` |
| `report_exports` | `case_family_id` | `case_families` |
| `report_exports` | `organization_id` | `organizations` |
| `report_exports` | `generated_by` | `users` |
| `report_verifications` | `report_export_id` | `report_exports` |
| `report_verifications` | `checked_by` | `users` |
| `retention_decisions` | `case_family_id` | `case_families` |
| `retention_decisions` | `organization_id` | `organizations` |
| `retention_decisions` | `policy_id` | `retention_policies` |
| `retention_decisions` | `decided_by` | `users` |
| `retention_decisions` | `proposed_by` | `users` |
| `retention_policies` | `organization_id` | `organizations` |
| `retention_policies` | `created_by` | `users` |
| `task_events` | `task_id` | `investigation_tasks` |
| `task_events` | `actor_id` | `users` |
| `upload_chunks` | `upload_id` | `uploads` |
| `user_mfa` | `user_id` | `users` |
| `user_stations` | `station_id` | `police_stations` |
| `user_stations` | `assigned_by` | `users` |
| `user_stations` | `revoked_by` | `users` |
| `user_stations` | `user_id` | `users` |
| `users` | `officer_id` | `officer_registry` |
| `users` | `organization_id` | `organizations` |

</details>

**Links to other schemas.** There are no foreign keys across schemas. The schemas are tied together by the case id (`KH-YYYY-NNNN`) held as a value, not by foreign keys.

## 6. Triggers and functions

### Functions

| Function | Returns | Language | What it does | Used by triggers on |
|---|---|---|---|---|
| `cm_audit_chain()` | trigger | plpgsql | Links each Case Management audit event (action `cm.*`) into a SHA-256 hash chain: gives it the next chain number and the previous event's hash. Other events stay outside the chain. | `audit_events` |
| `cm_audit_chain_permanent()` | trigger | plpgsql | Refuses changing or deleting an audit event that is in the chain. Events outside the chain may be deleted (retention). | `audit_events` |
| `cm_audit_hash(previous text, e audit_events)` | text | sql | Computes an audit event's SHA-256 hash from the previous hash and the event's fields (used by `cm_audit_chain`). | - (called directly) |
| `cm_branch_head_moves_forward()` | trigger | plpgsql | A branch head may move only inside an active repository, and only to a commit of that repository. | - (not attached to any trigger) |
| `cm_case_entry_is_next()` | trigger | plpgsql | Accepts a case history entry only if it is exactly the next number for its case and carries the previous entry's hash. | `case_entries` |
| `cm_commit_into_active_repository()` | trigger | plpgsql | Accepts a new commit only into an active repository. | - (not attached to any trigger) |
| `cm_evidence_version_in_its_case()` | trigger | plpgsql | Accepts an evidence version only from a commit of a repository of the same case. | - (not attached to any trigger) |
| `cm_forbid_change()` | trigger | plpgsql | Refuses every UPDATE and DELETE: the rows are permanent (append-only). | `artifact_versions`, `audit_checkpoints`, `authorization_events`, `case_entries`, `case_folders`, `case_links`, `case_messages`, `case_number_changes`, `case_official_references`, `case_status_events`, `chain_of_custody_events`, `comments`, `evidence_integrity_checks`, `evidence_objects`, `evidence_source_references`, `evidence_versions`, `idempotency_keys`, `integration_imports`, `integration_indicators`, `integration_source_events`, `job_runs`, `object_pages`, `object_texts`, `report_downloads`, `report_exports`, `report_verifications`, `task_events` |
| `cm_grant_runtime()` | void | plpgsql | Gives the application's runtime role `cm_runtime` its rights: use of the schema and sequences, and per-table rights (DELETE only on a short list of tables). Called at start by `scripts.db_roles`. | - (called directly) |
| `cm_object_chunk_vectors_only()` | trigger | plpgsql | Refuses DELETE; on UPDATE only `embedding`, `embedding_model` and `search_vector` may change. | - (not attached to any trigger) |
| `cm_organization_rules()` | trigger | plpgsql | An organisation can't be deleted; only its name and code may change. | `organizations` |
| `cm_parent_is_older()` | trigger | plpgsql | A commit's parent must be an older commit. | - (not attached to any trigger) |
| `cm_repository_status_rules()` | trigger | plpgsql | A frozen root repository, or a superseded or archived one, keeps its status: work continues in a new clone. | - (not attached to any trigger) |
| `cm_status_only()` | trigger | plpgsql | Refuses DELETE; on UPDATE only the columns named in the trigger may change. | `artifacts`, `case_families`, `case_members`, `evidence_items`, `integration_sources`, `investigation_tasks`, `legal_holds`, `notifications`, `officer_registry`, `police_stations`, `retention_decisions`, `retention_policies`, `user_stations` |

Not listed: 1,107 functions that belong to extensions (`btree_gist`, `pg_trgm`, `postgis`, `vector`), such as PostGIS's `ST_*` functions.

### Triggers

| Table | Trigger | Fires | Function | Effect |
|---|---|---|---|---|
| `artifact_versions` | `cm_artifact_versions_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `artifacts` | `cm_artifacts_status_only` | BEFORE DELETE, UPDATE (per row) | `cm_status_only` | Refuses DELETE; on UPDATE only `sealed`, `sealed_reason`, `sealed_by`, `sealed_at`, `status`, `withdrawn_reason`, `withdrawn_by`, `withdrawn_at` may change. |
| `audit_checkpoints` | `cm_audit_checkpoints_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `audit_events` | `cm_audit_events_chain` | BEFORE INSERT (per row) | `cm_audit_chain` | Links each Case Management audit event (action `cm.*`) into a SHA-256 hash chain: gives it the next chain number and the previous event's hash. Other events stay outside the chain. |
| `audit_events` | `cm_audit_events_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_audit_chain_permanent` | Refuses changing or deleting an audit event that is in the chain. Events outside the chain may be deleted (retention). |
| `authorization_events` | `cm_authorization_events_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `case_entries` | `cm_case_entries_in_order` | BEFORE INSERT (per row) | `cm_case_entry_is_next` | Accepts a case history entry only if it is exactly the next number for its case and carries the previous entry's hash. |
| `case_entries` | `cm_case_entries_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `case_families` | `cm_case_families_status_only` | BEFORE DELETE, UPDATE (per row) | `cm_status_only` | Refuses DELETE; on UPDATE only `workflow_status`, `official_status`, `supervisor_id`, `display_id` may change. |
| `case_folders` | `cm_case_folders_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `case_links` | `cm_case_links_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `case_members` | `cm_case_members_status_only` | BEFORE DELETE, UPDATE (per row) | `cm_status_only` | Refuses DELETE; on UPDATE only `revoked_by`, `revoked_at` may change. |
| `case_messages` | `cm_case_messages_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `case_number_changes` | `cm_case_number_changes_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `case_official_references` | `cm_case_official_references_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `case_status_events` | `cm_case_status_events_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `chain_of_custody_events` | `cm_chain_of_custody_events_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `comments` | `cm_comments_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `evidence_integrity_checks` | `cm_evidence_integrity_checks_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `evidence_items` | `cm_evidence_items_status_only` | BEFORE DELETE, UPDATE (per row) | `cm_status_only` | Refuses DELETE; on UPDATE only `sealed`, `sealed_reason`, `sealed_by`, `sealed_at`, `status`, `withdrawn_reason`, `withdrawn_by`, `withdrawn_at` may change. |
| `evidence_objects` | `cm_evidence_objects_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `evidence_source_references` | `cm_evidence_source_references_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `evidence_versions` | `cm_evidence_versions_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `idempotency_keys` | `cm_idempotency_keys_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `integration_imports` | `cm_integration_imports_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `integration_indicators` | `cm_integration_indicators_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `integration_source_events` | `cm_integration_source_events_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `integration_sources` | `cm_integration_sources_status_only` | BEFORE DELETE, UPDATE (per row) | `cm_status_only` | Refuses DELETE; on UPDATE only `status`, `key_hash`, `key_prefix`, `key_issued_at` may change. |
| `investigation_tasks` | `cm_investigation_tasks_status_only` | BEFORE DELETE, UPDATE (per row) | `cm_status_only` | Refuses DELETE; on UPDATE only `status`, `assignee_id`, `version` may change. |
| `job_runs` | `cm_job_runs_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `legal_holds` | `cm_legal_holds_status_only` | BEFORE DELETE, UPDATE (per row) | `cm_status_only` | Refuses DELETE; on UPDATE only `released_by`, `released_at`, `release_reason` may change. |
| `notifications` | `cm_notifications_status_only` | BEFORE DELETE, UPDATE (per row) | `cm_status_only` | Refuses DELETE; on UPDATE only `read_at` may change. |
| `object_pages` | `cm_object_pages_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `object_texts` | `cm_object_texts_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `officer_registry` | `cm_officer_registry_status_only` | BEFORE DELETE, UPDATE (per row) | `cm_status_only` | Refuses DELETE; on UPDATE only `full_name`, `rank`, `station_id`, `highest_role` may change. |
| `organizations` | `cm_organizations_rules` | BEFORE DELETE, UPDATE (per row) | `cm_organization_rules` | An organisation can't be deleted; only its name and code may change. |
| `police_stations` | `cm_police_stations_status_only` | BEFORE DELETE, UPDATE (per row) | `cm_status_only` | Refuses DELETE; on UPDATE only `name`, `district`, `status` may change. |
| `report_downloads` | `cm_report_downloads_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `report_exports` | `cm_report_exports_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `report_verifications` | `cm_report_verifications_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `retention_decisions` | `cm_retention_decisions_status_only` | BEFORE DELETE, UPDATE (per row) | `cm_status_only` | Refuses DELETE; on UPDATE only `status`, `decided_by`, `decided_at`, `decision_note` may change. |
| `retention_policies` | `cm_retention_policies_status_only` | BEFORE DELETE, UPDATE (per row) | `cm_status_only` | Refuses DELETE; on UPDATE only `status` may change. |
| `task_events` | `cm_task_events_permanent` | BEFORE DELETE, UPDATE (per row) | `cm_forbid_change` | Refuses every UPDATE and DELETE: the rows are permanent (append-only). |
| `user_stations` | `cm_user_stations_status_only` | BEFORE DELETE, UPDATE (per row) | `cm_status_only` | Refuses DELETE; on UPDATE only `revoked_by`, `revoked_at` may change. |

## 7. Sequences

Number generators for id columns.

| Sequence | Type | Feeds |
|---|---|---|
| `audit_checkpoints_id_seq` | bigint | `audit_checkpoints.id` |
| `audit_events_id_seq` | bigint | `audit_events.id` |
| `authorization_events_id_seq` | bigint | `authorization_events.id` |
| `case_access_grants_id_seq` | bigint | `case_access_grants.id` |
| `case_entities_id_seq` | bigint | `case_entities.id` |
| `case_entries_id_seq` | bigint | `case_entries.id` |
| `case_events_id_seq` | bigint | `case_events.id` |
| `case_messages_id_seq` | bigint | `case_messages.id` |
| `case_number_changes_id_seq` | bigint | `case_number_changes.id` |
| `case_status_events_id_seq` | bigint | `case_status_events.id` |
| `chain_of_custody_events_id_seq` | bigint | `chain_of_custody_events.id` |
| `document_chunks_id_seq` | bigint | `document_chunks.id` |
| `document_pages_id_seq` | bigint | `document_pages.id` |
| `document_provisions_id_seq` | bigint | `document_provisions.id` |
| `evidence_integrity_checks_id_seq` | bigint | `evidence_integrity_checks.id` |
| `idempotency_keys_id_seq` | bigint | `idempotency_keys.id` |
| `integration_indicators_id_seq` | bigint | `integration_indicators.id` |
| `integration_source_events_id_seq` | bigint | `integration_source_events.id` |
| `job_runs_id_seq` | bigint | `job_runs.id` |
| `notifications_id_seq` | bigint | `notifications.id` |
| `object_chunks_id_seq` | bigint | `object_chunks.id` |
| `object_pages_id_seq` | bigint | `object_pages.id` |
| `report_downloads_id_seq` | bigint | `report_downloads.id` |
| `report_verifications_id_seq` | bigint | `report_verifications.id` |
| `task_events_id_seq` | bigint | `task_events.id` |
| `upload_chunks_id_seq` | bigint | `upload_chunks.id` |

## 8. Access (roles and rights)

**Who may use the schema** (U = use its objects, C = create objects in it):

| Role | Rights on the schema |
|---|---|
| `azure_pg_admin` | UC |
| `PUBLIC (every login)` | UC |
| `cm_runtime` | U |

Note: `PUBLIC` (every login on the server) may create objects in this schema. This is PostgreSQL 14's default for the `public` schema; the server administrator can remove it with `REVOKE CREATE ON SCHEMA public FROM PUBLIC`.

**Rights on tables and views** (number of tables or views on which the role has each right):

| Role | SELECT | INSERT | UPDATE | DELETE | TRUNCATE | REFERENCES | TRIGGER |
|---|---:|---:|---:|---:|---:|---:|---:|
| `azure_pg_admin` | 1 | 1 | 1 | 1 | 1 | 1 | 1 |
| `cm_runtime` | 52 | 51 | 26 | 8 |  |  |  |
| `nrbrrngxmy` | 58 | 58 | 58 | 58 | 58 | 58 | 58 |

The application connects with the login set in `.env` (`POSTGRES_USER`). Passwords are never stored in the repository.

## 9. PostGIS system objects

These belong to the PostGIS extension (maps and coordinates, used by CDR location analysis), not to Knight Hawk. They are created and updated by the extension; the application doesn't write to them.

| Object | Kind | Rows | What it is |
|---|---|---:|---|
| `geography_columns` | view | - | VIEW from PostGIS: lists geography columns. System object. |
| `geometry_columns` | view | - | VIEW from PostGIS: lists geometry columns. System object. |
| `spatial_ref_sys` | table | 8,500 | PostGIS reference table of coordinate systems (about 8,500 standard entries). System data, not Knight Hawk data. |
