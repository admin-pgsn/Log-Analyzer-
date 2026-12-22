# Schema `ipdr`: IPDR Analysis (internet protocol detail records)

Database `pramod-test-2` (PostgreSQL 14.24) on the shared Azure server, read on **2026-12-07 07:03 UTC**. Row counts and sizes are a snapshot: they change as people work. Structure (tables, columns, keys, indexes, triggers) is read from the database itself. No data values are shown in this file, only names, types and counts.

Other schemas of the same database: [`public`](public.md), [`cdr`](cdr.md). New here? Start with [README.md](README.md): how the three schemas connect, where to look, and a glossary of terms.

## Quick reference: tables, what they store, when it is stored and where it's read

One row per table, grouped by area: what it stores, **when it is stored** (the action that saves the data) and **where it's read** (the screens, checks and features that use it). Click a name for its full details. New to these terms? See the glossary in [README.md](README.md#glossary).

**Cases, users and access**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **1** | [`case_links`](#ipdr-case_links) | IPDR's list of cases (case reference KH-..., title, status, opened and closed by) | **Stored:** When a user opens IPDR, their open main-app cases are copied in; also when a case is created or closed in IPDR. **Read:** Every case action: uploads, exports, unmask grants. |
| **2** | [`app_user`](#ipdr-app_user) | IPDR user accounts: username, name, password hash, lock state, two-step verification | **Stored:** Account created or changed, logins (failed count, lock), password and two-step changes; embed user made at start-up. **Read:** Login, opening IPDR from the main app, user lists, audit. |
| **3** | [`app_role`](#ipdr-app_role) | The IPDR role catalogue (role code and description) | **Stored:** Only by IPDR migrations. **Read:** Setting a user's roles, user lists, and building login tokens. |
| **4** | [`user_role`](#ipdr-user_role) | Which IPDR role each IPDR user holds (who granted it and when) | **Stored:** When an admin sets a user's roles. **Read:** Login and embed tokens (what the user may do), and user lists. |
| **5** | [`mfa_recovery_code`](#ipdr-mfa_recovery_code) | Hashed one-time recovery codes for IPDR two-step verification | **Stored:** When two-step verification is confirmed, reset, or a code is used. **Read:** The second login step and the two-step status. |
| **6** | [`unmask_grants`](#ipdr-unmask_grants) | Time-limited approvals to see unmasked personal data for one case | **Stored:** When a grant is requested, approved or revoked. **Read:** Every screen and export that shows personal data (masked or not), and the grants list. |

**Operators and uploads**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **7** | [`operators`](#ipdr-operators) | Telecom operators whose data is held (code, name, MCC, MNC, timezone) | **Stored:** When an operator is registered or its subscriber networks are set. **Read:** Uploads, all searches, threat-intel matches, NAT tolerance, the case file and the overview. |
| **8** | [`ingest_batches`](#ipdr-ingest_batches) | Each uploaded IPDR file: operator, data kind, SHA-256, parser, status, record counts | **Stored:** When a file is uploaded, processed, retried or deleted. **Read:** The Uploads list, the overview, and the custody part of exports. |
| **9** | [`ingest_rejects`](#ipdr-ingest_rejects) | Records of an upload that could not be parsed (reason code, detail, raw excerpt) | **Stored:** During an upload, for every record that could not be parsed. **Read:** The upload's detail page. |

**Internet sessions (the IPDR data)**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **10** | [`ipdr_flow`](#ipdr-ipdr_flow) | The internet sessions: subscriber IP, NAT IP, destination, bytes, start, end (per day) | **Stored:** IPDR CSV, NetFlow/IPFIX/sFlow capture and case workbook uploads. **Read:** Session search, threat alerts and exposure, anomaly detection, and the overview. |
| **11** | [`flow_template`](#ipdr-flow_template) | NetFlow/IPFIX templates from an exporter, needed to decode flow records | **Stored:** During a flow-capture upload, when a new template arrives. **Read:** Decoding later flow captures. |
| **12** | [`aaa_session`](#ipdr-aaa_session) | RADIUS/AAA sessions: which subscriber (MSISDN, IMSI, IMEI) had which IP and when | **Stored:** RADIUS/AAA and case workbook uploads. **Read:** Session and subscriber search, threat alerts, and anomaly detection. |
| **13** | [`nat_translation`](#ipdr-nat_translation) | Carrier NAT logs: private IP and ports mapped to public IP and ports, and when | **Stored:** CGNAT log and case workbook uploads. **Read:** Subscriber NAT allocations (who held a public IP and port). |

**Subscriber, device, call and cell data**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **14** | [`subscriber_profile`](#ipdr-subscriber_profile) | Subscriber details from the operator: MSISDN, IMSI, IMEI, name, address, ID | **Stored:** Case workbook uploads (Subscribers sheet). **Read:** The case file's subscriber details (KYC). |
| **15** | [`device_artefact`](#ipdr-device_artefact) | Device evidence tied to a subscriber and time (type, URL, host, title, source) | **Stored:** Case workbook uploads (Device_Artefacts sheet). **Read:** The case file's web history. |
| **16** | [`cdr_record`](#ipdr-cdr_record) | Call records supplied with IPDR data (A and B numbers, IMSI, IMEI, time, cell) | **Stored:** CDR CSV, PGW CDR and case workbook uploads. **Read:** CDR search and served-cell lookups. |
| **17** | [`cell_site`](#ipdr-cell_site) | Cell sites from the operator: cell id, name, coordinates, azimuth, address | **Stored:** Case workbook uploads (Cell_Sites sheet). **Read:** The case file's location view. |

**Threat intelligence and GeoIP**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **18** | [`ti_feed_snapshot`](#ipdr-ti_feed_snapshot) | Loaded threat-intelligence feed versions (feed, source, SHA-256, indicator count) | **Stored:** Loading a threat-intelligence feed (`python -m app.ipdr.intel`). **Read:** The Feeds list, reputation lookups and threat alerts. |
| **19** | [`ti_indicator`](#ipdr-ti_indicator) | Threat-intelligence indicators (IP network, domain or URL, category, confidence, score, validity) | **Stored:** With each feed load. **Read:** Matching, reputation lookups, threat alerts and the case file's web history. |
| **20** | [`ti_match`](#ipdr-ti_match) | Hits between internet sessions and threat-intelligence indicators | **Stored:** At upload (new sessions vs active indicators) and after a new feed load (retro-hunt over stored sessions). **Read:** Threat alerts, overview, subscriber 360, case file, anomaly detection. |
| **21** | [`geoip_version`](#ipdr-geoip_version) | Each loaded GeoIP database version (source, label, SHA-256, record count, which one is active) | **Stored:** Loading or activating GeoIP data (`python -m app.ipdr.geo`). **Read:** The GeoIP versions list. |
| **22** | [`geoip_range`](#ipdr-geoip_range) | IP ranges of the GeoIP database: country, region, city, coordinates, ASN | **Stored:** With each GeoIP load. **Read:** GeoIP lookups, maps and the overview. |

**Anomaly detection**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **23** | [`anomaly_run`](#ipdr-anomaly_run) | Runs of the anomaly detectors (model version, time range, anomalies found) | **Stored:** When detection is run from the Anomalies screen or `python -m app.ipdr.anomaly`. **Read:** The anomaly runs list. |
| **24** | [`anomaly`](#ipdr-anomaly) | Detected anomalies (detector, subject, value vs baseline, z-score) and their triage | **Stored:** Each detection run, and analyst triage. **Read:** Anomaly search, the overview, and export packages and reports. |

**Exports and audit**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **25** | [`exports`](#ipdr-exports) | Signed export packages for a case: query, files and hashes, masking, signature | **Stored:** When a user creates or deletes an export. **Read:** The exports list, verification, downloads and "Check a report file" (IPDR export PDFs). |
| **26** | [`audit_ledger`](#ipdr-audit_ledger) | Hash-chained audit log of everything done in IPDR (who, action, target, outcome) | **Stored:** Every IPDR action (login, upload, search, export, grant...). **Read:** The IPDR audit screen, chain verification, checkpoints and export custody. |

**Technical**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **27** | [`alembic_version`](#ipdr-alembic_version) | Migration marker: which version of the IPDR database structure is applied | **Stored:** `alembic -c ipdr_alembic.ini upgrade head` when the backend starts. **Read:** Alembic, to know which migrations are still to run. |

Also: `ipdr_flow_p…` and `ipdr_flow_default` (16 partitions): the day-by-day parts of `ipdr_flow`.

Count check (as pgAdmin shows it): **27 tables** and **0 views**. pgAdmin lists the 16 partitions under `ipdr_flow` → Partitions, not in the table count; tools that list every table separately show 43 (27 + 16).

## Contents

- [Quick reference: tables, what they store, when it is stored and where it's read](#quick-reference-tables-what-they-store-when-it-is-stored-and-where-its-read)
- [1. Overview](#1-overview)
- [2. Tables at a glance](#2-tables-at-a-glance)
- [3. Table details](#3-table-details)
- [4. Views](#4-views)
- [5. Partitions](#5-partitions)
- [6. Relationships](#6-relationships)
- [7. Triggers and functions](#7-triggers-and-functions)
- [8. Sequences](#8-sequences)
- [9. Access (roles and rights)](#9-access-roles-and-rights)

## 1. Overview

Everything IPDR Analysis keeps: its own users and access grants, telecom operators, the uploaded files and their import batches, the internet sessions themselves (partitioned by day), NAT and AAA logs that tie a public IP back to a subscriber, subscriber, device, call and cell data, threat intelligence and GeoIP, anomaly detection, signed export packages and a hash-chained audit ledger.

| | |
|---|---|
| Database | `pramod-test-2` |
| Schema owner | `ipdr_owner` |
| Size (tables and indexes) | 6.2 MB |
| Tables | 27 (one of them, `ipdr_flow`, split into 16 partitions; 43 if partitions are counted separately) |
| Views | 0 |
| Rows (all tables, partitions included) | 4,838 |
| Sequences | 15 |
| Triggers | 16 on 15 tables |
| Own functions | 10 |
| Used by | IPDR Analysis, mounted in the backend as a sub-application (`backend/app/ipdr`), screens at `/ipdr-ui` (menu: IPDR Analysis). |
| Migrations | `backend/ipdr_alembic` at `0025_allow_same_file_in_cases` (table `ipdr.alembic_version`) |

**Good to know**

- **Case id.** `KH-YYYY-NNNN` is the common case key across schemas: `public.case_families.display_id`, `ipdr.case_links.case_ref`, and `case_id` in the `cdr` tables.
- **Append-only tables.** Many tables are write-once: triggers refuse UPDATE and DELETE (see section "Triggers and functions"). A correction is a new row, never an edit.
- **Partitions.** `ipdr_flow` (the internet sessions) is split into one partition per day (`ipdr_flow_pYYYYMMDD`), created by `ipdr_ensure_flow_partition`; rows outside them go to `ipdr_flow_default`.
- **Hash chain and signatures.** `audit_ledger` is hash-chained; `exports` records signed export packages (Ed25519 signature, manifest hash). Export files are kept under `data/exports`.
- **Masking.** Subscriber details are masked in exports unless an unmask grant (`unmask_grants`) exists.

### How the data flows

The main path through this schema: operator files come in, are matched against threat intelligence, then searched, analysed and exported, and every action is recorded. Dotted arrows are records made automatically.

```mermaid
flowchart TD
  MAIN["A user opens IPDR from the main application"] --> ACC["Cases and accounts<br/>case_links, app_user, user_role"]
  OPS["Admin registers operators<br/>operators"] --> ING
  ACC --> ING["File upload<br/>ingest_batches, ingest_rejects"]
  ING --> SESS["Internet sessions<br/>ipdr_flow, one partition per day; flow_template"]
  ING --> LINK["Who had which IP<br/>aaa_session, nat_translation"]
  ING --> SUB["Subscriber, device, call and cell data<br/>subscriber_profile, device_artefact, cdr_record, cell_site"]
  FEED["Threat feeds, loaded by a tool<br/>ti_feed_snapshot, ti_indicator"] -.->|"matching"| HIT["ti_match"]
  SESS -.->|"matching at upload"| HIT
  GEO["GeoIP data, loaded by a tool<br/>geoip_version, geoip_range"] --> SRCH
  SESS --> SRCH["Search and analysis<br/>personal data masked unless unmask_grants allows"]
  LINK --> SRCH
  SUB --> SRCH
  HIT --> SRCH
  SESS --> AN["Anomaly detection<br/>anomaly_run, anomaly"]
  AN --> SRCH
  SRCH --> EXP["Signed export package<br/>exports"]
  ACC -.->|"every action"| LED["Hash-chained audit<br/>audit_ledger"]
```

## 2. Tables at a glance

Grouped by subject. Click a table name for its columns, keys, indexes and triggers.

### Cases, users and access

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`case_links`](#ipdr-case_links) | table | 7 | 40 kB | The IPDR module's list of cases (case reference `KH-...`, title, status, who opened and closed it). Exports and data are tied to these. |
| [`app_user`](#ipdr-app_user) | table | 1 | 48 kB | IPDR user accounts (username, name, password hash, lock and failed-login counters, two-step verification state). |
| [`app_role`](#ipdr-app_role) | table | 7 | 48 kB | The IPDR role catalogue (role code and description). |
| [`user_role`](#ipdr-user_role) | table | 4 | 40 kB | Which IPDR role each IPDR user holds (who granted it and when). |
| [`mfa_recovery_code`](#ipdr-mfa_recovery_code) | table | 0 | 24 kB | Hashed one-time recovery codes for IPDR two-step verification. |
| [`unmask_grants`](#ipdr-unmask_grants) | table | 0 | 24 kB | Time-limited approvals to see unmasked personal data for one case (justification, requested, approved by, expires, revoked). Empty: nothing unmasked yet. |

### Operators and uploads

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`operators`](#ipdr-operators) | table | 1 | 48 kB | The telecom operators whose data is held (code, name, type, MCC, MNC, timezone, clock-skew tolerance, subscriber networks). |
| [`ingest_batches`](#ipdr-ingest_batches) | table | 8 | 64 kB | Each file uploaded to IPDR: operator, kind of data, original name, size, SHA-256, legal reference, who received it, parser name and version, status, and counts of records received, parsed and rejected. The chain-of-custody starting point. |
| [`ingest_rejects`](#ipdr-ingest_rejects) | table | 0 | 24 kB | Records of an upload that could not be parsed (reason code, detail, raw excerpt). |

### Internet sessions (the IPDR data)

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`ipdr_flow`](#ipdr-ipdr_flow) | partitioned table | 2,284 | 3.4 MB | PARTITIONED TABLE (one partition per day). The core IPDR data: one row per internet session or flow (subscriber IP and port, NAT public IP and port, destination IP, port and domain, protocol, bytes up and down, start, end, duration). See the partitions list below. |
| [`flow_template`](#ipdr-flow_template) | table | 0 | 24 kB | NetFlow/IPFIX templates received from an exporter (needed to decode flow records). Empty when only file-based data is loaded. |
| [`aaa_session`](#ipdr-aaa_session) | table | 90 | 152 kB | RADIUS/AAA accounting sessions from the operator: which subscriber (MSISDN, IMSI, IMEI) had which framed IP between start and stop, on which cell and radio type. Used to map an IP address to a person. |
| [`nat_translation`](#ipdr-nat_translation) | table | 90 | 112 kB | Carrier-grade NAT logs: which private IP and port range was mapped to which public IP and port range, for how long. Used to resolve a public IP and port back to a subscriber. |

### Subscriber, device, call and cell data

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`subscriber_profile`](#ipdr-subscriber_profile) | table | 4 | 96 kB | Subscriber details supplied by the operator (MSISDN, IMSI, IMEI, name, address, e-mail, ID document, connection type, activation date, device model). Personal data: masked in exports unless an unmask grant exists. |
| [`device_artefact`](#ipdr-device_artefact) | table | 28 | 128 kB | Device-related evidence tied to a subscriber and time (artefact type, URL, host, title, source, note). |
| [`cdr_record`](#ipdr-cdr_record) | table | 102 | 144 kB | Call detail records supplied by an operator alongside IPDR data (record type, direction, A and B numbers, IMSI, IMEI, time, duration, cell, LAC). |
| [`cell_site`](#ipdr-cell_site) | table | 114 | 112 kB | Cell site master data supplied by the operator (cell id, site name, coordinates, azimuth, coverage, city, state, address, radio type). |

### Threat intelligence and GeoIP

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`ti_feed_snapshot`](#ipdr-ti_feed_snapshot) | table | 5 | 48 kB | Each loaded threat-intelligence feed version (feed, label, source URL, SHA-256, indicator count, who loaded it). |
| [`ti_indicator`](#ipdr-ti_indicator) | table | 50 | 104 kB | Threat-intelligence indicators (IP network, domain or URL, category, confidence, score, validity). |
| [`ti_match`](#ipdr-ti_match) | table | 1,520 | 664 kB | Hits between flows and threat-intelligence indicators (which flow, which indicator, matched on what). |
| [`geoip_version`](#ipdr-geoip_version) | table | 2 | 56 kB | Each loaded GeoIP database version (source, label, SHA-256, record count, which one is active). |
| [`geoip_range`](#ipdr-geoip_range) | table | 76 | 64 kB | IP ranges of the loaded GeoIP database (network, country, region, city, coordinates, ASN and organisation). |

### Anomaly detection

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`anomaly_run`](#ipdr-anomaly_run) | table | 15 | 80 kB | One run of the anomaly detectors (model version, time range, detectors, parameters, how many anomalies found and inserted). |
| [`anomaly`](#ipdr-anomaly) | table | 10 | 136 kB | A detected anomaly (detector, subject, time window, observed value against the baseline, robust z-score, explanation) with its triage status and who triaged it. |

### Exports and audit

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`exports`](#ipdr-exports) | table | 12 | 88 kB | Signed export packages produced for a case: who made it, format, the query and its SHA-256, row count, masked or unmasked, justification, recipient, file list with hashes, manifest hash, Ed25519 signature, key fingerprint, and deletion tombstone. |
| [`audit_ledger`](#ipdr-audit_ledger) | table | 407 | 488 kB | Hash-chained audit ledger of everything done in IPDR (who, action, target, case, justification, client IP, outcome, previous hash and own hash). Append-only. |

### Technical

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`alembic_version`](#ipdr-alembic_version) | table | 1 | 24 kB | Alembic marker: which revision of the IPDR migration chain (`backend/ipdr_alembic`) is applied. |

## 3. Table details

For each table: what it holds, its columns, and the rules the database enforces on it. **Key**: PK primary key, FK foreign key (links to another table), UQ part of a unique rule. **Personal**: the column holds personal or sensitive data (a person's identity, contact details, device identifiers, IP addresses, secrets).

<a id="ipdr-case_links"></a>
### `ipdr.case_links`

*Table, 7 rows, 40 kB, 8 columns.*

The IPDR module's list of cases (case reference `KH-...`, title, status, who opened and closed it). Exports and data are tied to these.

**When it is stored & where it's read**

- **Stored:** When a user opens IPDR, their open main-app cases are created here; also when a case is created or closed in IPDR.
- **Read:** Every case-scoped action: uploads, exports, unmask grants and opening a case.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `case_ref` | character varying(128) | no |  | UQ |  |
| 3 | `title` | character varying(300) | no |  |  |  |
| 4 | `status` | character varying(8) | no | `'open'::character varying` |  |  |
| 5 | `created_by` | bigint | no |  | FK → `ipdr.app_user` |  |
| 6 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 7 | `closed_by` | bigint | yes |  | FK → `ipdr.app_user` |  |
| 8 | `closed_at` | timestamp with time zone | yes |  |  |  |

**Rules (constraints)**

- Foreign key `fk_case_links_closed_by`: `FOREIGN KEY (closed_by) REFERENCES ipdr.app_user(id)`
- Foreign key `fk_case_links_created_by`: `FOREIGN KEY (created_by) REFERENCES ipdr.app_user(id)`
- Unique `uq_case_links_case_ref`: `UNIQUE (case_ref)`
- Check `ck_case_links_case_ref_format`: `CHECK (((case_ref)::text ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{2,127}$'))`
- Check `ck_case_links_closed_consistent`: `CHECK ((((status)::text = 'closed') = ((closed_at IS NOT NULL) AND (closed_by IS NOT NULL))))`
- Check `ck_case_links_status`: `CHECK (status IN ('open', 'closed'))`
- Check `ck_case_links_title_present`: `CHECK ((length(TRIM(BOTH FROM title)) > 0))`

**Indexes** (besides the primary key)

- `uq_case_links_case_ref` (unique): `USING btree (case_ref)`

<a id="ipdr-app_user"></a>
### `ipdr.app_user`

*Table, 1 rows, 48 kB, 14 columns.*

IPDR user accounts (username, name, password hash, lock and failed-login counters, two-step verification state).

**When it is stored & where it's read**

- **Stored:** Account creation and changes, logins (failed counts, lock), password and two-step changes; the embed user is made at start-up.
- **Read:** Login, the embed token that opens IPDR from the main app, user lists, exports and audit.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `username` | character varying(64) | no |  | UQ |  |
| 3 | `full_name` | character varying(200) | no |  |  | yes |
| 4 | `password_hash` | text | no |  |  | yes |
| 5 | `is_active` | boolean | no | `true` |  |  |
| 6 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 7 | `last_login_at` | timestamp with time zone | yes |  |  |  |
| 8 | `failed_logins` | smallint | no | `0` |  |  |
| 9 | `locked_until` | timestamp with time zone | yes |  |  |  |
| 10 | `password_changed_at` | timestamp with time zone | no | `now()` |  | yes |
| 11 | `mfa_secret` | text | yes |  |  | yes |
| 12 | `mfa_pending_secret` | text | yes |  |  | yes |
| 13 | `mfa_enabled_at` | timestamp with time zone | yes |  |  | yes |
| 14 | `mfa_last_step` | bigint | yes |  |  | yes |

Personal or sensitive columns: `full_name`, `password_hash`, `password_changed_at`, `mfa_secret`, `mfa_pending_secret`, `mfa_enabled_at`, `mfa_last_step`.

**Rules (constraints)**

- Unique `uq_app_user_username`: `UNIQUE (username)`
- Check `ck_app_user_failed_logins_range`: `CHECK (((failed_logins >= 0) AND (failed_logins <= 100)))`
- Check `ck_app_user_mfa_secret_iff_enabled`: `CHECK (((mfa_secret IS NULL) = (mfa_enabled_at IS NULL)))`
- Check `ck_app_user_password_hash_argon2id`: `CHECK ((password_hash ~~ '$argon2id$%'))`
- Check `ck_app_user_username_format`: `CHECK (((username)::text ~ '^[a-z0-9._-]{3,64}$'))`

**Indexes** (besides the primary key)

- `uq_app_user_username` (unique): `USING btree (username)`

<a id="ipdr-app_role"></a>
### `ipdr.app_role`

*Table, 7 rows, 48 kB, 3 columns.*

The IPDR role catalogue (role code and description).

**When it is stored & where it's read**

- **Stored:** Only by IPDR migrations.
- **Read:** Setting a user's roles, user lists, and building login tokens.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | smallint | no | `identity (by default)` | PK |  |
| 2 | `code` | character varying(32) | no |  | UQ |  |
| 3 | `description` | text | no |  |  |  |

**Rules (constraints)**

- Unique `uq_app_role_code`: `UNIQUE (code)`
- Check `ck_app_role_code_known`: `CHECK (code IN ('viewer', 'analyst', 'investigator', 'supervisor', 'admin', 'auditor', 'ipdr_user'))`

**Indexes** (besides the primary key)

- `uq_app_role_code` (unique): `USING btree (code)`

<a id="ipdr-user_role"></a>
### `ipdr.user_role`

*Table, 4 rows, 40 kB, 4 columns.*

Which IPDR role each IPDR user holds (who granted it and when).

**When it is stored & where it's read**

- **Stored:** When an admin sets a user's roles.
- **Read:** Login and embed tokens (what the user may do), and user lists.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `user_id` | bigint | no |  | PK, FK → `ipdr.app_user` |  |
| 2 | `role_id` | smallint | no |  | PK, FK → `ipdr.app_role` |  |
| 3 | `granted_at` | timestamp with time zone | no | `now()` |  |  |
| 4 | `granted_by` | bigint | yes |  | FK → `ipdr.app_user` |  |

**Rules (constraints)**

- Foreign key `fk_user_role_granted_by`: `FOREIGN KEY (granted_by) REFERENCES ipdr.app_user(id)`
- Foreign key `fk_user_role_role_id`: `FOREIGN KEY (role_id) REFERENCES ipdr.app_role(id) ON DELETE RESTRICT`
- Foreign key `fk_user_role_user_id`: `FOREIGN KEY (user_id) REFERENCES ipdr.app_user(id) ON DELETE CASCADE`

**Indexes** (besides the primary key)

- `ix_user_role_role_id`: `USING btree (role_id)`

<a id="ipdr-mfa_recovery_code"></a>
### `ipdr.mfa_recovery_code`

*Table, 0 rows, 24 kB, 6 columns.*

Hashed one-time recovery codes for IPDR two-step verification.

**When it is stored & where it's read**

- **Stored:** When two-step verification is confirmed, reset, or a code is used.
- **Read:** The second login step and the two-step status.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `user_id` | bigint | no |  | FK → `ipdr.app_user` |  |
| 3 | `code_hash` | text | no |  |  |  |
| 4 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 5 | `used_at` | timestamp with time zone | yes |  |  |  |
| 6 | `revoked_at` | timestamp with time zone | yes |  |  |  |

**Rules (constraints)**

- Foreign key `fk_mfa_recovery_code_user_id`: `FOREIGN KEY (user_id) REFERENCES ipdr.app_user(id)`
- Check `ck_mfa_recovery_code_hash_argon2id`: `CHECK ((code_hash ~~ '$argon2id$%'))`
- Check `ck_mfa_recovery_code_used_or_revoked`: `CHECK (((used_at IS NULL) OR (revoked_at IS NULL)))`

**Indexes** (besides the primary key)

- `ix_mfa_recovery_code_user_id`: `USING btree (user_id)`

<a id="ipdr-unmask_grants"></a>
### `ipdr.unmask_grants`

*Table, 0 rows, 24 kB, 10 columns.*

Time-limited approvals to see unmasked personal data for one case (justification, requested, approved by, expires, revoked). Empty: nothing unmasked yet.

**When it is stored & where it's read**

- **Stored:** When a grant is requested, approved or revoked.
- **Read:** Every screen and export that shows personal data (masked or not), and the grants list.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no | `gen_random_uuid()` | PK |  |
| 2 | `user_id` | bigint | no |  | FK → `ipdr.app_user` |  |
| 3 | `case_id` | bigint | no |  | FK → `ipdr.case_links` |  |
| 4 | `justification` | text | no |  |  |  |
| 5 | `requested_at` | timestamp with time zone | no | `now()` |  |  |
| 6 | `expires_at` | timestamp with time zone | no |  |  |  |
| 7 | `approved_by` | bigint | yes |  | FK → `ipdr.app_user` |  |
| 8 | `approved_at` | timestamp with time zone | yes |  |  |  |
| 9 | `revoked_by` | bigint | yes |  | FK → `ipdr.app_user` |  |
| 10 | `revoked_at` | timestamp with time zone | yes |  |  |  |

**Rules (constraints)**

- Foreign key `fk_unmask_grants_approved_by`: `FOREIGN KEY (approved_by) REFERENCES ipdr.app_user(id)`
- Foreign key `fk_unmask_grants_case_id`: `FOREIGN KEY (case_id) REFERENCES ipdr.case_links(id)`
- Foreign key `fk_unmask_grants_revoked_by`: `FOREIGN KEY (revoked_by) REFERENCES ipdr.app_user(id)`
- Foreign key `fk_unmask_grants_user_id`: `FOREIGN KEY (user_id) REFERENCES ipdr.app_user(id)`
- Check `ck_unmask_grants_approval_pair`: `CHECK (((approved_by IS NULL) = (approved_at IS NULL)))`
- Check `ck_unmask_grants_justification_len`: `CHECK ((length(TRIM(BOTH FROM justification)) >= 20))`
- Check `ck_unmask_grants_no_self_approval`: `CHECK (((approved_by IS NULL) OR (approved_by <> user_id)))`
- Check `ck_unmask_grants_revocation_pair`: `CHECK (((revoked_by IS NULL) = (revoked_at IS NULL)))`
- Check `ck_unmask_grants_time_box`: `CHECK (((expires_at > requested_at) AND (expires_at <= (requested_at + '24:00:00'::interval))))`

**Indexes** (besides the primary key)

- `ix_unmask_grants_user_case`: `USING btree (user_id, case_id, expires_at)`

**Triggers**

- `trg_unmask_grants_guard` (BEFORE DELETE, UPDATE (per row)): Unmask grants can't be deleted (they are part of the audit record), and the request itself can't change.

<a id="ipdr-operators"></a>
### `ipdr.operators`

*Table, 1 rows, 48 kB, 11 columns.*

The telecom operators whose data is held (code, name, type, MCC, MNC, timezone, clock-skew tolerance, subscriber networks).

**When it is stored & where it's read**

- **Stored:** When an operator is registered or its subscriber networks are set.
- **Read:** Uploads, all searches, threat-intel matches, NAT tolerance, the case file and the overview.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | smallint | no | `identity (by default)` | PK |  |
| 2 | `code` | character varying(32) | no |  | UQ |  |
| 3 | `name` | character varying(200) | no |  |  |  |
| 4 | `operator_type` | character varying(16) | no |  |  |  |
| 5 | `mcc` | character varying(3) | yes |  |  |  |
| 6 | `mnc` | character varying(3) | yes |  |  |  |
| 7 | `timezone` | character varying(64) | no | `'Asia/Kolkata'::character varying` |  |  |
| 8 | `clock_skew_tolerance_ms` | integer | no | `2000` |  |  |
| 9 | `active` | boolean | no | `true` |  |  |
| 10 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 11 | `subscriber_networks` | cidr[] | no | `'{}'::cidr[]` |  |  |

**Rules (constraints)**

- Unique `uq_operators_code`: `UNIQUE (code)`
- Check `ck_operators_clock_skew_range`: `CHECK (((clock_skew_tolerance_ms >= 0) AND (clock_skew_tolerance_ms <= 600000)))`
- Check `ck_operators_code_format`: `CHECK (((code)::text ~ '^[A-Z0-9_]{2,32}$'))`
- Check `ck_operators_mcc_format`: `CHECK (((mcc IS NULL) OR ((mcc)::text ~ '^[0-9]{3}$')))`
- Check `ck_operators_mcc_india`: `CHECK (((mcc IS NULL) OR mcc IN ('404', '405')))`
- Check `ck_operators_mnc_format`: `CHECK (((mnc IS NULL) OR ((mnc)::text ~ '^[0-9]{2,3}$')))`
- Check `ck_operators_operator_type`: `CHECK (operator_type IN ('mobile', 'fixed', 'isp'))`

**Indexes** (besides the primary key)

- `uq_operators_code` (unique): `USING btree (code)`

<a id="ipdr-ingest_batches"></a>
### `ipdr.ingest_batches`

*Table, 8 rows, 64 kB, 26 columns.*

Each file uploaded to IPDR: operator, kind of data, original name, size, SHA-256, legal reference, who received it, parser name and version, status, and counts of records received, parsed and rejected. The chain-of-custody starting point.

**When it is stored & where it's read**

- **Stored:** When a file is uploaded, processed, retried or deleted.
- **Read:** The Uploads list, the overview, and the custody part of exports.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no | `gen_random_uuid()` | PK |  |
| 2 | `operator_id` | smallint | no |  | FK → `ipdr.operators` |  |
| 3 | `source_kind` | character varying(16) | no |  |  |  |
| 4 | `data_kind` | character varying(16) | no |  |  |  |
| 5 | `original_filename` | character varying(512) | yes |  |  |  |
| 6 | `file_size_bytes` | bigint | yes |  |  |  |
| 7 | `sha256` | character varying(64) | no |  |  |  |
| 8 | `legal_ref` | character varying(200) | yes |  |  |  |
| 9 | `received_by` | character varying(200) | no |  |  |  |
| 10 | `received_at` | timestamp with time zone | no |  |  |  |
| 11 | `transport` | character varying(64) | no |  |  |  |
| 12 | `storage_path` | text | yes |  |  |  |
| 13 | `parser_name` | character varying(64) | yes |  |  |  |
| 14 | `parser_version` | character varying(32) | yes |  |  |  |
| 15 | `status` | character varying(16) | no | `'received'::character varying` |  |  |
| 16 | `records_received` | bigint | no | `0` |  |  |
| 17 | `records_parsed` | bigint | no | `0` |  |  |
| 18 | `records_rejected` | bigint | no | `0` |  |  |
| 19 | `error_detail` | text | yes |  |  |  |
| 20 | `started_at` | timestamp with time zone | yes |  |  |  |
| 21 | `completed_at` | timestamp with time zone | yes |  |  |  |
| 22 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 23 | `attempt` | smallint | no | `1` |  |  |
| 24 | `deleted_at` | timestamp with time zone | yes |  |  |  |
| 25 | `deleted_by` | character varying(200) | yes |  |  |  |
| 26 | `delete_reason` | character varying(500) | yes |  |  |  |

**Rules (constraints)**

- Foreign key `fk_ingest_batches_operator_id`: `FOREIGN KEY (operator_id) REFERENCES ipdr.operators(id)`
- Check `ck_ingest_batches_attempt_range`: `CHECK (((attempt >= 1) AND (attempt <= 100)))`
- Check `ck_ingest_batches_completed_after_received`: `CHECK (((completed_at IS NULL) OR (completed_at >= received_at)))`
- Check `ck_ingest_batches_completed_counts_balance`: `CHECK ((((status)::text <> 'completed') OR (records_received = (records_parsed + records_rejected))))`
- Check `ck_ingest_batches_counts_nonneg`: `CHECK (((records_received >= 0) AND (records_parsed >= 0) AND (records_rejected >= 0)))`
- Check `ck_ingest_batches_data_kind`: `CHECK (data_kind IN ('ipdr_csv', 'cgnat_log', 'radius_acct', 'cdr_csv', 'netflow_v5', 'netflow_v9', 'ipfix', 'sflow', 'pgw_cdr', 'case_workbook'))`
- Check `ck_ingest_batches_deleted_has_details`: `CHECK ((((status)::text = 'deleted') = ((deleted_at IS NOT NULL) AND (deleted_by IS NOT NULL) AND (delete_reason IS NOT NULL))))`
- Check `ck_ingest_batches_file_has_name`: `CHECK ((((source_kind)::text <> 'file') OR (original_filename IS NOT NULL)))`
- Check `ck_ingest_batches_file_size_nonneg`: `CHECK (((file_size_bytes IS NULL) OR (file_size_bytes >= 0)))`
- Check `ck_ingest_batches_sha256_format`: `CHECK (((sha256)::text ~ '^[0-9a-f]{64}$'))`
- Check `ck_ingest_batches_source_kind`: `CHECK (source_kind IN ('file', 'flow_collector'))`
- Check `ck_ingest_batches_status`: `CHECK (status IN ('received', 'parsing', 'completed', 'failed', 'deleted'))`
- Check `ck_ingest_batches_terminal_has_time`: `CHECK ((((status)::text <> ALL (ARRAY['completed', 'failed'])) OR (completed_at IS NOT NULL)))`

**Indexes** (besides the primary key)

- `ix_ingest_batches_data_kind_sha256`: `USING btree (data_kind, sha256) WHERE ((status)::text <> 'deleted'::text)`
- `ix_ingest_batches_operator_id_received_at`: `USING btree (operator_id, received_at)`

**Triggers**

- `trg_ingest_batches_guard` (BEFORE DELETE, UPDATE (per row)): Import batches can't be deleted (custody records); a deleted batch can't change; controls the allowed status changes.

<a id="ipdr-ingest_rejects"></a>
### `ipdr.ingest_rejects`

*Table, 0 rows, 24 kB, 7 columns.*

Records of an upload that could not be parsed (reason code, detail, raw excerpt).

**When it is stored & where it's read**

- **Stored:** During an upload, for every record that could not be parsed.
- **Read:** The upload's detail page.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `batch_id` | uuid | no |  | FK → `ipdr.ingest_batches` |  |
| 3 | `source_record_ref` | character varying(200) | no |  |  |  |
| 4 | `reason_code` | character varying(64) | no |  |  |  |
| 5 | `reason_detail` | text | no |  |  |  |
| 6 | `raw_excerpt` | text | yes |  |  |  |
| 7 | `created_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_ingest_rejects_batch_id`: `FOREIGN KEY (batch_id) REFERENCES ipdr.ingest_batches(id)`
- Check `ck_ingest_rejects_raw_excerpt_len`: `CHECK (((raw_excerpt IS NULL) OR (length(raw_excerpt) <= 2000)))`
- Check `ck_ingest_rejects_reason_code_format`: `CHECK (((reason_code)::text ~ '^[a-z0-9_]{1,64}$'))`

**Indexes** (besides the primary key)

- `ix_ingest_rejects_batch_id`: `USING btree (batch_id)`

**Triggers**

- `trg_ingest_rejects_append_only` (BEFORE UPDATE (per row)): Refused: rejects are append-only evidence of parsing.

<a id="ipdr-ipdr_flow"></a>
### `ipdr.ipdr_flow`

*Partitioned table, 2,284 rows, 3.4 MB, 43 columns.*

PARTITIONED TABLE (one partition per day). The core IPDR data: one row per internet session or flow (subscriber IP and port, NAT public IP and port, destination IP, port and domain, protocol, bytes up and down, start, end, duration). See the partitions list below.

**When it is stored & where it's read**

- **Stored:** IPDR CSV, NetFlow/IPFIX/sFlow capture and case workbook uploads.
- **Read:** Session search, threat alerts and exposure, anomaly detection, and the overview.
- **Automatic:** A day partition is created as needed by `ipdr_ensure_flow_partition`.

Partitioned by `RANGE (session_start)` (see the Partitions section).

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `event_id` | uuid | no | `gen_random_uuid()` | PK |  |
| 2 | `operator_id` | smallint | no |  | FK → `ipdr.operators` |  |
| 3 | `source_type` | character varying(8) | no |  |  |  |
| 4 | `session_start` | timestamp with time zone | no |  | PK |  |
| 5 | `session_end` | timestamp with time zone | no |  |  |  |
| 6 | `duration_ms` | bigint | yes | `generated: ((EXTRACT(epoch FROM (session_end - session_start)) * …` |  |  |
| 7 | `subscriber_ip` | inet | no |  |  | yes |
| 8 | `subscriber_port` | integer | yes |  |  |  |
| 9 | `nat_public_ip` | inet | yes |  |  |  |
| 10 | `nat_public_port` | integer | yes |  |  |  |
| 11 | `dst_ip` | inet | no |  |  |  |
| 12 | `dst_port` | integer | yes |  |  |  |
| 13 | `dst_domain` | character varying(253) | yes |  |  |  |
| 14 | `domain_source` | character varying(8) | yes |  |  |  |
| 15 | `protocol` | smallint | no |  |  |  |
| 16 | `app_protocol` | character varying(32) | yes |  |  |  |
| 17 | `bytes_up` | bigint | no | `0` |  |  |
| 18 | `bytes_down` | bigint | no | `0` |  |  |
| 19 | `packets_up` | bigint | no | `0` |  |  |
| 20 | `packets_down` | bigint | no | `0` |  |  |
| 21 | `sampling_rate` | integer | no | `1` |  |  |
| 22 | `msisdn` | character varying(16) | yes |  |  | yes |
| 23 | `imsi` | character varying(15) | yes |  |  | yes |
| 24 | `imei` | character varying(16) | yes |  |  | yes |
| 25 | `imeisv` | character varying(16) | yes |  |  | yes |
| 26 | `attribution` | character varying(8) | no | `'none'::character varying` |  |  |
| 27 | `attribution_ref` | uuid | yes |  |  |  |
| 28 | `session_type` | character varying(32) | yes |  |  |  |
| 29 | `apn` | character varying(100) | yes |  |  |  |
| 30 | `rat_type` | character varying(16) | yes |  |  |  |
| 31 | `cell_id` | character varying(32) | yes |  |  |  |
| 32 | `geo_dst_country` | character varying(2) | yes |  |  |  |
| 33 | `geo_dst_region` | character varying(100) | yes |  |  |  |
| 34 | `geo_dst_city` | character varying(100) | yes |  |  |  |
| 35 | `geo_dst_lat` | double precision | yes |  |  |  |
| 36 | `geo_dst_lon` | double precision | yes |  |  |  |
| 37 | `dst_asn` | bigint | yes |  |  |  |
| 38 | `dst_as_org` | character varying(200) | yes |  |  |  |
| 39 | `geoip_version_id` | integer | yes |  | FK → `ipdr.geoip_version` |  |
| 40 | `ingest_batch_id` | uuid | no |  | FK → `ipdr.ingest_batches` |  |
| 41 | `source_record_ref` | character varying(200) | no |  |  |  |
| 42 | `supersedes` | uuid | yes |  |  |  |
| 43 | `ingest_time` | timestamp with time zone | no | `now()` |  |  |

Personal or sensitive columns: `subscriber_ip`, `msisdn`, `imsi`, `imei`, `imeisv`.

**Rules (constraints)**

- Foreign key `fk_ipdr_flow_geoip_version_id`: `FOREIGN KEY (geoip_version_id) REFERENCES ipdr.geoip_version(id)`
- Foreign key `fk_ipdr_flow_ingest_batch_id`: `FOREIGN KEY (ingest_batch_id) REFERENCES ipdr.ingest_batches(id)`
- Foreign key `fk_ipdr_flow_operator_id`: `FOREIGN KEY (operator_id) REFERENCES ipdr.operators(id)`
- Check `ck_ipdr_flow_aaa_join_has_ref`: `CHECK ((((attribution)::text <> 'aaa_join') OR (attribution_ref IS NOT NULL)))`
- Check `ck_ipdr_flow_attribution`: `CHECK (attribution IN ('native', 'aaa_join', 'none'))`
- Check `ck_ipdr_flow_counters_nonneg`: `CHECK (((bytes_up >= 0) AND (bytes_down >= 0) AND (packets_up >= 0) AND (packets_down >= 0)))`
- Check `ck_ipdr_flow_domain_has_source`: `CHECK (((dst_domain IS NULL) = (domain_source IS NULL)))`
- Check `ck_ipdr_flow_domain_source`: `CHECK (((domain_source IS NULL) OR domain_source IN ('observed', 'sni', 'dns', 'inferred')))`
- Check `ck_ipdr_flow_dst_asn_range`: `CHECK (((dst_asn IS NULL) OR ((dst_asn >= 0) AND (dst_asn <= '4294967295'::bigint))))`
- Check `ck_ipdr_flow_dst_port_range`: `CHECK (((dst_port IS NULL) OR ((dst_port >= 0) AND (dst_port <= 65535))))`
- Check `ck_ipdr_flow_geo_country_format`: `CHECK (((geo_dst_country IS NULL) OR ((geo_dst_country)::text ~ '^[A-Z]{2}$')))`
- Check `ck_ipdr_flow_geo_lat_range`: `CHECK (((geo_dst_lat IS NULL) OR ((geo_dst_lat >= ('-90'::integer)::double precision) AND (geo_dst_lat <= (90)::double precision))))`
- Check `ck_ipdr_flow_geo_lon_range`: `CHECK (((geo_dst_lon IS NULL) OR ((geo_dst_lon >= ('-180'::integer)::double precision) AND (geo_dst_lon <= (180)::double precision))))`
- Check `ck_ipdr_flow_imei_format`: `CHECK (((imei IS NULL) OR ((imei)::text ~ '^[0-9]{14,16}$')))`
- Check `ck_ipdr_flow_imeisv_format`: `CHECK (((imeisv IS NULL) OR ((imeisv)::text ~ '^[0-9]{16}$')))`
- Check `ck_ipdr_flow_imsi_format`: `CHECK (((imsi IS NULL) OR ((imsi)::text ~ '^[0-9]{14,15}$')))`
- Check `ck_ipdr_flow_msisdn_e164`: `CHECK (((msisdn IS NULL) OR ((msisdn)::text ~ '^[1-9][0-9]{7,14}$')))`
- Check `ck_ipdr_flow_nat_public_port_range`: `CHECK (((nat_public_port IS NULL) OR ((nat_public_port >= 0) AND (nat_public_port <= 65535))))`
- Check `ck_ipdr_flow_protocol_range`: `CHECK (((protocol >= 0) AND (protocol <= 255)))`
- Check `ck_ipdr_flow_sampling_rate_pos`: `CHECK ((sampling_rate >= 1))`
- Check `ck_ipdr_flow_session_order`: `CHECK ((session_end >= session_start))`
- Check `ck_ipdr_flow_source_type`: `CHECK (source_type IN ('ipfix', 'nfv9', 'nfv5', 'sflow', 'prop'))`
- Check `ck_ipdr_flow_subscriber_port_range`: `CHECK (((subscriber_port IS NULL) OR ((subscriber_port >= 0) AND (subscriber_port <= 65535))))`

**Indexes** (besides the primary key)

- `ix_ipdr_flow_dst_domain`: `ipdr.ipdr_flow USING btree (dst_domain, session_start) WHERE (dst_domain IS NOT NULL)`
- `ix_ipdr_flow_dst_ip`: `ipdr.ipdr_flow USING btree (dst_ip, session_start)`
- `ix_ipdr_flow_imei`: `ipdr.ipdr_flow USING btree (imei, session_start) WHERE (imei IS NOT NULL)`
- `ix_ipdr_flow_imsi`: `ipdr.ipdr_flow USING btree (imsi, session_start) WHERE (imsi IS NOT NULL)`
- `ix_ipdr_flow_ingest_batch_id`: `ipdr.ipdr_flow USING btree (ingest_batch_id)`
- `ix_ipdr_flow_msisdn`: `ipdr.ipdr_flow USING btree (msisdn, session_start) WHERE (msisdn IS NOT NULL)`
- `ix_ipdr_flow_nat_public`: `ipdr.ipdr_flow USING btree (nat_public_ip, nat_public_port, session_start) WHERE (nat_public_ip IS NOT NULL)`
- `ix_ipdr_flow_subscriber`: `ipdr.ipdr_flow USING btree (operator_id, subscriber_ip, session_start)`

**Triggers**

- `trg_ipdr_flow_append_only` (BEFORE UPDATE (per row)): Refused: evidence is append-only; insert a correcting row that sets supersedes.

<a id="ipdr-flow_template"></a>
### `ipdr.flow_template`

*Table, 0 rows, 24 kB, 11 columns.*

NetFlow/IPFIX templates received from an exporter (needed to decode flow records). Empty when only file-based data is loaded.

**When it is stored & where it's read**

- **Stored:** During a flow-capture upload, when a new template arrives.
- **Read:** Decoding later flow captures.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `operator_id` | smallint | no |  | FK → `ipdr.operators` |  |
| 3 | `protocol` | character varying(8) | no |  |  |  |
| 4 | `exporter_ip` | inet | no |  |  |  |
| 5 | `domain_id` | bigint | no |  |  |  |
| 6 | `template_id` | integer | no |  |  |  |
| 7 | `is_options` | boolean | no | `false` |  |  |
| 8 | `fields` | jsonb | no |  |  |  |
| 9 | `received_at` | timestamp with time zone | no |  |  |  |
| 10 | `ingest_batch_id` | uuid | no |  | FK → `ipdr.ingest_batches` |  |
| 11 | `source_record_ref` | character varying(200) | no |  |  |  |

**Rules (constraints)**

- Foreign key `fk_flow_template_ingest_batch_id`: `FOREIGN KEY (ingest_batch_id) REFERENCES ipdr.ingest_batches(id)`
- Foreign key `fk_flow_template_operator_id`: `FOREIGN KEY (operator_id) REFERENCES ipdr.operators(id)`
- Check `ck_flow_template_domain_id_range`: `CHECK (((domain_id >= 0) AND (domain_id <= '4294967295'::bigint)))`
- Check `ck_flow_template_fields_array`: `CHECK (((jsonb_typeof(fields) = 'array') AND (jsonb_array_length(fields) > 0)))`
- Check `ck_flow_template_protocol`: `CHECK (protocol IN ('nfv9', 'ipfix'))`
- Check `ck_flow_template_template_id_range`: `CHECK (((template_id >= 256) AND (template_id <= 65535)))`

**Indexes** (besides the primary key)

- `ix_flow_template_lookup`: `USING btree (operator_id, protocol, exporter_ip, domain_id, template_id, received_at)`

**Triggers**

- `trg_flow_template_append_only` (BEFORE UPDATE (per row)): Refused: templates are append-only; a changed template is a new row.

<a id="ipdr-aaa_session"></a>
### `ipdr.aaa_session`

*Table, 90 rows, 152 kB, 20 columns.*

RADIUS/AAA accounting sessions from the operator: which subscriber (MSISDN, IMSI, IMEI) had which framed IP between start and stop, on which cell and radio type. Used to map an IP address to a person.

**When it is stored & where it's read**

- **Stored:** RADIUS/AAA and case workbook uploads.
- **Read:** Session and subscriber search, threat alerts, and anomaly detection.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no | `gen_random_uuid()` | PK |  |
| 2 | `operator_id` | smallint | no |  | FK → `ipdr.operators` |  |
| 3 | `realm` | character varying(100) | yes |  |  |  |
| 4 | `framed_ip` | inet | no |  |  | yes |
| 5 | `msisdn` | character varying(16) | yes |  |  | yes |
| 6 | `imsi` | character varying(15) | yes |  |  | yes |
| 7 | `imei` | character varying(16) | yes |  |  | yes |
| 8 | `imeisv` | character varying(16) | yes |  |  | yes |
| 9 | `session_id` | character varying(128) | no |  |  |  |
| 10 | `nas_ip` | inet | yes |  |  |  |
| 11 | `acct_start` | timestamp with time zone | no |  |  |  |
| 12 | `acct_stop` | timestamp with time zone | yes |  |  |  |
| 13 | `last_interim` | timestamp with time zone | yes |  |  |  |
| 14 | `rat_type` | character varying(16) | yes |  |  |  |
| 15 | `cell_id` | character varying(64) | yes |  |  |  |
| 16 | `session_period` | tstzrange | yes | `generated:  CASE     WHEN ((acct_stop IS NULL) OR (acct_stop >= a…` |  |  |
| 17 | `ingest_batch_id` | uuid | no |  | FK → `ipdr.ingest_batches` |  |
| 18 | `source_record_ref` | character varying(200) | no |  |  |  |
| 19 | `supersedes` | uuid | yes |  | FK → `ipdr.aaa_session` |  |
| 20 | `ingest_time` | timestamp with time zone | no | `now()` |  |  |

Personal or sensitive columns: `framed_ip`, `msisdn`, `imsi`, `imei`, `imeisv`.

**Rules (constraints)**

- Foreign key `fk_aaa_session_ingest_batch_id`: `FOREIGN KEY (ingest_batch_id) REFERENCES ipdr.ingest_batches(id)`
- Foreign key `fk_aaa_session_operator_id`: `FOREIGN KEY (operator_id) REFERENCES ipdr.operators(id)`
- Foreign key `fk_aaa_session_supersedes`: `FOREIGN KEY (supersedes) REFERENCES ipdr.aaa_session(id)`
- Check `ck_aaa_session_acct_order`: `CHECK (((acct_stop IS NULL) OR (acct_stop >= acct_start)))`
- Check `ck_aaa_session_has_identity`: `CHECK (((msisdn IS NOT NULL) OR (imsi IS NOT NULL)))`
- Check `ck_aaa_session_imei_format`: `CHECK (((imei IS NULL) OR ((imei)::text ~ '^[0-9]{14,16}$')))`
- Check `ck_aaa_session_imeisv_format`: `CHECK (((imeisv IS NULL) OR ((imeisv)::text ~ '^[0-9]{16}$')))`
- Check `ck_aaa_session_imsi_format`: `CHECK (((imsi IS NULL) OR ((imsi)::text ~ '^[0-9]{14,15}$')))`
- Check `ck_aaa_session_interim_after_start`: `CHECK (((last_interim IS NULL) OR (last_interim >= acct_start)))`
- Check `ck_aaa_session_msisdn_e164`: `CHECK (((msisdn IS NULL) OR ((msisdn)::text ~ '^[1-9][0-9]{7,14}$')))`

**Indexes** (besides the primary key)

- `ix_aaa_session_imei`: `USING btree (imei, acct_start) WHERE (imei IS NOT NULL)`
- `ix_aaa_session_imsi`: `USING btree (imsi, acct_start) WHERE (imsi IS NOT NULL)`
- `ix_aaa_session_ingest_batch_id`: `USING btree (ingest_batch_id)`
- `ix_aaa_session_msisdn`: `USING btree (msisdn, acct_start) WHERE (msisdn IS NOT NULL)`

**Triggers**

- `trg_aaa_session_append_only` (BEFORE UPDATE (per row)): Refused: evidence is append-only; insert a correcting row that sets supersedes.

<a id="ipdr-nat_translation"></a>
### `ipdr.nat_translation`

*Table, 90 rows, 112 kB, 19 columns.*

Carrier-grade NAT logs: which private IP and port range was mapped to which public IP and port range, for how long. Used to resolve a public IP and port back to a subscriber.

**When it is stored & where it's read**

- **Stored:** CGNAT log and case workbook uploads.
- **Read:** Subscriber NAT allocations (who held a public IP and port).

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no | `gen_random_uuid()` | PK |  |
| 2 | `operator_id` | smallint | no |  | FK → `ipdr.operators` |  |
| 3 | `nat_device` | character varying(100) | no |  |  |  |
| 4 | `realm` | character varying(100) | yes |  |  |  |
| 5 | `private_ip` | inet | no |  |  | yes |
| 6 | `private_port` | integer | yes |  |  |  |
| 7 | `public_ip` | inet | no |  |  |  |
| 8 | `port_start` | integer | no |  |  |  |
| 9 | `port_end` | integer | no |  |  |  |
| 10 | `protocol` | smallint | yes |  |  |  |
| 11 | `alloc_start` | timestamp with time zone | no |  |  |  |
| 12 | `alloc_end` | timestamp with time zone | yes |  |  |  |
| 13 | `event_kind` | character varying(8) | no |  |  |  |
| 14 | `port_range` | int4range | yes | `generated:  CASE     WHEN (port_start <= port_end) THEN int4range…` |  |  |
| 15 | `alloc_period` | tstzrange | yes | `generated:  CASE     WHEN ((alloc_end IS NULL) OR (alloc_end >= a…` |  |  |
| 16 | `ingest_batch_id` | uuid | no |  | FK → `ipdr.ingest_batches` |  |
| 17 | `source_record_ref` | character varying(200) | no |  |  |  |
| 18 | `supersedes` | uuid | yes |  | FK → `ipdr.nat_translation` |  |
| 19 | `ingest_time` | timestamp with time zone | no | `now()` |  |  |

Personal or sensitive columns: `private_ip`.

**Rules (constraints)**

- Foreign key `fk_nat_translation_ingest_batch_id`: `FOREIGN KEY (ingest_batch_id) REFERENCES ipdr.ingest_batches(id)`
- Foreign key `fk_nat_translation_operator_id`: `FOREIGN KEY (operator_id) REFERENCES ipdr.operators(id)`
- Foreign key `fk_nat_translation_supersedes`: `FOREIGN KEY (supersedes) REFERENCES ipdr.nat_translation(id)`
- Check `ck_nat_translation_alloc_order`: `CHECK (((alloc_end IS NULL) OR (alloc_end >= alloc_start)))`
- Check `ck_nat_translation_event_kind`: `CHECK (event_kind IN ('session', 'pba'))`
- Check `ck_nat_translation_port_order`: `CHECK ((port_start <= port_end))`
- Check `ck_nat_translation_port_range`: `CHECK (((port_start >= 0) AND (port_start <= 65535) AND ((port_end >= 0) AND (port_end <= 65535))))`
- Check `ck_nat_translation_private_port_range`: `CHECK (((private_port IS NULL) OR ((private_port >= 0) AND (private_port <= 65535))))`
- Check `ck_nat_translation_protocol_range`: `CHECK (((protocol IS NULL) OR ((protocol >= 0) AND (protocol <= 255))))`
- Check `ck_nat_translation_session_single_port`: `CHECK ((((event_kind)::text <> 'session') OR (port_start = port_end)))`

**Indexes** (besides the primary key)

- `ix_nat_translation_ingest_batch_id`: `USING btree (ingest_batch_id)`
- `ix_nat_translation_private`: `USING btree (private_ip, alloc_start)`

**Triggers**

- `trg_nat_translation_append_only` (BEFORE UPDATE (per row)): Refused: evidence is append-only; insert a correcting row that sets supersedes.

<a id="ipdr-subscriber_profile"></a>
### `ipdr.subscriber_profile`

*Table, 4 rows, 96 kB, 20 columns.*

Subscriber details supplied by the operator (MSISDN, IMSI, IMEI, name, address, e-mail, ID document, connection type, activation date, device model). Personal data: masked in exports unless an unmask grant exists.

**When it is stored & where it's read**

- **Stored:** Case workbook uploads (Subscribers sheet).
- **Read:** The case file's subscriber details (KYC).

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no | `gen_random_uuid()` | PK |  |
| 2 | `operator_id` | smallint | no |  | FK → `ipdr.operators` |  |
| 3 | `msisdn` | character varying(16) | yes |  |  | yes |
| 4 | `imsi` | character varying(15) | yes |  |  | yes |
| 5 | `imei` | character varying(16) | yes |  |  | yes |
| 6 | `full_name` | character varying(200) | no |  |  | yes |
| 7 | `address` | character varying(500) | yes |  |  | yes |
| 8 | `city` | character varying(100) | yes |  |  |  |
| 9 | `state` | character varying(100) | yes |  |  |  |
| 10 | `pincode` | character varying(10) | yes |  |  | yes |
| 11 | `email` | character varying(254) | yes |  |  | yes |
| 12 | `alt_msisdn` | character varying(16) | yes |  |  | yes |
| 13 | `id_document` | character varying(120) | yes |  |  | yes |
| 14 | `connection_type` | character varying(16) | yes |  |  |  |
| 15 | `activation_date` | date | yes |  |  |  |
| 16 | `device_model` | character varying(100) | yes |  |  |  |
| 17 | `ingest_batch_id` | uuid | no |  | FK → `ipdr.ingest_batches` |  |
| 18 | `source_record_ref` | character varying(200) | no |  |  |  |
| 19 | `supersedes` | uuid | yes |  | FK → `ipdr.subscriber_profile` |  |
| 20 | `ingest_time` | timestamp with time zone | no | `now()` |  |  |

Personal or sensitive columns: `msisdn`, `imsi`, `imei`, `full_name`, `address`, `pincode`, `email`, `alt_msisdn`, `id_document`.

**Rules (constraints)**

- Foreign key `fk_subscriber_profile_ingest_batch_id`: `FOREIGN KEY (ingest_batch_id) REFERENCES ipdr.ingest_batches(id)`
- Foreign key `fk_subscriber_profile_operator_id`: `FOREIGN KEY (operator_id) REFERENCES ipdr.operators(id)`
- Foreign key `fk_subscriber_profile_supersedes`: `FOREIGN KEY (supersedes) REFERENCES ipdr.subscriber_profile(id)`
- Check `ck_subscriber_profile_alt_msisdn_e164`: `CHECK (((alt_msisdn IS NULL) OR ((alt_msisdn)::text ~ '^[1-9][0-9]{7,14}$')))`
- Check `ck_subscriber_profile_has_identity`: `CHECK (((msisdn IS NOT NULL) OR (imsi IS NOT NULL)))`
- Check `ck_subscriber_profile_imei_format`: `CHECK (((imei IS NULL) OR ((imei)::text ~ '^[0-9]{14,16}$')))`
- Check `ck_subscriber_profile_imsi_format`: `CHECK (((imsi IS NULL) OR ((imsi)::text ~ '^[0-9]{14,15}$')))`
- Check `ck_subscriber_profile_msisdn_e164`: `CHECK (((msisdn IS NULL) OR ((msisdn)::text ~ '^[1-9][0-9]{7,14}$')))`

**Indexes** (besides the primary key)

- `ix_subscriber_profile_imei`: `USING btree (imei) WHERE (imei IS NOT NULL)`
- `ix_subscriber_profile_imsi`: `USING btree (imsi) WHERE (imsi IS NOT NULL)`
- `ix_subscriber_profile_ingest_batch_id`: `USING btree (ingest_batch_id)`
- `ix_subscriber_profile_msisdn`: `USING btree (msisdn) WHERE (msisdn IS NOT NULL)`

**Triggers**

- `trg_subscriber_profile_append_only` (BEFORE UPDATE (per row)): Refused: evidence is append-only; insert a correcting row that sets supersedes.

<a id="ipdr-device_artefact"></a>
### `ipdr.device_artefact`

*Table, 28 rows, 128 kB, 16 columns.*

Device-related evidence tied to a subscriber and time (artefact type, URL, host, title, source, note).

**When it is stored & where it's read**

- **Stored:** Case workbook uploads (Device_Artefacts sheet).
- **Read:** The case file's web history.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no | `gen_random_uuid()` | PK |  |
| 2 | `operator_id` | smallint | no |  | FK → `ipdr.operators` |  |
| 3 | `msisdn` | character varying(16) | yes |  |  | yes |
| 4 | `imsi` | character varying(15) | yes |  |  | yes |
| 5 | `imei` | character varying(16) | yes |  |  | yes |
| 6 | `observed_at` | timestamp with time zone | no |  |  |  |
| 7 | `artefact_type` | character varying(32) | no |  |  |  |
| 8 | `url` | character varying(2000) | yes |  |  |  |
| 9 | `host` | character varying(253) | yes |  |  |  |
| 10 | `title` | character varying(300) | yes |  |  |  |
| 11 | `source` | character varying(200) | no |  |  |  |
| 12 | `note` | character varying(500) | yes |  |  |  |
| 13 | `ingest_batch_id` | uuid | no |  | FK → `ipdr.ingest_batches` |  |
| 14 | `source_record_ref` | character varying(200) | no |  |  |  |
| 15 | `supersedes` | uuid | yes |  | FK → `ipdr.device_artefact` |  |
| 16 | `ingest_time` | timestamp with time zone | no | `now()` |  |  |

Personal or sensitive columns: `msisdn`, `imsi`, `imei`.

**Rules (constraints)**

- Foreign key `fk_device_artefact_ingest_batch_id`: `FOREIGN KEY (ingest_batch_id) REFERENCES ipdr.ingest_batches(id)`
- Foreign key `fk_device_artefact_operator_id`: `FOREIGN KEY (operator_id) REFERENCES ipdr.operators(id)`
- Foreign key `fk_device_artefact_supersedes`: `FOREIGN KEY (supersedes) REFERENCES ipdr.device_artefact(id)`
- Check `ck_device_artefact_artefact_type`: `CHECK (artefact_type IN ('browser_history', 'app_log', 'other'))`
- Check `ck_device_artefact_has_identity`: `CHECK (((msisdn IS NOT NULL) OR (imsi IS NOT NULL) OR (imei IS NOT NULL)))`
- Check `ck_device_artefact_imei_format`: `CHECK (((imei IS NULL) OR ((imei)::text ~ '^[0-9]{14,16}$')))`
- Check `ck_device_artefact_imsi_format`: `CHECK (((imsi IS NULL) OR ((imsi)::text ~ '^[0-9]{14,15}$')))`
- Check `ck_device_artefact_msisdn_e164`: `CHECK (((msisdn IS NULL) OR ((msisdn)::text ~ '^[1-9][0-9]{7,14}$')))`

**Indexes** (besides the primary key)

- `ix_device_artefact_imei`: `USING btree (imei, observed_at) WHERE (imei IS NOT NULL)`
- `ix_device_artefact_ingest_batch_id`: `USING btree (ingest_batch_id)`
- `ix_device_artefact_msisdn`: `USING btree (msisdn, observed_at) WHERE (msisdn IS NOT NULL)`

**Triggers**

- `trg_device_artefact_append_only` (BEFORE UPDATE (per row)): Refused: evidence is append-only; insert a correcting row that sets supersedes.

<a id="ipdr-cdr_record"></a>
### `ipdr.cdr_record`

*Table, 102 rows, 144 kB, 16 columns.*

Call detail records supplied by an operator alongside IPDR data (record type, direction, A and B numbers, IMSI, IMEI, time, duration, cell, LAC).

**When it is stored & where it's read**

- **Stored:** CDR CSV, PGW CDR and case workbook uploads.
- **Read:** CDR search and served-cell lookups.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no | `gen_random_uuid()` | PK |  |
| 2 | `operator_id` | smallint | no |  | FK → `ipdr.operators` |  |
| 3 | `record_type` | character varying(8) | no |  |  |  |
| 4 | `direction` | character varying(4) | yes |  |  |  |
| 5 | `a_msisdn` | character varying(16) | no |  |  | yes |
| 6 | `b_number` | character varying(21) | yes |  |  | yes |
| 7 | `imsi` | character varying(15) | yes |  |  | yes |
| 8 | `imei` | character varying(16) | yes |  |  | yes |
| 9 | `start_time` | timestamp with time zone | no |  |  |  |
| 10 | `duration_s` | integer | no | `0` |  |  |
| 11 | `cell_id` | character varying(32) | yes |  |  |  |
| 12 | `lac` | character varying(16) | yes |  |  |  |
| 13 | `ingest_batch_id` | uuid | no |  | FK → `ipdr.ingest_batches` |  |
| 14 | `source_record_ref` | character varying(200) | no |  |  |  |
| 15 | `supersedes` | uuid | yes |  | FK → `ipdr.cdr_record` |  |
| 16 | `ingest_time` | timestamp with time zone | no | `now()` |  |  |

Personal or sensitive columns: `a_msisdn`, `b_number`, `imsi`, `imei`.

**Rules (constraints)**

- Foreign key `fk_cdr_record_ingest_batch_id`: `FOREIGN KEY (ingest_batch_id) REFERENCES ipdr.ingest_batches(id)`
- Foreign key `fk_cdr_record_operator_id`: `FOREIGN KEY (operator_id) REFERENCES ipdr.operators(id)`
- Foreign key `fk_cdr_record_supersedes`: `FOREIGN KEY (supersedes) REFERENCES ipdr.cdr_record(id)`
- Check `ck_cdr_record_a_msisdn_e164`: `CHECK (((a_msisdn)::text ~ '^[1-9][0-9]{7,14}$'))`
- Check `ck_cdr_record_b_number_format`: `CHECK (((b_number IS NULL) OR ((b_number)::text ~ '^\+?[0-9]{2,20}$')))`
- Check `ck_cdr_record_direction`: `CHECK (((direction IS NULL) OR direction IN ('mo', 'mt')))`
- Check `ck_cdr_record_duration_nonneg`: `CHECK ((duration_s >= 0))`
- Check `ck_cdr_record_imei_format`: `CHECK (((imei IS NULL) OR ((imei)::text ~ '^[0-9]{14,16}$')))`
- Check `ck_cdr_record_imsi_format`: `CHECK (((imsi IS NULL) OR ((imsi)::text ~ '^[0-9]{14,15}$')))`
- Check `ck_cdr_record_record_type`: `CHECK (record_type IN ('voice', 'sms', 'data'))`
- Check `ck_cdr_record_voice_sms_b_number`: `CHECK ((((record_type)::text = 'data') OR (b_number IS NOT NULL)))`
- Check `ck_cdr_record_voice_sms_direction`: `CHECK ((((record_type)::text = 'data') OR (direction IS NOT NULL)))`

**Indexes** (besides the primary key)

- `ix_cdr_record_a_msisdn`: `USING btree (a_msisdn, start_time)`
- `ix_cdr_record_b_number`: `USING btree (b_number, start_time) WHERE (b_number IS NOT NULL)`
- `ix_cdr_record_imei`: `USING btree (imei, start_time) WHERE (imei IS NOT NULL)`
- `ix_cdr_record_imsi`: `USING btree (imsi, start_time) WHERE (imsi IS NOT NULL)`
- `ix_cdr_record_ingest_batch_id`: `USING btree (ingest_batch_id)`

**Triggers**

- `trg_cdr_record_append_only` (BEFORE UPDATE (per row)): Refused: evidence is append-only; insert a correcting row that sets supersedes.

<a id="ipdr-cell_site"></a>
### `ipdr.cell_site`

*Table, 114 rows, 112 kB, 17 columns.*

Cell site master data supplied by the operator (cell id, site name, coordinates, azimuth, coverage, city, state, address, radio type).

**When it is stored & where it's read**

- **Stored:** Case workbook uploads (Cell_Sites sheet).
- **Read:** The case file's location view.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no | `gen_random_uuid()` | PK |  |
| 2 | `operator_id` | smallint | no |  | FK → `ipdr.operators` |  |
| 3 | `cell_id` | character varying(32) | no |  |  |  |
| 4 | `site_id` | character varying(64) | yes |  |  |  |
| 5 | `site_name` | character varying(200) | no |  |  |  |
| 6 | `latitude` | double precision | no |  |  |  |
| 7 | `longitude` | double precision | no |  |  |  |
| 8 | `azimuth` | smallint | yes |  |  |  |
| 9 | `coverage_m` | integer | yes |  |  |  |
| 10 | `city` | character varying(100) | yes |  |  |  |
| 11 | `state` | character varying(100) | yes |  |  |  |
| 12 | `address` | character varying(300) | yes |  |  | yes |
| 13 | `rat` | character varying(16) | yes |  |  |  |
| 14 | `ingest_batch_id` | uuid | no |  | FK → `ipdr.ingest_batches` |  |
| 15 | `source_record_ref` | character varying(200) | no |  |  |  |
| 16 | `supersedes` | uuid | yes |  | FK → `ipdr.cell_site` |  |
| 17 | `ingest_time` | timestamp with time zone | no | `now()` |  |  |

Personal or sensitive columns: `address`.

**Rules (constraints)**

- Foreign key `fk_cell_site_ingest_batch_id`: `FOREIGN KEY (ingest_batch_id) REFERENCES ipdr.ingest_batches(id)`
- Foreign key `fk_cell_site_operator_id`: `FOREIGN KEY (operator_id) REFERENCES ipdr.operators(id)`
- Foreign key `fk_cell_site_supersedes`: `FOREIGN KEY (supersedes) REFERENCES ipdr.cell_site(id)`
- Check `ck_cell_site_azimuth_range`: `CHECK (((azimuth IS NULL) OR ((azimuth >= 0) AND (azimuth <= 359))))`
- Check `ck_cell_site_coverage_range`: `CHECK (((coverage_m IS NULL) OR ((coverage_m >= 1) AND (coverage_m <= 100000))))`
- Check `ck_cell_site_lat_range`: `CHECK (((latitude >= ('-90'::integer)::double precision) AND (latitude <= (90)::double precision)))`
- Check `ck_cell_site_lon_range`: `CHECK (((longitude >= ('-180'::integer)::double precision) AND (longitude <= (180)::double precision)))`

**Indexes** (besides the primary key)

- `ix_cell_site_ingest_batch_id`: `USING btree (ingest_batch_id)`
- `ix_cell_site_lookup`: `USING btree (operator_id, cell_id, ingest_time)`

**Triggers**

- `trg_cell_site_append_only` (BEFORE UPDATE (per row)): Refused: evidence is append-only; insert a correcting row that sets supersedes.

<a id="ipdr-ti_feed_snapshot"></a>
### `ipdr.ti_feed_snapshot`

*Table, 5 rows, 48 kB, 9 columns.*

Each loaded threat-intelligence feed version (feed, label, source URL, SHA-256, indicator count, who loaded it).

**When it is stored & where it's read**

- **Stored:** Loading a threat-intelligence feed (`python -m app.ipdr.intel`).
- **Read:** The Feeds list, reputation lookups and threat alerts.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | integer | no | `identity (by default)` | PK |  |
| 2 | `feed` | character varying(64) | no |  | UQ |  |
| 3 | `version_label` | character varying(64) | no |  | UQ |  |
| 4 | `source_url` | text | yes |  |  |  |
| 5 | `sha256` | character varying(64) | no |  |  |  |
| 6 | `retrieved_at` | timestamp with time zone | no |  |  |  |
| 7 | `indicator_count` | bigint | no | `0` |  |  |
| 8 | `loaded_at` | timestamp with time zone | no | `now()` |  |  |
| 9 | `loaded_by` | character varying(64) | yes |  |  |  |

**Rules (constraints)**

- Unique `uq_ti_feed_snapshot_feed_version_label`: `UNIQUE (feed, version_label)`
- Check `ck_ti_feed_snapshot_feed_format`: `CHECK (((feed)::text ~ '^[a-z0-9_]{2,64}$'))`
- Check `ck_ti_feed_snapshot_indicator_count_nonneg`: `CHECK ((indicator_count >= 0))`
- Check `ck_ti_feed_snapshot_sha256_format`: `CHECK (((sha256)::text ~ '^[0-9a-f]{64}$'))`

**Indexes** (besides the primary key)

- `uq_ti_feed_snapshot_feed_version_label` (unique): `USING btree (feed, version_label)`

<a id="ipdr-ti_indicator"></a>
### `ipdr.ti_indicator`

*Table, 50 rows, 104 kB, 14 columns.*

Threat-intelligence indicators (IP network, domain or URL, category, confidence, score, validity).

**When it is stored & where it's read**

- **Stored:** With each feed load.
- **Read:** Matching, reputation lookups, threat alerts and the case file's web history.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `snapshot_id` | integer | no |  | FK → `ipdr.ti_feed_snapshot` |  |
| 3 | `indicator_type` | character varying(8) | no |  |  |  |
| 4 | `ip_network` | cidr | yes |  |  |  |
| 5 | `domain` | character varying(253) | yes |  |  |  |
| 6 | `url` | text | yes |  |  |  |
| 7 | `category` | character varying(16) | no |  |  |  |
| 8 | `confidence` | smallint | no |  |  |  |
| 9 | `score` | smallint | no |  |  |  |
| 10 | `first_seen` | timestamp with time zone | yes |  |  |  |
| 11 | `valid_from` | timestamp with time zone | no |  |  |  |
| 12 | `valid_to` | timestamp with time zone | yes |  |  |  |
| 13 | `description` | text | yes |  |  |  |
| 14 | `match_subdomains` | boolean | no | `false` |  |  |

**Rules (constraints)**

- Foreign key `fk_ti_indicator_snapshot_id`: `FOREIGN KEY (snapshot_id) REFERENCES ipdr.ti_feed_snapshot(id)`
- Check `ck_ti_indicator_category`: `CHECK (category IN ('malware', 'phishing', 'botnet_cc', 'darkweb_gateway', 'tor_exit', 'tor_relay', 'vpn', 'proxy', 'hosting', 'malicious'))`
- Check `ck_ti_indicator_confidence_range`: `CHECK (((confidence >= 0) AND (confidence <= 100)))`
- Check `ck_ti_indicator_domain_lowercase`: `CHECK (((domain IS NULL) OR ((domain)::text = lower((domain)::text))))`
- Check `ck_ti_indicator_indicator_type`: `CHECK (indicator_type IN ('ip', 'cidr', 'domain', 'url'))`
- Check `ck_ti_indicator_ip_is_host`: `CHECK ((((indicator_type)::text <> 'ip') OR (masklen((ip_network)::inet) = CASE family((ip_network)::inet)     WHEN 4 THEN 32     ELSE 128 END)))`
- Check `ck_ti_indicator_score_range`: `CHECK (((score >= 0) AND (score <= 100)))`
- Check `ck_ti_indicator_subdomains_domain_only`: `CHECK (((NOT match_subdomains) OR ((indicator_type)::text = 'domain')))`
- Check `ck_ti_indicator_validity_order`: `CHECK (((valid_to IS NULL) OR (valid_to >= valid_from)))`
- Check `ck_ti_indicator_value_matches_type`: `CHECK (((indicator_type IN ('ip', 'cidr') AND (ip_network IS NOT NULL) AND (domain IS NULL) AND (url IS NULL)) OR (((indicator_type)::text = 'domain') AND (domain IS NOT NULL) AND (ip_network IS NULL) AND (url IS NULL)) OR (((indicator_type)::text = 'url') AND (url IS NOT NULL) AND (ip_network IS NULL))))`

**Indexes** (besides the primary key)

- `ix_ti_indicator_domain`: `USING btree (domain) WHERE (domain IS NOT NULL)`
- `ix_ti_indicator_ip_network`: `USING gist (ip_network inet_ops) WHERE (ip_network IS NOT NULL)`
- `ix_ti_indicator_snapshot_id`: `USING btree (snapshot_id)`

**Triggers**

- `trg_ti_indicator_guard` (BEFORE DELETE, UPDATE (per row)): Threat-indicator versions can't be deleted; the only change allowed is closing one (`valid_to`).

<a id="ipdr-ti_match"></a>
### `ipdr.ti_match`

*Table, 1,520 rows, 664 kB, 8 columns.*

Hits between flows and threat-intelligence indicators (which flow, which indicator, matched on what).

**When it is stored & where it's read**

- **Stored:** When flows are uploaded (real-time matching), and when a new feed is loaded (retro-hunt over stored flows).
- **Read:** Threat alerts and matches, the overview, subscriber 360, case file and anomaly detection.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `event_id` | uuid | no |  | FK → `ipdr.ipdr_flow_p20261105`, UQ |  |
| 3 | `session_start` | timestamp with time zone | no |  | FK → `ipdr.ipdr_flow_p20261105`, UQ |  |
| 4 | `indicator_id` | bigint | no |  | FK → `ipdr.ti_indicator`, UQ |  |
| 5 | `category` | character varying(16) | no |  |  |  |
| 6 | `matched_on` | character varying(16) | no |  |  |  |
| 7 | `match_mode` | character varying(8) | no |  |  |  |
| 8 | `matched_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_ti_match_flow`: `FOREIGN KEY (event_id, session_start) REFERENCES ipdr.ipdr_flow(event_id, session_start)`
- Foreign key `fk_ti_match_indicator_id`: `FOREIGN KEY (indicator_id) REFERENCES ipdr.ti_indicator(id)`
- Foreign key `ti_match_event_id_session_start_fkey`: `FOREIGN KEY (event_id, session_start) REFERENCES ipdr.ipdr_flow_p20261027(event_id, session_start)`
- Foreign key `ti_match_event_id_session_start_fkey1`: `FOREIGN KEY (event_id, session_start) REFERENCES ipdr.ipdr_flow_p20261028(event_id, session_start)`
- Foreign key `ti_match_event_id_session_start_fkey10`: `FOREIGN KEY (event_id, session_start) REFERENCES ipdr.ipdr_flow_p20261106(event_id, session_start)`
- Foreign key `ti_match_event_id_session_start_fkey11`: `FOREIGN KEY (event_id, session_start) REFERENCES ipdr.ipdr_flow_p20261107(event_id, session_start)`
- Foreign key `ti_match_event_id_session_start_fkey12`: `FOREIGN KEY (event_id, session_start) REFERENCES ipdr.ipdr_flow_p20261108(event_id, session_start)`
- Foreign key `ti_match_event_id_session_start_fkey13`: `FOREIGN KEY (event_id, session_start) REFERENCES ipdr.ipdr_flow_p20261109(event_id, session_start)`
- Foreign key `ti_match_event_id_session_start_fkey14`: `FOREIGN KEY (event_id, session_start) REFERENCES ipdr.ipdr_flow_p20261122(event_id, session_start)`
- Foreign key `ti_match_event_id_session_start_fkey15`: `FOREIGN KEY (event_id, session_start) REFERENCES ipdr.ipdr_flow_default(event_id, session_start)`
- Foreign key `ti_match_event_id_session_start_fkey2`: `FOREIGN KEY (event_id, session_start) REFERENCES ipdr.ipdr_flow_p20261029(event_id, session_start)`
- Foreign key `ti_match_event_id_session_start_fkey3`: `FOREIGN KEY (event_id, session_start) REFERENCES ipdr.ipdr_flow_p20261030(event_id, session_start)`
- Foreign key `ti_match_event_id_session_start_fkey4`: `FOREIGN KEY (event_id, session_start) REFERENCES ipdr.ipdr_flow_p20261031(event_id, session_start)`
- Foreign key `ti_match_event_id_session_start_fkey5`: `FOREIGN KEY (event_id, session_start) REFERENCES ipdr.ipdr_flow_p20261101(event_id, session_start)`
- Foreign key `ti_match_event_id_session_start_fkey6`: `FOREIGN KEY (event_id, session_start) REFERENCES ipdr.ipdr_flow_p20261102(event_id, session_start)`
- Foreign key `ti_match_event_id_session_start_fkey7`: `FOREIGN KEY (event_id, session_start) REFERENCES ipdr.ipdr_flow_p20261103(event_id, session_start)`
- Foreign key `ti_match_event_id_session_start_fkey8`: `FOREIGN KEY (event_id, session_start) REFERENCES ipdr.ipdr_flow_p20261104(event_id, session_start)`
- Foreign key `ti_match_event_id_session_start_fkey9`: `FOREIGN KEY (event_id, session_start) REFERENCES ipdr.ipdr_flow_p20261105(event_id, session_start)`
- Unique `uq_ti_match_event_indicator`: `UNIQUE (event_id, session_start, indicator_id)`
- Check `ck_ti_match_category`: `CHECK (category IN ('malware', 'phishing', 'botnet_cc', 'darkweb_gateway', 'tor_exit', 'tor_relay', 'vpn', 'proxy', 'hosting', 'malicious'))`
- Check `ck_ti_match_match_mode`: `CHECK (match_mode IN ('realtime', 'retro'))`
- Check `ck_ti_match_matched_on`: `CHECK (matched_on IN ('dst_ip', 'dst_domain'))`

**Indexes** (besides the primary key)

- `ix_ti_match_indicator_id`: `USING btree (indicator_id)`
- `ix_ti_match_matched_at`: `USING btree (matched_at)`
- `uq_ti_match_event_indicator` (unique): `USING btree (event_id, session_start, indicator_id)`

**Triggers**

- `trg_ti_match_append_only` (BEFORE UPDATE (per row)): Refused: matches are append-only.

<a id="ipdr-geoip_version"></a>
### `ipdr.geoip_version`

*Table, 2 rows, 56 kB, 7 columns.*

Each loaded GeoIP database version (source, label, SHA-256, record count, which one is active).

**When it is stored & where it's read**

- **Stored:** Loading or activating GeoIP data (`python -m app.ipdr.geo`).
- **Read:** The GeoIP versions list.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | integer | no | `identity (by default)` | PK |  |
| 2 | `source` | character varying(64) | no |  | UQ |  |
| 3 | `version_label` | character varying(64) | no |  | UQ |  |
| 4 | `sha256` | character varying(64) | no |  |  |  |
| 5 | `record_count` | bigint | no | `0` |  |  |
| 6 | `is_active` | boolean | no | `false` |  |  |
| 7 | `loaded_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Unique `uq_geoip_version_source_version_label`: `UNIQUE (source, version_label)`
- Check `ck_geoip_version_record_count_nonneg`: `CHECK ((record_count >= 0))`
- Check `ck_geoip_version_sha256_format`: `CHECK (((sha256)::text ~ '^[0-9a-f]{64}$'))`

**Indexes** (besides the primary key)

- `uq_geoip_version_one_active` (unique): `USING btree (source) WHERE is_active`
- `uq_geoip_version_source_version_label` (unique): `USING btree (source, version_label)`

<a id="ipdr-geoip_range"></a>
### `ipdr.geoip_range`

*Table, 76 rows, 64 kB, 10 columns.*

IP ranges of the loaded GeoIP database (network, country, region, city, coordinates, ASN and organisation).

**When it is stored & where it's read**

- **Stored:** With each GeoIP load.
- **Read:** GeoIP lookups, maps and the overview.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `version_id` | integer | no |  | FK → `ipdr.geoip_version` |  |
| 3 | `network` | cidr | no |  |  |  |
| 4 | `country_code` | character varying(2) | yes |  |  |  |
| 5 | `region` | character varying(100) | yes |  |  |  |
| 6 | `city` | character varying(100) | yes |  |  |  |
| 7 | `latitude` | double precision | yes |  |  |  |
| 8 | `longitude` | double precision | yes |  |  |  |
| 9 | `asn` | bigint | yes |  |  |  |
| 10 | `as_org` | character varying(200) | yes |  |  |  |

**Rules (constraints)**

- Foreign key `fk_geoip_range_version_id`: `FOREIGN KEY (version_id) REFERENCES ipdr.geoip_version(id)`
- Check `ck_geoip_range_asn_range`: `CHECK (((asn IS NULL) OR ((asn >= 0) AND (asn <= '4294967295'::bigint))))`
- Check `ck_geoip_range_country_format`: `CHECK (((country_code IS NULL) OR ((country_code)::text ~ '^[A-Z]{2}$')))`
- Check `ck_geoip_range_lat_range`: `CHECK (((latitude IS NULL) OR ((latitude >= ('-90'::integer)::double precision) AND (latitude <= (90)::double precision))))`
- Check `ck_geoip_range_lon_range`: `CHECK (((longitude IS NULL) OR ((longitude >= ('-180'::integer)::double precision) AND (longitude <= (180)::double precision))))`

<a id="ipdr-anomaly_run"></a>
### `ipdr.anomaly_run`

*Table, 15 rows, 80 kB, 11 columns.*

One run of the anomaly detectors (model version, time range, detectors, parameters, how many anomalies found and inserted).

**When it is stored & where it's read**

- **Stored:** When detection is run from the Anomalies screen or `python -m app.ipdr.anomaly`.
- **Read:** The anomaly runs list.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `model_version` | character varying(32) | no |  |  |  |
| 3 | `time_from` | timestamp with time zone | no |  |  |  |
| 4 | `time_to` | timestamp with time zone | no |  |  |  |
| 5 | `detectors` | character varying(32)[] | no |  |  |  |
| 6 | `parameters` | jsonb | no | `'{}'::jsonb` |  |  |
| 7 | `started_by` | character varying(64) | no |  |  |  |
| 8 | `started_at` | timestamp with time zone | no |  |  |  |
| 9 | `finished_at` | timestamp with time zone | no | `now()` |  |  |
| 10 | `detections` | integer | no | `0` |  |  |
| 11 | `inserted` | integer | no | `0` |  |  |

**Rules (constraints)**

- Check `ck_anomaly_run_counts`: `CHECK (((detections >= 0) AND (inserted >= 0) AND (inserted <= detections)))`
- Check `ck_anomaly_run_finish_order`: `CHECK ((finished_at >= started_at))`
- Check `ck_anomaly_run_parameters_object`: `CHECK ((jsonb_typeof(parameters) = 'object'))`
- Check `ck_anomaly_run_range_order`: `CHECK ((time_to > time_from))`

<a id="ipdr-anomaly"></a>
### `ipdr.anomaly`

*Table, 10 rows, 136 kB, 22 columns.*

A detected anomaly (detector, subject, time window, observed value against the baseline, robust z-score, explanation) with its triage status and who triaged it.

**When it is stored & where it's read**

- **Stored:** Each detection run, and analyst triage.
- **Read:** Anomaly search, the overview, and export packages and reports.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `detector` | character varying(32) | no |  |  |  |
| 3 | `model_version` | character varying(32) | no |  |  |  |
| 4 | `subject_type` | character varying(16) | no |  |  |  |
| 5 | `subject_value` | character varying(64) | no |  |  |  |
| 6 | `operator_id` | smallint | yes |  | FK → `ipdr.operators` |  |
| 7 | `window_start` | timestamp with time zone | no |  |  |  |
| 8 | `window_end` | timestamp with time zone | no |  |  |  |
| 9 | `feature` | character varying(64) | no |  |  |  |
| 10 | `baseline_median` | double precision | yes |  |  |  |
| 11 | `baseline_mad` | double precision | yes |  |  |  |
| 12 | `observed` | double precision | no |  |  |  |
| 13 | `robust_z` | double precision | yes |  |  |  |
| 14 | `score` | double precision | no |  |  |  |
| 15 | `explanation` | text | no |  |  |  |
| 16 | `status` | character varying(16) | no | `'new'::character varying` |  |  |
| 17 | `detected_at` | timestamp with time zone | no | `now()` |  |  |
| 18 | `run_id` | bigint | yes |  | FK → `ipdr.anomaly_run` |  |
| 19 | `details` | jsonb | no | `'{}'::jsonb` |  |  |
| 20 | `triaged_by` | bigint | yes |  | FK → `ipdr.app_user` |  |
| 21 | `triaged_at` | timestamp with time zone | yes |  |  |  |
| 22 | `triage_note` | text | yes |  |  |  |

**Rules (constraints)**

- Foreign key `fk_anomaly_operator_id`: `FOREIGN KEY (operator_id) REFERENCES ipdr.operators(id)`
- Foreign key `fk_anomaly_run_id`: `FOREIGN KEY (run_id) REFERENCES ipdr.anomaly_run(id)`
- Foreign key `fk_anomaly_triaged_by`: `FOREIGN KEY (triaged_by) REFERENCES ipdr.app_user(id)`
- Check `ck_anomaly_details_object`: `CHECK ((jsonb_typeof(details) = 'object'))`
- Check `ck_anomaly_detector`: `CHECK (detector IN ('volume_spike', 'exfil_ratio', 'fan_out', 'new_country', 'new_asn', 'night_shift', 'beaconing', 'tor_vpn_onset'))`
- Check `ck_anomaly_explanation_present`: `CHECK ((length(explanation) > 0))`
- Check `ck_anomaly_mad_nonneg`: `CHECK (((baseline_mad IS NULL) OR (baseline_mad >= (0)::double precision)))`
- Check `ck_anomaly_score_range`: `CHECK (((score >= (0)::double precision) AND (score <= (100)::double precision)))`
- Check `ck_anomaly_status`: `CHECK (status IN ('new', 'acknowledged', 'dismissed', 'escalated'))`
- Check `ck_anomaly_subject_type`: `CHECK (subject_type IN ('msisdn', 'subscriber_ip', 'imsi'))`
- Check `ck_anomaly_triage_pair`: `CHECK (((triaged_by IS NULL) = (triaged_at IS NULL)))`
- Check `ck_anomaly_window_order`: `CHECK ((window_end > window_start))`

**Indexes** (besides the primary key)

- `ix_anomaly_run_id`: `USING btree (run_id)`
- `ix_anomaly_status_detected_at`: `USING btree (status, detected_at)`
- `ix_anomaly_subject`: `USING btree (subject_type, subject_value, window_start)`
- `uq_anomaly_detection` (unique): `USING btree (detector, model_version, subject_type, subject_value, feature, window_start)`

<a id="ipdr-exports"></a>
### `ipdr.exports`

*Table, 12 rows, 88 kB, 22 columns.*

Signed export packages produced for a case: who made it, format, the query and its SHA-256, row count, masked or unmasked, justification, recipient, file list with hashes, manifest hash, Ed25519 signature, key fingerprint, and deletion tombstone.

**When it is stored & where it's read**

- **Stored:** When a user creates or deletes an export.
- **Read:** The exports list, verification, downloads and "Check a report file" (IPDR export PDFs).

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no | `gen_random_uuid()` | PK |  |
| 2 | `case_id` | bigint | no |  | FK → `ipdr.case_links` |  |
| 3 | `created_by` | bigint | no |  | FK → `ipdr.app_user` |  |
| 4 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 5 | `source_type` | character varying(32) | no |  |  |  |
| 6 | `format` | character varying(8) | no |  |  |  |
| 7 | `query` | jsonb | no |  |  |  |
| 8 | `query_sha256` | character varying(64) | no |  |  |  |
| 9 | `row_count` | bigint | no |  |  |  |
| 10 | `masked` | boolean | no |  |  |  |
| 11 | `grant_id` | uuid | yes |  | FK → `ipdr.unmask_grants` |  |
| 12 | `justification` | text | no |  |  |  |
| 13 | `recipient` | character varying(200) | yes |  |  |  |
| 14 | `storage_path` | text | no |  |  |  |
| 15 | `files` | jsonb | no |  |  |  |
| 16 | `manifest_sha256` | character varying(64) | no |  |  |  |
| 17 | `signature` | text | no |  |  | yes |
| 18 | `key_fingerprint` | character varying(64) | no |  |  |  |
| 19 | `unmask_basis` | character varying(32) | yes |  |  |  |
| 20 | `deleted_at` | timestamp with time zone | yes |  |  |  |
| 21 | `deleted_by` | character varying(64) | yes |  |  |  |
| 22 | `delete_reason` | text | yes |  |  |  |

Personal or sensitive columns: `signature`.

**Rules (constraints)**

- Foreign key `fk_exports_case_id`: `FOREIGN KEY (case_id) REFERENCES ipdr.case_links(id)`
- Foreign key `fk_exports_created_by`: `FOREIGN KEY (created_by) REFERENCES ipdr.app_user(id)`
- Foreign key `fk_exports_grant_id`: `FOREIGN KEY (grant_id) REFERENCES ipdr.unmask_grants(id)`
- Check `ck_exports_deleted_has_details`: `CHECK ((((deleted_at IS NULL) = (deleted_by IS NULL)) AND ((deleted_at IS NULL) = (delete_reason IS NULL))))`
- Check `ck_exports_files_array`: `CHECK ((jsonb_typeof(files) = 'array'))`
- Check `ck_exports_format`: `CHECK (format IN ('csv', 'xlsx', 'pdf'))`
- Check `ck_exports_justification_len`: `CHECK ((length(TRIM(BOTH FROM justification)) >= 20))`
- Check `ck_exports_key_fingerprint_format`: `CHECK (((key_fingerprint)::text ~ '^[0-9a-f]{64}$'))`
- Check `ck_exports_manifest_sha256_format`: `CHECK (((manifest_sha256)::text ~ '^[0-9a-f]{64}$'))`
- Check `ck_exports_query_object`: `CHECK ((jsonb_typeof(query) = 'object'))`
- Check `ck_exports_query_sha256_format`: `CHECK (((query_sha256)::text ~ '^[0-9a-f]{64}$'))`
- Check `ck_exports_row_count_nonneg`: `CHECK ((row_count >= 0))`
- Check `ck_exports_source_type`: `CHECK (source_type IN ('flows', 'aaa_sessions', 'cdrs', 'nat_resolution', 'subscriber_timeline', 'ti_matches', 'anomalies', 'case_report'))`
- Check `ck_exports_unmask_basis_known`: `CHECK (((unmask_basis IS NULL) OR ((unmask_basis)::text = 'masking_off')))`
- Check `ck_exports_unmasked_needs_grant`: `CHECK ((masked OR (grant_id IS NOT NULL) OR ((unmask_basis)::text = 'masking_off')))`

**Indexes** (besides the primary key)

- `ix_exports_case_id`: `USING btree (case_id, created_at)`

**Triggers**

- `trg_exports_append_only` (BEFORE UPDATE (per row)): Export records are append-only: the only change allowed is setting the deletion tombstone.

<a id="ipdr-audit_ledger"></a>
### `ipdr.audit_ledger`

*Table, 407 rows, 488 kB, 14 columns.*

Hash-chained audit ledger of everything done in IPDR (who, action, target, case, justification, client IP, outcome, previous hash and own hash). Append-only.

**When it is stored & where it's read**

- **Stored:** Every IPDR action (login, upload, search, export, grant...).
- **Read:** The IPDR audit screen, chain verification, checkpoints and export custody.
- **Automatic:** Hash-chained: a changed row breaks the chain.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `seq` | bigint | no | `identity (always)` | PK |  |
| 2 | `occurred_at` | timestamp with time zone | no | `now()` |  |  |
| 3 | `actor_user_id` | bigint | yes |  | FK → `ipdr.app_user` |  |
| 4 | `actor_username` | character varying(64) | no |  |  |  |
| 5 | `action` | character varying(64) | no |  |  |  |
| 6 | `target_type` | character varying(64) | yes |  |  |  |
| 7 | `target_ref` | character varying(256) | yes |  |  |  |
| 8 | `case_ref` | character varying(128) | yes |  |  |  |
| 9 | `justification` | text | yes |  |  |  |
| 10 | `client_ip` | inet | yes |  |  | yes |
| 11 | `outcome` | character varying(16) | no |  |  |  |
| 12 | `details` | jsonb | no | `'{}'::jsonb` |  |  |
| 13 | `prev_hash` | character varying(64) | no |  | UQ |  |
| 14 | `hash` | character varying(64) | no |  | UQ |  |

Personal or sensitive columns: `client_ip`.

**Rules (constraints)**

- Foreign key `fk_audit_ledger_actor_user_id`: `FOREIGN KEY (actor_user_id) REFERENCES ipdr.app_user(id)`
- Unique `uq_audit_ledger_hash`: `UNIQUE (hash)`
- Unique `uq_audit_ledger_prev_hash`: `UNIQUE (prev_hash)`
- Check `ck_audit_ledger_action_format`: `CHECK (((action)::text ~ '^[a-z][a-z0-9_.]{0,63}$'))`
- Check `ck_audit_ledger_details_object`: `CHECK ((jsonb_typeof(details) = 'object'))`
- Check `ck_audit_ledger_hash_differs`: `CHECK (((hash)::text <> (prev_hash)::text))`
- Check `ck_audit_ledger_hash_format`: `CHECK (((hash)::text ~ '^[0-9a-f]{64}$'))`
- Check `ck_audit_ledger_outcome`: `CHECK (outcome IN ('success', 'denied', 'error'))`
- Check `ck_audit_ledger_prev_hash_format`: `CHECK (((prev_hash)::text ~ '^[0-9a-f]{64}$'))`

**Indexes** (besides the primary key)

- `uq_audit_ledger_hash` (unique): `USING btree (hash)`
- `uq_audit_ledger_prev_hash` (unique): `USING btree (prev_hash)`

**Triggers**

- `trg_audit_ledger_no_modify` (BEFORE DELETE, UPDATE (per row)): Refused: the audit ledger is append-only.
- `trg_audit_ledger_no_truncate` (BEFORE TRUNCATE (per statement)): Refused: the audit ledger is append-only.

<a id="ipdr-alembic_version"></a>
### `ipdr.alembic_version`

*Table, 1 rows, 24 kB, 1 columns.*

Alembic marker: which revision of the IPDR migration chain (`backend/ipdr_alembic`) is applied.

**When it is stored & where it's read**

- **Stored:** `alembic -c ipdr_alembic.ini upgrade head` when the backend starts.
- **Read:** Alembic, to know which migrations are still to run.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `version_num` | character varying(32) | no |  | PK |  |

## 4. Views

This schema has no views.

## 5. Partitions

`ipdr.ipdr_flow` is partitioned by `RANGE (session_start)`: one partition per day. Each partition has the same columns, indexes and rules as its parent; the application always reads and writes the parent.

| Partition | Holds rows where | Rows | Size |
|---|---|---:|---:|
| `ipdr_flow_p20261027` | from `2026-10-27 00:00:00+00` to `2026-10-28 00:00:00+00` | 142 | 224 kB |
| `ipdr_flow_p20261028` | from `2026-10-28 00:00:00+00` to `2026-10-29 00:00:00+00` | 146 | 232 kB |
| `ipdr_flow_p20261029` | from `2026-10-29 00:00:00+00` to `2026-10-30 00:00:00+00` | 160 | 232 kB |
| `ipdr_flow_p20261030` | from `2026-10-30 00:00:00+00` to `2026-10-31 00:00:00+00` | 170 | 240 kB |
| `ipdr_flow_p20261031` | from `2026-10-31 00:00:00+00` to `2026-11-01 00:00:00+00` | 154 | 232 kB |
| `ipdr_flow_p20261101` | from `2026-11-01 00:00:00+00` to `2026-11-02 00:00:00+00` | 210 | 248 kB |
| `ipdr_flow_p20261102` | from `2026-11-02 00:00:00+00` to `2026-11-03 00:00:00+00` | 172 | 240 kB |
| `ipdr_flow_p20261103` | from `2026-11-03 00:00:00+00` to `2026-11-04 00:00:00+00` | 168 | 240 kB |
| `ipdr_flow_p20261104` | from `2026-11-04 00:00:00+00` to `2026-11-05 00:00:00+00` | 148 | 232 kB |
| `ipdr_flow_p20261105` | from `2026-11-05 00:00:00+00` to `2026-11-06 00:00:00+00` | 132 | 224 kB |
| `ipdr_flow_p20261106` | from `2026-11-06 00:00:00+00` to `2026-11-07 00:00:00+00` | 236 | 280 kB |
| `ipdr_flow_p20261107` | from `2026-11-07 00:00:00+00` to `2026-11-08 00:00:00+00` | 142 | 224 kB |
| `ipdr_flow_p20261108` | from `2026-11-08 00:00:00+00` to `2026-11-09 00:00:00+00` | 124 | 224 kB |
| `ipdr_flow_p20261109` | from `2026-11-09 00:00:00+00` to `2026-11-10 00:00:00+00` | 180 | 240 kB |
| `ipdr_flow_p20261122` | from `2026-11-22 00:00:00+00` to `2026-11-23 00:00:00+00` | 0 | 80 kB |
| `ipdr_flow_default` | any other value (default partition) | 0 | 80 kB |

Total: 16 partitions, 2,284 rows.

## 6. Relationships

62 foreign keys link tables of this schema. An arrow goes from the table holding the link to the table it points to.

```mermaid
flowchart LR
  aaa_session -->|supersedes| aaa_session
  aaa_session -->|ingest_batch_id| ingest_batches
  aaa_session -->|operator_id| operators
  anomaly -->|run_id| anomaly_run
  anomaly -->|triaged_by| app_user
  anomaly -->|operator_id| operators
  audit_ledger -->|actor_user_id| app_user
  case_links -->|closed_by| app_user
  case_links -->|created_by| app_user
  cdr_record -->|supersedes| cdr_record
  cdr_record -->|ingest_batch_id| ingest_batches
  cdr_record -->|operator_id| operators
  cell_site -->|supersedes| cell_site
  cell_site -->|ingest_batch_id| ingest_batches
  cell_site -->|operator_id| operators
  device_artefact -->|supersedes| device_artefact
  device_artefact -->|ingest_batch_id| ingest_batches
  device_artefact -->|operator_id| operators
  exports -->|created_by| app_user
  exports -->|case_id| case_links
  exports -->|grant_id| unmask_grants
  flow_template -->|ingest_batch_id| ingest_batches
  flow_template -->|operator_id| operators
  geoip_range -->|version_id| geoip_version
  ingest_batches -->|operator_id| operators
  ingest_rejects -->|batch_id| ingest_batches
  ipdr_flow -->|geoip_version_id| geoip_version
  ipdr_flow -->|ingest_batch_id| ingest_batches
  ipdr_flow -->|operator_id| operators
  mfa_recovery_code -->|user_id| app_user
  nat_translation -->|ingest_batch_id| ingest_batches
  nat_translation -->|supersedes| nat_translation
  nat_translation -->|operator_id| operators
  subscriber_profile -->|ingest_batch_id| ingest_batches
  subscriber_profile -->|operator_id| operators
  subscriber_profile -->|supersedes| subscriber_profile
  ti_indicator -->|snapshot_id| ti_feed_snapshot
  ti_match -->|event_id, session_start| ipdr_flow
  ti_match -->|event_id, session_start| ipdr_flow_default
  ti_match -->|event_id, session_start| ipdr_flow_p20261027
  ti_match -->|event_id, session_start| ipdr_flow_p20261028
  ti_match -->|event_id, session_start| ipdr_flow_p20261029
  ti_match -->|event_id, session_start| ipdr_flow_p20261030
  ti_match -->|event_id, session_start| ipdr_flow_p20261031
  ti_match -->|event_id, session_start| ipdr_flow_p20261101
  ti_match -->|event_id, session_start| ipdr_flow_p20261102
  ti_match -->|event_id, session_start| ipdr_flow_p20261103
  ti_match -->|event_id, session_start| ipdr_flow_p20261104
  ti_match -->|event_id, session_start| ipdr_flow_p20261105
  ti_match -->|event_id, session_start| ipdr_flow_p20261106
  ti_match -->|event_id, session_start| ipdr_flow_p20261107
  ti_match -->|event_id, session_start| ipdr_flow_p20261108
  ti_match -->|event_id, session_start| ipdr_flow_p20261109
  ti_match -->|event_id, session_start| ipdr_flow_p20261122
  ti_match -->|indicator_id| ti_indicator
  unmask_grants -->|approved_by| app_user
  unmask_grants -->|revoked_by| app_user
  unmask_grants -->|user_id| app_user
  unmask_grants -->|case_id| case_links
  user_role -->|role_id| app_role
  user_role -->|granted_by| app_user
  user_role -->|user_id| app_user
```

<details><summary>The same links as a list</summary>

| Table | Column(s) | Points to |
|---|---|---|
| `aaa_session` | `supersedes` | `aaa_session` |
| `aaa_session` | `ingest_batch_id` | `ingest_batches` |
| `aaa_session` | `operator_id` | `operators` |
| `anomaly` | `run_id` | `anomaly_run` |
| `anomaly` | `triaged_by` | `app_user` |
| `anomaly` | `operator_id` | `operators` |
| `audit_ledger` | `actor_user_id` | `app_user` |
| `case_links` | `closed_by` | `app_user` |
| `case_links` | `created_by` | `app_user` |
| `cdr_record` | `supersedes` | `cdr_record` |
| `cdr_record` | `ingest_batch_id` | `ingest_batches` |
| `cdr_record` | `operator_id` | `operators` |
| `cell_site` | `supersedes` | `cell_site` |
| `cell_site` | `ingest_batch_id` | `ingest_batches` |
| `cell_site` | `operator_id` | `operators` |
| `device_artefact` | `supersedes` | `device_artefact` |
| `device_artefact` | `ingest_batch_id` | `ingest_batches` |
| `device_artefact` | `operator_id` | `operators` |
| `exports` | `created_by` | `app_user` |
| `exports` | `case_id` | `case_links` |
| `exports` | `grant_id` | `unmask_grants` |
| `flow_template` | `ingest_batch_id` | `ingest_batches` |
| `flow_template` | `operator_id` | `operators` |
| `geoip_range` | `version_id` | `geoip_version` |
| `ingest_batches` | `operator_id` | `operators` |
| `ingest_rejects` | `batch_id` | `ingest_batches` |
| `ipdr_flow` | `geoip_version_id` | `geoip_version` |
| `ipdr_flow` | `ingest_batch_id` | `ingest_batches` |
| `ipdr_flow` | `operator_id` | `operators` |
| `mfa_recovery_code` | `user_id` | `app_user` |
| `nat_translation` | `ingest_batch_id` | `ingest_batches` |
| `nat_translation` | `supersedes` | `nat_translation` |
| `nat_translation` | `operator_id` | `operators` |
| `subscriber_profile` | `ingest_batch_id` | `ingest_batches` |
| `subscriber_profile` | `operator_id` | `operators` |
| `subscriber_profile` | `supersedes` | `subscriber_profile` |
| `ti_indicator` | `snapshot_id` | `ti_feed_snapshot` |
| `ti_match` | `event_id, session_start` | `ipdr_flow` |
| `ti_match` | `event_id, session_start` | `ipdr_flow_default` |
| `ti_match` | `event_id, session_start` | `ipdr_flow_p20261027` |
| `ti_match` | `event_id, session_start` | `ipdr_flow_p20261028` |
| `ti_match` | `event_id, session_start` | `ipdr_flow_p20261029` |
| `ti_match` | `event_id, session_start` | `ipdr_flow_p20261030` |
| `ti_match` | `event_id, session_start` | `ipdr_flow_p20261031` |
| `ti_match` | `event_id, session_start` | `ipdr_flow_p20261101` |
| `ti_match` | `event_id, session_start` | `ipdr_flow_p20261102` |
| `ti_match` | `event_id, session_start` | `ipdr_flow_p20261103` |
| `ti_match` | `event_id, session_start` | `ipdr_flow_p20261104` |
| `ti_match` | `event_id, session_start` | `ipdr_flow_p20261105` |
| `ti_match` | `event_id, session_start` | `ipdr_flow_p20261106` |
| `ti_match` | `event_id, session_start` | `ipdr_flow_p20261107` |
| `ti_match` | `event_id, session_start` | `ipdr_flow_p20261108` |
| `ti_match` | `event_id, session_start` | `ipdr_flow_p20261109` |
| `ti_match` | `event_id, session_start` | `ipdr_flow_p20261122` |
| `ti_match` | `indicator_id` | `ti_indicator` |
| `unmask_grants` | `approved_by` | `app_user` |
| `unmask_grants` | `revoked_by` | `app_user` |
| `unmask_grants` | `user_id` | `app_user` |
| `unmask_grants` | `case_id` | `case_links` |
| `user_role` | `role_id` | `app_role` |
| `user_role` | `granted_by` | `app_user` |
| `user_role` | `user_id` | `app_user` |

</details>

**Links to other schemas.** There are no foreign keys across schemas. The schemas are tied together by the case id (`KH-YYYY-NNNN`) held as a value, not by foreign keys.

## 7. Triggers and functions

### Functions

| Function | Returns | Language | What it does | Used by triggers on |
|---|---|---|---|---|
| `ipdr_delete_batch(p_batch uuid, p_by text, p_reason text)` | jsonb | plpgsql | Deletes the data of one import batch (needs the user and a reason of at least 5 characters), marks the batch deleted and returns the rows removed per table. | - (called directly) |
| `ipdr_delete_export(p_export uuid, p_by text, p_reason text)` | void | plpgsql | Marks an export as deleted (a tombstone with user, time and reason); the row itself stays. | - (called directly) |
| `ipdr_ensure_flow_partition(p_day date)` | text | plpgsql | Creates the daily partition `ipdr_flow_pYYYYMMDD` of `ipdr_flow` for a day if it doesn't exist yet. | - (called directly) |
| `ipdr_exports_guard()` | trigger | plpgsql | Export records are append-only: the only change allowed is setting the deletion tombstone. | `exports` |
| `ipdr_identity_flags(msisdn text, imsi text, imei text)` | text[] | sql | Flags unusual identifiers: non-Indian MSISDN, M2M (13-digit) MSISDN, inbound roamer (IMSI not 404/405), IMEI failing the Luhn check. | - (called directly) |
| `ipdr_ingest_batches_guard()` | trigger | plpgsql | Import batches can't be deleted (custody records); a deleted batch can't change; controls the allowed status changes. | `ingest_batches` |
| `ipdr_luhn_ok(digits text)` | boolean | sql | True when a string of digits passes the Luhn check (used for IMEIs). | - (called directly) |
| `ipdr_reject_modification()` | trigger | plpgsql | Refuses the operation, with the reason given in the trigger. | `aaa_session`, `audit_ledger`, `cdr_record`, `cell_site`, `device_artefact`, `flow_template`, `ingest_rejects`, `ipdr_flow`, `nat_translation`, `subscriber_profile`, `ti_match` |
| `ipdr_ti_indicator_guard()` | trigger | plpgsql | Threat-indicator versions can't be deleted; the only change allowed is closing one (`valid_to`). | `ti_indicator` |
| `ipdr_unmask_grants_guard()` | trigger | plpgsql | Unmask grants can't be deleted (they are part of the audit record), and the request itself can't change. | `unmask_grants` |

### Triggers

| Table | Trigger | Fires | Function | Effect |
|---|---|---|---|---|
| `aaa_session` | `trg_aaa_session_append_only` | BEFORE UPDATE (per row) | `ipdr_reject_modification` | Refused: evidence is append-only; insert a correcting row that sets supersedes. |
| `audit_ledger` | `trg_audit_ledger_no_modify` | BEFORE DELETE, UPDATE (per row) | `ipdr_reject_modification` | Refused: the audit ledger is append-only. |
| `audit_ledger` | `trg_audit_ledger_no_truncate` | BEFORE TRUNCATE (per statement) | `ipdr_reject_modification` | Refused: the audit ledger is append-only. |
| `cdr_record` | `trg_cdr_record_append_only` | BEFORE UPDATE (per row) | `ipdr_reject_modification` | Refused: evidence is append-only; insert a correcting row that sets supersedes. |
| `cell_site` | `trg_cell_site_append_only` | BEFORE UPDATE (per row) | `ipdr_reject_modification` | Refused: evidence is append-only; insert a correcting row that sets supersedes. |
| `device_artefact` | `trg_device_artefact_append_only` | BEFORE UPDATE (per row) | `ipdr_reject_modification` | Refused: evidence is append-only; insert a correcting row that sets supersedes. |
| `exports` | `trg_exports_append_only` | BEFORE UPDATE (per row) | `ipdr_exports_guard` | Export records are append-only: the only change allowed is setting the deletion tombstone. |
| `flow_template` | `trg_flow_template_append_only` | BEFORE UPDATE (per row) | `ipdr_reject_modification` | Refused: templates are append-only; a changed template is a new row. |
| `ingest_batches` | `trg_ingest_batches_guard` | BEFORE DELETE, UPDATE (per row) | `ipdr_ingest_batches_guard` | Import batches can't be deleted (custody records); a deleted batch can't change; controls the allowed status changes. |
| `ingest_rejects` | `trg_ingest_rejects_append_only` | BEFORE UPDATE (per row) | `ipdr_reject_modification` | Refused: rejects are append-only evidence of parsing. |
| `ipdr_flow` | `trg_ipdr_flow_append_only` | BEFORE UPDATE (per row) | `ipdr_reject_modification` | Refused: evidence is append-only; insert a correcting row that sets supersedes. |
| `nat_translation` | `trg_nat_translation_append_only` | BEFORE UPDATE (per row) | `ipdr_reject_modification` | Refused: evidence is append-only; insert a correcting row that sets supersedes. |
| `subscriber_profile` | `trg_subscriber_profile_append_only` | BEFORE UPDATE (per row) | `ipdr_reject_modification` | Refused: evidence is append-only; insert a correcting row that sets supersedes. |
| `ti_indicator` | `trg_ti_indicator_guard` | BEFORE DELETE, UPDATE (per row) | `ipdr_ti_indicator_guard` | Threat-indicator versions can't be deleted; the only change allowed is closing one (`valid_to`). |
| `ti_match` | `trg_ti_match_append_only` | BEFORE UPDATE (per row) | `ipdr_reject_modification` | Refused: matches are append-only. |
| `unmask_grants` | `trg_unmask_grants_guard` | BEFORE DELETE, UPDATE (per row) | `ipdr_unmask_grants_guard` | Unmask grants can't be deleted (they are part of the audit record), and the request itself can't change. |

## 8. Sequences

Number generators for id columns.

| Sequence | Type | Feeds |
|---|---|---|
| `anomaly_id_seq` | bigint | `ipdr.anomaly.id` |
| `anomaly_run_id_seq` | bigint | `ipdr.anomaly_run.id` |
| `app_role_id_seq` | smallint | `ipdr.app_role.id` |
| `app_user_id_seq` | bigint | `ipdr.app_user.id` |
| `audit_ledger_seq_seq` | bigint | `ipdr.audit_ledger.seq` |
| `case_links_id_seq` | bigint | `ipdr.case_links.id` |
| `flow_template_id_seq` | bigint | `ipdr.flow_template.id` |
| `geoip_range_id_seq` | bigint | `ipdr.geoip_range.id` |
| `geoip_version_id_seq` | integer | `ipdr.geoip_version.id` |
| `ingest_rejects_id_seq` | bigint | `ipdr.ingest_rejects.id` |
| `mfa_recovery_code_id_seq` | bigint | `ipdr.mfa_recovery_code.id` |
| `operators_id_seq` | smallint | `ipdr.operators.id` |
| `ti_feed_snapshot_id_seq` | integer | `ipdr.ti_feed_snapshot.id` |
| `ti_indicator_id_seq` | bigint | `ipdr.ti_indicator.id` |
| `ti_match_id_seq` | bigint | `ipdr.ti_match.id` |

## 9. Access (roles and rights)

**Who may use the schema** (U = use its objects, C = create objects in it):

| Role | Rights on the schema |
|---|---|
| `ipdr_owner` | UC |
| `ipdr_app` | U |

**Rights on tables and views** (number of tables or views on which the role has each right):

| Role | SELECT | INSERT | UPDATE | DELETE | TRUNCATE | REFERENCES | TRIGGER |
|---|---:|---:|---:|---:|---:|---:|---:|
| `ipdr_app` | 26 | 25 | 9 | 1 |  |  |  |
| `ipdr_owner` | 43 | 43 | 43 | 43 | 43 | 43 | 43 |

The application connects with the login set in `.env` (`POSTGRES_USER`). Passwords are never stored in the repository.
