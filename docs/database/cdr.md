# Schema `cdr`: CDR Analysis (call detail records)

Database `pramod-test-2` (PostgreSQL 14.24) on the shared Azure server, read on **2026-12-07 07:03 UTC**. Row counts and sizes are a snapshot: they change as people work. Structure (tables, columns, keys, indexes, triggers) is read from the database itself. No data values are shown in this file, only names, types and counts.

Other schemas of the same database: [`public`](public.md), [`ipdr`](ipdr.md). New here? Start with [README.md](README.md): how the three schemas connect, where to look, and a glossary of terms.

## Quick reference: tables, what they store, when it is stored and where it's read

One row per table, grouped by area: what it stores, **when it is stored** (the action that saves the data) and **where it's read** (the screens, checks and features that use it). Click a name for its full details. New to these terms? See the glossary in [README.md](README.md#glossary).

**Import of CDR files**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **1** | [`import_batches`](#cdr-import_batches) | CDR import runs: case, status, operator, timezone, date range, row counts | **Stored:** A CDR file upload starts a batch; the import updates its status and counts. **Read:** The Imports list, import details and the operator filter. |
| **2** | [`source_files`](#cdr-source_files) | Uploaded CDR files: name, format, size, SHA-256, storage key, status, row counts | **Stored:** When a CDR file is uploaded and stored. **Read:** Imports, record details, error exports, evidence checks and duplicate-file detection. |
| **3** | [`evidence_blob`](#cdr-evidence_blob) | Copies of uploaded CDR files kept inside the database, so evidence survives a lost disk | **Stored:** When an uploaded file is mirrored into the database. **Read:** Restoring a lost file. |
| **4** | [`evidence_blob_chunk`](#cdr-evidence_blob_chunk) | The binary chunks of each `evidence_blob` (storage key, sequence number, data) | **Stored:** Together with `evidence_blob`. **Read:** Restoring a lost file. |
| **5** | [`evidence_withdrawal`](#cdr-evidence_withdrawal) | Source files withdrawn from a case (reason, who, when); the file itself is kept | **Stored:** When a user withdraws a file from a case. **Read:** Every analysis, to leave withdrawn files out. |
| **6** | [`validation_errors`](#cdr-validation_errors) | Row-level problems found while importing CDR records (row, field, error, severity) | **Stored:** During an import, for every row with a problem. **Read:** The import's error list, error summary, error export and record details. |
| **7** | [`duplicate_detections`](#cdr-duplicate_detections) | Duplicates found during imports (file or record) and what was done about them | **Stored:** During an import, when a file or record was already loaded. **Read:** The import's duplicates list. |
| **8** | [`record_identities`](#cdr-record_identities) | Fingerprint of each stored record per case, to recognise re-uploaded duplicates | **Stored:** During an import, one fingerprint per stored record. **Read:** The duplicate check of later imports in the same case. |

**The call records and their contract views**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **9** | [`cdr_records`](#cdr-cdr_records) | The call records: one row per call, SMS or data event (parties, time, IMEI, IMSI, tower) | **Stored:** During an import, one row per call, SMS or data event. **Read:** Record lists, record details, CDR search and analytics, and location analysis. |
| **10** | [`cdr_records_v1`](#cdr-cdr_records_v1) (view) | Stable contract view of cdr_records that the analysis code reads | **Stored:** Never: a view holds no rows; it shows `cdr_records` live. **Read:** Only by an optional CDR adapter, switched off by default; normally unused. |
| **11** | [`source_files_v1`](#cdr-source_files_v1) (view) | Stable contract view of source_files (evidence id, SHA-256, status) | **Stored:** Never: a view holds no rows; it shows `source_files` live. **Read:** Only by an optional CDR custody reader, switched off by default; normally unused. |
| **12** | [`custody_events_v1`](#cdr-custody_events_v1) (view) | The stable, versioned contract view over `custody_events` (public details only) | **Stored:** Never: a view holds no rows; it shows `custody_events` live. **Read:** Only by an optional CDR custody reader, switched off by default; normally unused. |

**Chain of custody and audit**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **13** | [`custody_events`](#cdr-custody_events) | Hash-linked chain of custody of each uploaded file (received, hashed, parsed...) | **Stored:** During upload and import, and by integrity checks. **Read:** The file's evidence view and the chain verification. |
| **14** | [`analysis_custody_events`](#cdr-analysis_custody_events) | Hash-linked chain of every analysis action on a case (search, graph, report...) | **Stored:** When an analyst runs a CDR analysis action. **Read:** The case's analysis custody view, and the custody summary in CDR analysis reports. |
| **15** | [`audit_events`](#cdr-audit_events) | Who did what, when | **Stored:** Every logged CDR action, including `report.export` with the PDF's SHA-256. **Read:** CDR audit lists, per-case action counts, and "Check a report file" (CDR analysis reports). |

**Analyst work**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **16** | [`number_label_events`](#cdr-number_label_events) | Labels given to phone numbers in a case (e.g. suspect, victim), with note and author | **Stored:** When an analyst sets or changes a number's label. **Read:** Current labels in the analysis screens, and label history. |
| **17** | [`analyst_note`](#cdr-analyst_note) | A free-text note an analyst attached to a location finding | **Stored:** Not by the current code (no screen saves to it yet). **Read:** Not by the current code. |
| **18** | [`case_registry`](#cdr-case_registry) | Case ids known to the CDR module (empty: cases come from the main application) | **Stored:** `POST /api/cdr/cases` only. In the merged app cases come from the main application. **Read:** Nothing reads it. |
| **19** | [`case_access`](#cdr-case_access) | CDR users granted access to a case (empty: access follows the main case teams) | **Stored:** With `case_registry`, by `POST /api/cdr/cases`. **Read:** The CDR access check, which adds any granted cases. |

**Location analysis and towers**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **20** | [`cell_tower_version`](#cdr-cell_tower_version) | Cell tower master data by version: identity, location, address, verification | **Stored:** Tower imports (new versions), closing old versions, and verification. **Read:** Location analysis (matching a call's cell to a tower), towers in an area, and the tower register. |
| **21** | [`cell_tower_verification_log`](#cdr-cell_tower_verification_log) | Every change of a tower version's verification status (old, new, note, who) | **Stored:** By a database trigger, whenever a tower version's verification changes. **Read:** The tower's verification history. |
| **22** | [`tower_import_batch`](#cdr-tower_import_batch) | Tower master-data imports: file, operator, effective date, status, row counts | **Stored:** When a tower file is submitted and while it is processed. **Read:** Import status and results, duplicate-file checks, and tower source verification. |
| **23** | [`tower_import_error`](#cdr-tower_import_error) | Row-level problems found in tower imports (row, field, error, severity) | **Stored:** During a tower import, for every row with a problem. **Read:** The tower import's error list. |
| **24** | [`location_finding`](#cdr-location_finding) | Saved location-analysis results (type, parameters, result) with review status | **Stored:** Not by the current code (no screen saves location findings yet). **Read:** Not by the current code. |
| **25** | [`summary_final`](#cdr-summary_final) | Finalised, signed-off location summaries: snapshot, SHA-256, who finalised it | **Stored:** Not by the current code (no screen finalises location summaries yet). **Read:** Not by the current code. |
| **26** | [`d3_file_object`](#cdr-d3_file_object) | Index of the location module's encrypted files (reports, tower CSVs): hashes, path | **Stored:** When the location module stores a file (report or tower CSV). **Read:** Report lists and downloads, file verification, and "Check a report file" (CDR location reports). |
| **27** | [`d3_event_outbox`](#cdr-d3_event_outbox) | Location-module events waiting to be delivered to other systems, once and in order | **Stored:** When the location module records an event; delivery and reconciliation update its state. **Read:** Delivery, reconciliation, evidence history views and outbox metrics. |
| **28** | [`d3_outbox_delivery_log`](#cdr-d3_outbox_delivery_log) | Delivery history of outbox events | **Stored:** On each delivery attempt. **Read:** Reconciliation (delivery receipts). |

**Technical**

| # | Table | What it stores | When it is stored & where it's read |
|---:|---|---|---|
| **29** | [`alembic_version_import`](#cdr-alembic_version_import) | Migration marker: which version of the CDR import structure is applied | **Stored:** CDR import migrations (`backend/cdr_alembic/import`). **Read:** Alembic, to know which migrations are still to run. |
| **30** | [`alembic_version_location`](#cdr-alembic_version_location) | Migration marker: which version of the CDR location structure is applied | **Stored:** CDR location migrations (`backend/cdr_alembic/location`). **Read:** Alembic, to know which migrations are still to run. |

Count check (as pgAdmin shows it): **27 tables** and **3 views** (the entries marked "(view)" above), 30 in all.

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

## 1. Overview

Everything CDR Analysis keeps: the CDR files received for a case and their import runs, the call records, the chain of custody of each file and of each analysis action, the audit log, analysts' notes and labels, tower master data (cell sites, by version) and the location findings and reports made from it.

| | |
|---|---|
| Database | `pramod-test-2` |
| Schema owner | `nrbrrngxmy` |
| Size (tables and indexes) | 5.7 MB |
| Tables | 27 |
| Views | 3 |
| Rows (all tables) | 5,489 |
| Sequences | 7 |
| Triggers | 41 on 18 tables |
| Own functions | 23 |
| Used by | CDR Analysis inside the backend (`backend/app/cdr`), reached through `/api/cdr/*`; screens at `/cdr-ui` (menu: CDR Analysis). |
| Migrations | `backend/cdr_alembic/import` at `f3b8a1c6d7e2` (table `cdr.alembic_version_import`); `backend/cdr_alembic/location` at `0008_tower_india_admin` (table `cdr.alembic_version_location`) |

**Good to know**

- **Case id.** `KH-YYYY-NNNN` is the common case key across schemas: `public.case_families.display_id`, `ipdr.case_links.case_ref`, and `case_id` in the `cdr` tables.
- **Append-only tables.** Many tables are write-once: triggers refuse UPDATE and DELETE (see section "Triggers and functions"). A correction is a new row, never an edit.
- **Hash chains.** File custody (`custody_events`) and analysis custody (`analysis_custody_events`) link each event to the one before with a hash.
- **Files outside the database.** Location reports and tower CSVs are stored encrypted in `data/cdr/d3-store`; `d3_file_object` holds their hashes and paths. The schema is also prepared at start by `backend/app/cdr/provisioning/provision.py`.
- **Contract views.** `cdr_records_v1`, `source_files_v1` and `custody_events_v1` are the stable, versioned way other parts read CDR data.

### How the data flows

The main path through this schema: CDR files come in, become call records, are analysed, and every step is recorded. The tower and location part runs alongside. Dotted arrows are records made automatically.

```mermaid
flowchart TD
  UPL["An analyst uploads CDR files to a case"] --> BAT["Import<br/>import_batches, source_files"]
  BAT -.-> SAFE["Evidence copy and custody<br/>evidence_blob, evidence_blob_chunk, custody_events"]
  BAT --> REC["Call records<br/>cdr_records"]
  BAT --> BAD["Problems found<br/>validation_errors, duplicate_detections, record_identities"]
  REC --> ANA["Analysis: search, graphs, number labels<br/>number_label_events"]
  ANA -.->|"every action"| LOG["analysis_custody_events, audit_events"]
  ANA --> RPT["CDR analysis report<br/>audit_events: report.export"]
  WD["A file is withdrawn<br/>evidence_withdrawal"] -.-> ANA
  TWR["Tower master-data file"] --> TIMP["tower_import_batch, tower_import_error"]
  TIMP --> TV["Towers<br/>cell_tower_version, cell_tower_verification_log"]
  REC --> LOC["Location analysis"]
  TV --> LOC
  LOC --> FILES["Encrypted location reports<br/>d3_file_object"]
  FILES -.-> OUT["Events to other systems<br/>d3_event_outbox, d3_outbox_delivery_log"]
```

Not on this path: the contract views (`cdr_records_v1`, `source_files_v1`, `custody_events_v1`) are off by default, and `analyst_note`, `location_finding` and `summary_final` are not used by the current code. Cases and access come from the main application (`public`), so `case_registry` and `case_access` are normally empty.

## 2. Tables at a glance

Grouped by subject. Click a table name for its columns, keys, indexes and triggers.

### Import of CDR files

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`import_batches`](#cdr-import_batches) | table | 9 | 96 kB | One CDR import run: case, status, file and row counts (accepted, rejected, duplicate), operator, timezone, date range, who and when. |
| [`source_files`](#cdr-source_files) | table | 9 | 176 kB | Each uploaded CDR file: name, format, media type, size, SHA-256, storage key, who received it and when, status, parse options, and row counts. |
| [`evidence_blob`](#cdr-evidence_blob) | table | 6 | 32 kB | Copies of uploaded CDR source files kept inside the database (storage key, SHA-256, size, number of chunks), so evidence survives a lost disk. |
| [`evidence_blob_chunk`](#cdr-evidence_blob_chunk) | table | 6 | 120 kB | The binary chunks of each `evidence_blob` (storage key, sequence number, data). |
| [`evidence_withdrawal`](#cdr-evidence_withdrawal) | table | 0 | 32 kB | A source file withdrawn from a case (reason, who, when). The file is kept; its records are no longer used. |
| [`validation_errors`](#cdr-validation_errors) | table | 15 | 80 kB | A row-level problem found while importing CDR records (row, field, source value, error code, severity, message). |
| [`duplicate_detections`](#cdr-duplicate_detections) | table | 52 | 128 kB | Each duplicate found during an import (duplicate file, or duplicate record within or across files) and what was done about it. |
| [`record_identities`](#cdr-record_identities) | table | 279 | 152 kB | Identity of each stored record per case (its fingerprint) so a re-uploaded record is recognised as a duplicate. |

### The call records and their contract views

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`cdr_records`](#cdr-cdr_records) | table | 279 | 624 kB | The parsed call detail records: one row per call, SMS or data event (A party, B party, time, duration, call type, IMEI, IMSI, tower, LAC, operator), tied to its source file and row. |
| [`cdr_records_v1`](#cdr-cdr_records_v1) | view | - | 0 bytes | VIEW. The stable, versioned contract view over `cdr_records` that the analysis code reads (UTC and local times, durations, source references). |
| [`source_files_v1`](#cdr-source_files_v1) | view | - | 0 bytes | VIEW. The stable, versioned contract view over `source_files` (evidence id, recorded SHA-256, status). |
| [`custody_events_v1`](#cdr-custody_events_v1) | view | - | 0 bytes | VIEW. The stable, versioned contract view over `custody_events` (public details only). |

### Chain of custody and audit

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`custody_events`](#cdr-custody_events) | table | 99 | 168 kB | Hash-linked chain of custody of each uploaded source file (received, hashed, parsed, withdrawn...), per case and import. |
| [`analysis_custody_events`](#cdr-analysis_custody_events) | table | 1,138 | 1.3 MB | Hash-linked chain of custody for CDR analysis: every analysis action on a case (search, graph, report...) is chained to the previous one (`previous_event_hash`, `event_hash`) and points to its audit event. |
| [`audit_events`](#cdr-audit_events) | table | 3,053 | 1.4 MB | Who did what, when. |

### Analyst work

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`number_label_events`](#cdr-number_label_events) | table | 6 | 48 kB | Append-only events giving a phone number a label in a case (for example suspect, victim), with a note and who set it. |
| [`analyst_note`](#cdr-analyst_note) | table | 0 | 24 kB | A free-text note an analyst attached to a location finding. |
| [`case_registry`](#cdr-case_registry) | table | 0 | 24 kB | Registry of case ids known to the CDR module. Empty in this database: cases come from the main application. |
| [`case_access`](#cdr-case_access) | table | 0 | 24 kB | Which CDR users (subjects) were granted access to which case. Empty: access follows the main application's case teams. |

### Location analysis and towers

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`cell_tower_version`](#cdr-cell_tower_version) | table | 15 | 192 kB | Cell tower master data, versioned: one row per version of a tower (network generation, MCC/MNC, area code, cell identity, site, latitude/longitude, address, district, validity, verification status). Used to place records on the map. |
| [`cell_tower_verification_log`](#cdr-cell_tower_verification_log) | table | 1 | 48 kB | Append-only log of every change of a cell tower version's verification status (old status, new status, note, who). |
| [`tower_import_batch`](#cdr-tower_import_batch) | table | 10 | 64 kB | One tower master-data import (file, operator, identifier format, effective date, status) with counts of rows accepted, rejected, warned, new versions, closed versions and unchanged. |
| [`tower_import_error`](#cdr-tower_import_error) | table | 0 | 24 kB | A row-level problem found in a tower import (row number, field, error code, severity, message, raw row). |
| [`location_finding`](#cdr-location_finding) | table | 0 | 32 kB | A saved result of a location analysis (type, parameters, result, rule version) with its review status and reviewer. |
| [`summary_final`](#cdr-summary_final) | table | 0 | 32 kB | A finalised, signed-off summary of a location analysis: parameters, the snapshot, its SHA-256, rule version, who finalised it and when. |
| [`d3_file_object`](#cdr-d3_file_object) | table | 15 | 112 kB | Index of the encrypted files of the location module (reports, tower CSVs): purpose, status, case, name, sizes, SHA-256 of content and ciphertext, storage path, key version, scan result. The bytes are in the file store on disk, not in the database. |
| [`d3_event_outbox`](#cdr-d3_event_outbox) | table | 495 | 784 kB | Outbox of location-module events waiting to be delivered to other systems (payload, hash, delivery status, attempts, lease). Guarantees events are delivered once and in order. |
| [`d3_outbox_delivery_log`](#cdr-d3_outbox_delivery_log) | table | 0 | 24 kB | Append-only delivery history (no UPDATE/DELETE/TRUNCATE; trigger + grants) |

### Technical

| Table | Kind | Rows | Size | What it holds |
|---|---|---:|---:|---|
| [`alembic_version_import`](#cdr-alembic_version_import) | table | 1 | 24 kB | Alembic marker: which revision of the CDR import migration chain (`backend/cdr_alembic/import`) is applied. |
| [`alembic_version_location`](#cdr-alembic_version_location) | table | 1 | 24 kB | Alembic marker: which revision of the CDR location migration chain (`backend/cdr_alembic/location`) is applied. |

## 3. Table details

For each table: what it holds, its columns, and the rules the database enforces on it. **Key**: PK primary key, FK foreign key (links to another table), UQ part of a unique rule. **Personal**: the column holds personal or sensitive data (a person's identity, contact details, device identifiers, IP addresses, secrets).

<a id="cdr-import_batches"></a>
### `cdr.import_batches`

*Table, 9 rows, 96 kB, 19 columns.*

One CDR import run: case, status, file and row counts (accepted, rejected, duplicate), operator, timezone, date range, who and when.

**When it is stored & where it's read**

- **Stored:** A CDR file upload starts a batch; the import updates its status and counts.
- **Read:** The Imports list, import details and the operator filter.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no | `gen_random_uuid()` | PK, UQ |  |
| 2 | `case_id` | text | no |  | UQ |  |
| 3 | `status` | text | no | `'pending'::text` |  |  |
| 4 | `file_count` | integer | no | `0` |  |  |
| 5 | `total_rows` | integer | no | `0` |  |  |
| 6 | `accepted_rows` | integer | no | `0` |  |  |
| 7 | `rejected_rows` | integer | no | `0` |  |  |
| 8 | `duplicate_rows` | integer | no | `0` |  |  |
| 9 | `created_by` | text | yes |  |  |  |
| 10 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 11 | `started_at` | timestamp with time zone | yes |  |  |  |
| 12 | `completed_at` | timestamp with time zone | yes |  |  |  |
| 13 | `notes` | text | yes |  |  |  |
| 14 | `operator` | text | yes |  |  |  |
| 15 | `format_override` | text | yes |  |  |  |
| 16 | `source_timezone` | text | yes |  |  |  |
| 17 | `date_from` | date | yes |  |  |  |
| 18 | `date_to` | date | yes |  |  |  |
| 19 | `date_range_mode` | text | yes |  |  |  |

**Rules (constraints)**

- Unique `uq_import_batches_id_case_id`: `UNIQUE (id, case_id)`
- Check `ck_import_batches_completed_after_started`: `CHECK ((completed_at >= started_at))`
- Check `ck_import_batches_counts_non_negative`: `CHECK (((file_count >= 0) AND (total_rows >= 0) AND (accepted_rows >= 0) AND (rejected_rows >= 0) AND (duplicate_rows >= 0)))`
- Check `ck_import_batches_date_range_mode`: `CHECK (date_range_mode IN ('flag', 'exclude'))`
- Check `ck_import_batches_date_range_order`: `CHECK ((date_from <= date_to))`
- Check `ck_import_batches_format_override`: `CHECK (format_override IN ('csv', 'xls', 'xlsx', 'xml', 'asn1', 'ipdr'))`
- Check `ck_import_batches_status`: `CHECK (status IN ('pending', 'processing', 'completed', 'completed_with_errors', 'failed'))`

**Indexes** (besides the primary key)

- `ix_import_batches_case_id_created_at`: `USING btree (case_id, created_at)`
- `ix_import_batches_operator`: `USING btree (operator)`
- `ix_import_batches_status`: `USING btree (status)`
- `uq_import_batches_id_case_id` (unique): `USING btree (id, case_id)`

<a id="cdr-source_files"></a>
### `cdr.source_files`

*Table, 9 rows, 176 kB, 25 columns.*

Each uploaded CDR file: name, format, media type, size, SHA-256, storage key, who received it and when, status, parse options, and row counts.

**When it is stored & where it's read**

- **Stored:** When a CDR file is uploaded and stored.
- **Read:** Imports, record details, error exports, evidence checks and duplicate-file detection.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no | `gen_random_uuid()` | PK, UQ |  |
| 2 | `import_id` | uuid | no |  | FK → `cdr.import_batches`, UQ |  |
| 3 | `case_id` | text | no |  | FK → `cdr.import_batches`, UQ |  |
| 4 | `original_filename` | text | no |  |  |  |
| 5 | `file_format` | text | no |  |  |  |
| 6 | `declared_media_type` | text | yes |  |  |  |
| 7 | `detected_media_type` | text | yes |  |  |  |
| 8 | `size_bytes` | bigint | no |  |  |  |
| 9 | `sha256` | text | no |  |  |  |
| 10 | `storage_key` | text | no |  | UQ |  |
| 11 | `received_at` | timestamp with time zone | no | `now()` |  |  |
| 12 | `received_by` | text | yes |  |  |  |
| 13 | `status` | text | no | `'received'::text` |  |  |
| 14 | `parse_options` | jsonb | yes |  |  |  |
| 15 | `source_timezone` | text | yes |  |  |  |
| 16 | `total_rows` | integer | no | `0` |  |  |
| 17 | `accepted_rows` | integer | no | `0` |  |  |
| 18 | `rejected_rows` | integer | no | `0` |  |  |
| 19 | `duplicate_rows` | integer | no | `0` |  |  |
| 20 | `duplicate_of_file_id` | uuid | yes |  | FK → `cdr.source_files` |  |
| 21 | `error_code` | text | yes |  |  |  |
| 22 | `error_message` | text | yes |  |  |  |
| 23 | `processing_started_at` | timestamp with time zone | yes |  |  |  |
| 24 | `processing_completed_at` | timestamp with time zone | yes |  |  |  |
| 25 | `declared_operator` | text | yes |  |  |  |

**Rules (constraints)**

- Foreign key `fk_source_files_duplicate_of_file_id_source_files`: `FOREIGN KEY (duplicate_of_file_id) REFERENCES cdr.source_files(id) ON DELETE RESTRICT`
- Foreign key `fk_source_files_import_id_import_batches`: `FOREIGN KEY (import_id, case_id) REFERENCES cdr.import_batches(id, case_id) ON DELETE RESTRICT`
- Unique `uq_source_files_id_case_id`: `UNIQUE (id, case_id)`
- Unique `uq_source_files_id_import_id_case_id`: `UNIQUE (id, import_id, case_id)`
- Unique `uq_source_files_storage_key`: `UNIQUE (storage_key)`
- Check `ck_source_files_counts_non_negative`: `CHECK (((total_rows >= 0) AND (accepted_rows >= 0) AND (rejected_rows >= 0) AND (duplicate_rows >= 0)))`
- Check `ck_source_files_file_format`: `CHECK (file_format IN ('csv', 'xls', 'xlsx', 'xml', 'asn1', 'ipdr'))`
- Check `ck_source_files_not_duplicate_of_self`: `CHECK ((duplicate_of_file_id <> id))`
- Check `ck_source_files_processing_completed_after_started`: `CHECK ((processing_completed_at >= processing_started_at))`
- Check `ck_source_files_sha256_format`: `CHECK ((sha256 ~ '^[0-9a-f]{64}$'))`
- Check `ck_source_files_size_bytes_positive`: `CHECK ((size_bytes > 0))`
- Check `ck_source_files_status`: `CHECK (status IN ('received', 'processing', 'completed', 'completed_with_errors', 'failed', 'rejected'))`

**Indexes** (besides the primary key)

- `ix_source_files_case_id_sha256`: `USING btree (case_id, sha256)`
- `ix_source_files_import_id`: `USING btree (import_id)`
- `ix_source_files_sha256`: `USING btree (sha256)`
- `uq_source_files_id_case_id` (unique): `USING btree (id, case_id)`
- `uq_source_files_id_import_id_case_id` (unique): `USING btree (id, import_id, case_id)`
- `uq_source_files_storage_key` (unique): `USING btree (storage_key)`

**Triggers**

- `trg_source_files_no_truncate` (BEFORE TRUNCATE (per statement)): Source files are evidence: no DELETE or TRUNCATE, and their identifying columns (import, case, file name, format, size, hash...) can't change.
- `trg_source_files_protect_evidence` (BEFORE DELETE, UPDATE (per row)): Source files are evidence: no DELETE or TRUNCATE, and their identifying columns (import, case, file name, format, size, hash...) can't change.

<a id="cdr-evidence_blob"></a>
### `cdr.evidence_blob`

*Table, 6 rows, 32 kB, 5 columns.*

Copies of uploaded CDR source files kept inside the database (storage key, SHA-256, size, number of chunks), so evidence survives a lost disk.

**When it is stored & where it's read**

- **Stored:** When an uploaded file is mirrored into the database.
- **Read:** Restoring a lost file.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `storage_key` | text | no |  | PK |  |
| 2 | `sha256` | character(64) | no |  |  |  |
| 3 | `size_bytes` | bigint | no |  |  |  |
| 4 | `chunk_count` | integer | no |  |  |  |
| 5 | `stored_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Check `evidence_blob_chunk_count_check`: `CHECK ((chunk_count >= 0))`
- Check `evidence_blob_size_bytes_check`: `CHECK ((size_bytes >= 0))`

**Triggers**

- `trg_evidence_blob_append_only` (BEFORE DELETE, UPDATE (per row)): Evidence copies are append-only: refuses UPDATE and DELETE.

<a id="cdr-evidence_blob_chunk"></a>
### `cdr.evidence_blob_chunk`

*Table, 6 rows, 120 kB, 3 columns.*

The binary chunks of each `evidence_blob` (storage key, sequence number, data).

**When it is stored & where it's read**

- **Stored:** Together with `evidence_blob`.
- **Read:** Restoring a lost file.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `storage_key` | text | no |  | PK |  |
| 2 | `seq` | integer | no |  | PK |  |
| 3 | `data` | bytea | no |  |  |  |

**Rules (constraints)**

- Check `evidence_blob_chunk_seq_check`: `CHECK ((seq >= 0))`

**Triggers**

- `trg_evidence_blob_chunk_append_only` (BEFORE DELETE, UPDATE (per row)): Evidence copies are append-only: refuses UPDATE and DELETE.

<a id="cdr-evidence_withdrawal"></a>
### `cdr.evidence_withdrawal`

*Table, 0 rows, 32 kB, 5 columns.*

A source file withdrawn from a case (reason, who, when). The file is kept; its records are no longer used.

**When it is stored & where it's read**

- **Stored:** When a user withdraws a file from a case.
- **Read:** Every analysis, to leave withdrawn files out.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `source_file_id` | uuid | no |  | PK |  |
| 2 | `case_id` | text | no |  |  |  |
| 3 | `reason` | text | no |  |  |  |
| 4 | `withdrawn_by` | text | no |  |  |  |
| 5 | `withdrawn_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Check `evidence_withdrawal_reason_check`: `CHECK ((length(btrim(reason)) >= 5))`

**Triggers**

- `trg_evidence_withdrawal_permanent` (BEFORE DELETE, UPDATE (per row)): Withdrawal records are permanent: refuses UPDATE and DELETE.

<a id="cdr-validation_errors"></a>
### `cdr.validation_errors`

*Table, 15 rows, 80 kB, 13 columns.*

A row-level problem found while importing CDR records (row, field, source value, error code, severity, message).

**When it is stored & where it's read**

- **Stored:** During an import, for every row with a problem.
- **Read:** The import's error list, error summary, error export and record details.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no | `gen_random_uuid()` | PK |  |
| 2 | `case_id` | text | no |  | FK → `cdr.source_files` |  |
| 3 | `import_id` | uuid | no |  | FK → `cdr.source_files` |  |
| 4 | `source_file_id` | uuid | no |  | FK → `cdr.source_files` |  |
| 5 | `source_row_number` | integer | yes |  |  |  |
| 6 | `cdr_record_id` | uuid | yes |  | FK → `cdr.cdr_records` |  |
| 7 | `field_name` | text | yes |  |  |  |
| 8 | `source_column` | text | yes |  |  |  |
| 9 | `source_value` | text | yes |  |  |  |
| 10 | `error_code` | text | no |  |  |  |
| 11 | `severity` | text | no |  |  |  |
| 12 | `message` | text | no |  |  |  |
| 13 | `created_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_validation_errors_cdr_record_id_cdr_records`: `FOREIGN KEY (cdr_record_id) REFERENCES cdr.cdr_records(id) ON DELETE RESTRICT`
- Foreign key `fk_validation_errors_source_file_id_source_files`: `FOREIGN KEY (source_file_id, import_id, case_id) REFERENCES cdr.source_files(id, import_id, case_id) ON DELETE RESTRICT`
- Check `ck_validation_errors_accepted_record_only_warnings`: `CHECK (((cdr_record_id IS NULL) OR (severity = 'warning')))`
- Check `ck_validation_errors_severity`: `CHECK (severity IN ('error', 'warning'))`
- Check `ck_validation_errors_source_row_number_positive`: `CHECK ((source_row_number >= 1))`

**Indexes** (besides the primary key)

- `ix_validation_errors_cdr_record_id`: `USING btree (cdr_record_id)`
- `ix_validation_errors_import_id_error_code`: `USING btree (import_id, error_code)`
- `ix_validation_errors_source_file_id_source_row_number`: `USING btree (source_file_id, source_row_number)`

<a id="cdr-duplicate_detections"></a>
### `cdr.duplicate_detections`

*Table, 52 rows, 128 kB, 13 columns.*

Each duplicate found during an import (duplicate file, or duplicate record within or across files) and what was done about it.

**When it is stored & where it's read**

- **Stored:** During an import, when a file or record was already loaded.
- **Read:** The import's duplicates list.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no | `gen_random_uuid()` | PK |  |
| 2 | `case_id` | text | no |  | FK → `cdr.source_files` |  |
| 3 | `import_id` | uuid | no |  | FK → `cdr.source_files` |  |
| 4 | `source_file_id` | uuid | no |  | FK → `cdr.source_files` |  |
| 5 | `duplicate_type` | text | no |  |  |  |
| 6 | `source_row_number` | integer | yes |  |  |  |
| 7 | `cdr_record_id` | uuid | yes |  | FK → `cdr.cdr_records` |  |
| 8 | `matched_source_file_id` | uuid | yes |  | FK → `cdr.source_files` |  |
| 9 | `matched_cdr_record_id` | uuid | yes |  | FK → `cdr.cdr_records` |  |
| 10 | `match_basis` | text | no |  |  |  |
| 11 | `match_value` | text | no |  |  |  |
| 12 | `action_taken` | text | no |  |  |  |
| 13 | `detected_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_duplicate_detections_cdr_record_id_cdr_records`: `FOREIGN KEY (cdr_record_id) REFERENCES cdr.cdr_records(id) ON DELETE RESTRICT`
- Foreign key `fk_duplicate_detections_matched_cdr_record_id_cdr_records`: `FOREIGN KEY (matched_cdr_record_id) REFERENCES cdr.cdr_records(id) ON DELETE RESTRICT`
- Foreign key `fk_duplicate_detections_matched_source_file_id_source_files`: `FOREIGN KEY (matched_source_file_id) REFERENCES cdr.source_files(id) ON DELETE RESTRICT`
- Foreign key `fk_duplicate_detections_source_file_id_source_files`: `FOREIGN KEY (source_file_id, import_id, case_id) REFERENCES cdr.source_files(id, import_id, case_id) ON DELETE RESTRICT`
- Check `ck_duplicate_detections_action_taken`: `CHECK (action_taken IN ('flagged', 'skipped'))`
- Check `ck_duplicate_detections_duplicate_type`: `CHECK (duplicate_type IN ('file', 'record'))`
- Check `ck_duplicate_detections_file_duplicate_shape`: `CHECK (((duplicate_type <> 'file') OR ((match_basis = 'sha256') AND (matched_source_file_id IS NOT NULL) AND (source_row_number IS NULL) AND (cdr_record_id IS NULL) AND (matched_cdr_record_id IS NULL))))`
- Check `ck_duplicate_detections_match_basis`: `CHECK (match_basis IN ('sha256', 'record_fingerprint'))`
- Check `ck_duplicate_detections_match_value_format`: `CHECK ((match_value ~ '^[0-9a-f]{64}$'))`
- Check `ck_duplicate_detections_record_duplicate_shape`: `CHECK (((duplicate_type <> 'record') OR ((match_basis = 'record_fingerprint') AND (source_row_number IS NOT NULL) AND (matched_cdr_record_id IS NOT NULL))))`
- Check `ck_duplicate_detections_source_row_number_positive`: `CHECK ((source_row_number >= 1))`

**Indexes** (besides the primary key)

- `ix_duplicate_detections_import_id`: `USING btree (import_id)`
- `ix_duplicate_detections_matched_cdr_record_id`: `USING btree (matched_cdr_record_id)`
- `ix_duplicate_detections_matched_source_file_id`: `USING btree (matched_source_file_id)`
- `ix_duplicate_detections_source_file_id`: `USING btree (source_file_id)`

<a id="cdr-record_identities"></a>
### `cdr.record_identities`

*Table, 279 rows, 152 kB, 5 columns.*

Identity of each stored record per case (its fingerprint) so a re-uploaded record is recognised as a duplicate.

**When it is stored & where it's read**

- **Stored:** During an import, one fingerprint per stored record.
- **Read:** The duplicate check of later imports in the same case.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `case_id` | text | no |  | PK |  |
| 2 | `record_fingerprint` | text | no |  | PK |  |
| 3 | `cdr_record_id` | uuid | no |  | FK → `cdr.cdr_records`, UQ |  |
| 4 | `import_id` | uuid | no |  |  |  |
| 5 | `created_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_record_identities_cdr_record_id_cdr_records`: `FOREIGN KEY (cdr_record_id) REFERENCES cdr.cdr_records(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED`
- Unique `uq_record_identities_cdr_record_id`: `UNIQUE (cdr_record_id)`
- Check `ck_record_identities_record_fingerprint_format`: `CHECK ((record_fingerprint ~ '^[0-9a-f]{64}$'))`

**Indexes** (besides the primary key)

- `uq_record_identities_cdr_record_id` (unique): `USING btree (cdr_record_id)`

<a id="cdr-cdr_records"></a>
### `cdr.cdr_records`

*Table, 279 rows, 624 kB, 32 columns.*

The parsed call detail records: one row per call, SMS or data event (A party, B party, time, duration, call type, IMEI, IMSI, tower, LAC, operator), tied to its source file and row.

**When it is stored & where it's read**

- **Stored:** During an import, one row per call, SMS or data event.
- **Read:** Record lists, record details, CDR search and analytics, and location analysis.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no | `gen_random_uuid()` | PK |  |
| 2 | `source_file_id` | uuid | no |  | FK → `cdr.source_files`, UQ |  |
| 3 | `source_row_number` | integer | no |  | UQ |  |
| 4 | `source_values` | jsonb | no |  |  |  |
| 5 | `record_fingerprint` | text | no |  |  |  |
| 6 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 7 | `record_id` | text | yes |  |  |  |
| 8 | `case_id` | text | no |  | FK → `cdr.source_files` |  |
| 9 | `import_id` | uuid | no |  | FK → `cdr.source_files` |  |
| 10 | `a_party` | text | yes |  |  | yes |
| 11 | `b_party` | text | yes |  |  | yes |
| 12 | `timestamp` | timestamp without time zone | yes |  |  |  |
| 13 | `duration_seconds` | integer | yes |  |  |  |
| 14 | `call_type` | text | yes |  |  |  |
| 15 | `imei` | text | yes |  |  | yes |
| 16 | `imsi` | text | yes |  |  | yes |
| 17 | `tower_id` | text | yes |  |  |  |
| 18 | `lac` | text | yes |  |  |  |
| 19 | `operator` | text | yes |  |  |  |
| 20 | `network_type` | text | yes |  |  |  |
| 21 | `source_file` | text | yes |  |  |  |
| 22 | `timestamp_utc` | timestamp with time zone | yes |  |  |  |
| 23 | `timestamp_utc_offset_minutes` | integer | yes |  |  |  |
| 24 | `timestamp_tz_source` | text | yes |  |  |  |
| 25 | `call_direction` | text | yes |  |  |  |
| 26 | `service_type` | text | yes |  |  |  |
| 27 | `date_range_status` | text | yes |  |  |  |
| 28 | `network_generation` | text | yes |  |  |  |
| 29 | `timestamp_timezone` | text | yes |  |  |  |
| 30 | `a_party_canonical` | text | yes |  |  | yes |
| 31 | `b_party_canonical` | text | yes |  |  | yes |
| 32 | `msisdn_rule_version` | text | yes |  |  | yes |

Personal or sensitive columns: `a_party`, `b_party`, `imei`, `imsi`, `a_party_canonical`, `b_party_canonical`, `msisdn_rule_version`.

**Rules (constraints)**

- Foreign key `fk_cdr_records_source_file_id_source_files`: `FOREIGN KEY (source_file_id, import_id, case_id) REFERENCES cdr.source_files(id, import_id, case_id) ON DELETE RESTRICT`
- Unique `uq_cdr_records_source_file_id_source_row_number`: `UNIQUE (source_file_id, source_row_number)`
- Check `ck_cdr_records_a_party_canonical`: `CHECK (((a_party_canonical IS NULL) OR ((msisdn_rule_version = 'np-msisdn.v1') AND (a_party_canonical ~ '^9779[0-9]{9}$')) OR ((msisdn_rule_version = 'in-msisdn.v1') AND (a_party_canonical ~ '^91[6-9][0-9]{9}$'))))`
- Check `ck_cdr_records_b_party_canonical`: `CHECK (((b_party_canonical IS NULL) OR ((msisdn_rule_version = 'np-msisdn.v1') AND (b_party_canonical ~ '^9779[0-9]{9}$')) OR ((msisdn_rule_version = 'in-msisdn.v1') AND (b_party_canonical ~ '^91[6-9][0-9]{9}$'))))`
- Check `ck_cdr_records_call_direction`: `CHECK (call_direction IN ('incoming', 'outgoing'))`
- Check `ck_cdr_records_date_range_status`: `CHECK (date_range_status IN ('in_range', 'out_of_range', 'not_evaluated'))`
- Check `ck_cdr_records_duration_seconds_non_negative`: `CHECK ((duration_seconds >= 0))`
- Check `ck_cdr_records_msisdn_canonical_has_rule`: `CHECK ((((a_party_canonical IS NULL) AND (b_party_canonical IS NULL)) OR (msisdn_rule_version IS NOT NULL)))`
- Check `ck_cdr_records_msisdn_rule_version`: `CHECK (msisdn_rule_version IN ('np-msisdn.v1', 'in-msisdn.v1'))`
- Check `ck_cdr_records_network_generation`: `CHECK (network_generation IN ('2G', '3G', '4G', '5G'))`
- Check `ck_cdr_records_record_fingerprint_format`: `CHECK ((record_fingerprint ~ '^[0-9a-f]{64}$'))`
- Check `ck_cdr_records_service_type`: `CHECK (service_type IN ('voice', 'sms', 'data'))`
- Check `ck_cdr_records_source_row_number_positive`: `CHECK ((source_row_number >= 1))`
- Check `ck_cdr_records_source_values_is_object`: `CHECK ((jsonb_typeof(source_values) = 'object'))`
- Check `ck_cdr_records_timestamp_timezone_matches_source`: `CHECK (((timestamp_timezone IS NOT NULL) = (NOT (timestamp_tz_source IS DISTINCT FROM 'import_timezone')))) NOT VALID`
- Check `ck_cdr_records_timestamp_tz_source`: `CHECK (timestamp_tz_source IN ('source_offset', 'import_timezone'))`
- Check `ck_cdr_records_timestamp_utc_has_source`: `CHECK (((timestamp_utc IS NULL) = (timestamp_tz_source IS NULL)))`

**Indexes** (besides the primary key)

- `ix_cdr_records_case_id_a_party`: `USING btree (case_id, a_party)`
- `ix_cdr_records_case_id_a_party_canonical`: `USING btree (case_id, a_party_canonical)`
- `ix_cdr_records_case_id_b_party`: `USING btree (case_id, b_party)`
- `ix_cdr_records_case_id_b_party_canonical`: `USING btree (case_id, b_party_canonical)`
- `ix_cdr_records_case_id_imei`: `USING btree (case_id, imei)`
- `ix_cdr_records_case_id_imsi`: `USING btree (case_id, imsi)`
- `ix_cdr_records_case_id_record_fingerprint`: `USING btree (case_id, record_fingerprint)`
- `ix_cdr_records_case_id_timestamp`: `USING btree (case_id, "timestamp")`
- `ix_cdr_records_case_id_timestamp_utc`: `USING btree (case_id, timestamp_utc)`
- `ix_cdr_records_case_id_tower_id`: `USING btree (case_id, tower_id)`
- `ix_cdr_records_import_id`: `USING btree (import_id)`
- `uq_cdr_records_source_file_id_source_row_number` (unique): `USING btree (source_file_id, source_row_number)`

<a id="cdr-custody_events"></a>
### `cdr.custody_events`

*Table, 99 rows, 168 kB, 13 columns.*

Hash-linked chain of custody of each uploaded source file (received, hashed, parsed, withdrawn...), per case and import.

**When it is stored & where it's read**

- **Stored:** During upload and import, and by integrity checks.
- **Read:** The file's evidence view and the chain verification.
- **Automatic:** Append-only: triggers refuse UPDATE, DELETE and TRUNCATE.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `id` | uuid | no | `gen_random_uuid()` | PK |  |
| 2 | `source_file_id` | uuid | no |  | FK → `cdr.source_files`, UQ |  |
| 3 | `case_id` | text | no |  | FK → `cdr.source_files` |  |
| 4 | `import_id` | uuid | yes |  | FK → `cdr.import_batches` |  |
| 5 | `sequence_number` | integer | no |  | UQ |  |
| 6 | `event_type` | text | no |  |  |  |
| 7 | `occurred_at` | timestamp with time zone | no | `now()` |  |  |
| 8 | `actor_type` | text | no |  |  |  |
| 9 | `actor_id` | text | yes |  |  |  |
| 10 | `sha256_observed` | text | yes |  |  |  |
| 11 | `details` | jsonb | yes |  |  |  |
| 12 | `previous_event_hash` | text | yes |  |  |  |
| 13 | `event_hash` | text | no |  |  |  |

**Rules (constraints)**

- Foreign key `fk_custody_events_import_id_import_batches`: `FOREIGN KEY (import_id, case_id) REFERENCES cdr.import_batches(id, case_id) ON DELETE RESTRICT`
- Foreign key `fk_custody_events_source_file_id_source_files`: `FOREIGN KEY (source_file_id, case_id) REFERENCES cdr.source_files(id, case_id) ON DELETE RESTRICT`
- Unique `uq_custody_events_source_file_id_sequence_number`: `UNIQUE (source_file_id, sequence_number)`
- Check `ck_custody_events_actor_type`: `CHECK (actor_type IN ('user', 'system'))`
- Check `ck_custody_events_event_hash_format`: `CHECK ((event_hash ~ '^[0-9a-f]{64}$'))`
- Check `ck_custody_events_event_type`: `CHECK (event_type IN ('received', 'hash_computed', 'stored', 'processing_started', 'processing_completed', 'processing_failed', 'integrity_verified', 'integrity_failed'))`
- Check `ck_custody_events_previous_event_hash_format`: `CHECK ((previous_event_hash ~ '^[0-9a-f]{64}$'))`
- Check `ck_custody_events_previous_hash_iff_not_first`: `CHECK (((sequence_number = 1) = (previous_event_hash IS NULL)))`
- Check `ck_custody_events_sequence_number_positive`: `CHECK ((sequence_number >= 1))`
- Check `ck_custody_events_sha256_observed_format`: `CHECK ((sha256_observed ~ '^[0-9a-f]{64}$'))`

**Indexes** (besides the primary key)

- `ix_custody_events_case_id_occurred_at`: `USING btree (case_id, occurred_at)`
- `uq_custody_events_source_file_id_sequence_number` (unique): `USING btree (source_file_id, sequence_number)`

**Triggers**

- `trg_custody_events_append_only` (BEFORE DELETE, UPDATE (per row)): Append-only: refuses UPDATE, DELETE and TRUNCATE.
- `trg_custody_events_no_truncate` (BEFORE TRUNCATE (per statement)): Append-only: refuses UPDATE, DELETE and TRUNCATE.

<a id="cdr-analysis_custody_events"></a>
### `cdr.analysis_custody_events`

*Table, 1,138 rows, 1.3 MB, 15 columns.*

Hash-linked chain of custody for CDR analysis: every analysis action on a case (search, graph, report...) is chained to the previous one (`previous_event_hash`, `event_hash`) and points to its audit event.

**When it is stored & where it's read**

- **Stored:** When an analyst runs a CDR analysis action.
- **Read:** The case's analysis custody view, and the custody summary in CDR analysis reports.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `custody_id` | bigint | no | `nextval('cdr.analysis_custody_events_custody_id_seq'::regclass)` | PK |  |
| 2 | `case_id` | character varying(100) | no |  | UQ |  |
| 3 | `sequence_number` | integer | no |  | UQ |  |
| 4 | `occurred_at` | timestamp with time zone | no |  |  |  |
| 5 | `action_type` | character varying(80) | no |  |  |  |
| 6 | `analyst_id` | character varying(150) | no |  |  |  |
| 7 | `auth_mode` | character varying(30) | no |  |  |  |
| 8 | `resource` | character varying(255) | no |  |  |  |
| 9 | `parameters_sha256` | character(64) | no |  |  |  |
| 10 | `output_sha256` | character(64) | yes |  |  |  |
| 11 | `result_count` | integer | yes |  |  |  |
| 12 | `outcome` | character varying(30) | no |  |  |  |
| 13 | `audit_event_id` | bigint | yes |  |  |  |
| 14 | `previous_event_hash` | character(64) | yes |  |  |  |
| 15 | `event_hash` | character(64) | no |  |  |  |

**Rules (constraints)**

- Unique `analysis_custody_case_seq`: `UNIQUE (case_id, sequence_number)`
- Check `analysis_custody_events_sequence_number_check`: `CHECK ((sequence_number >= 1))`
- Check `analysis_custody_first_has_no_previous`: `CHECK (((sequence_number = 1) = (previous_event_hash IS NULL)))`

**Indexes** (besides the primary key)

- `analysis_custody_case_seq` (unique): `USING btree (case_id, sequence_number)`
- `idx_analysis_custody_case`: `USING btree (case_id, sequence_number)`

**Triggers**

- `trg_analysis_custody_append_only` (BEFORE DELETE, UPDATE (per row)): Append-only: refuses UPDATE and DELETE.
- `trg_analysis_custody_no_truncate` (BEFORE TRUNCATE (per statement)): Append-only: refuses UPDATE and DELETE.

<a id="cdr-audit_events"></a>
### `cdr.audit_events`

*Table, 3,053 rows, 1.4 MB, 11 columns.*

Who did what, when.

**When it is stored & where it's read**

- **Stored:** Every logged CDR action, including `report.export` with the PDF's SHA-256.
- **Read:** CDR audit lists, per-case action counts, and "Check a report file" (CDR analysis reports).

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `event_id` | bigint | no | `nextval('cdr.audit_events_event_id_seq'::regclass)` | PK |  |
| 2 | `occurred_at` | timestamp with time zone | no | `now()` |  |  |
| 3 | `analyst_id` | character varying(150) | no |  |  |  |
| 4 | `auth_mode` | character varying(30) | no |  |  |  |
| 5 | `case_id` | character varying(100) | yes |  |  |  |
| 6 | `action_type` | character varying(80) | no |  |  |  |
| 7 | `resource` | character varying(255) | no |  |  |  |
| 8 | `parameters` | jsonb | no | `'{}'::jsonb` |  |  |
| 9 | `result_count` | integer | yes |  |  |  |
| 10 | `outcome` | character varying(30) | no | `'success'::character varying` |  |  |
| 11 | `client_ip` | character varying(64) | yes |  |  | yes |

Personal or sensitive columns: `client_ip`.

**Indexes** (besides the primary key)

- `idx_audit_analyst`: `USING btree (analyst_id, occurred_at DESC)`
- `idx_audit_case_time`: `USING btree (case_id, occurred_at DESC)`

**Triggers**

- `trg_audit_events_append_only` (BEFORE DELETE, UPDATE (per row)): Append-only: refuses UPDATE and DELETE.
- `trg_audit_events_no_truncate` (BEFORE TRUNCATE (per statement)): Append-only: refuses UPDATE and DELETE.

<a id="cdr-number_label_events"></a>
### `cdr.number_label_events`

*Table, 6 rows, 48 kB, 8 columns.*

Append-only events giving a phone number a label in a case (for example suspect, victim), with a note and who set it.

**When it is stored & where it's read**

- **Stored:** When an analyst sets or changes a number's label.
- **Read:** Current labels in the analysis screens, and label history.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `label_event_id` | bigint | no | `nextval('cdr.number_label_events_label_event_id_seq'::regclass)` | PK |  |
| 2 | `occurred_at` | timestamp with time zone | no | `now()` |  |  |
| 3 | `case_id` | character varying(100) | no |  |  |  |
| 4 | `number` | character varying(40) | no |  |  |  |
| 5 | `label` | character varying(30) | yes |  |  |  |
| 6 | `note` | character varying(500) | yes |  |  |  |
| 7 | `set_by` | character varying(150) | no |  |  |  |
| 8 | `auth_mode` | character varying(30) | no |  |  |  |

**Rules (constraints)**

- Check `number_label_events_label`: `CHECK (((label IS NULL) OR label IN ('suspect', 'associate', 'person_of_interest')))`

**Indexes** (besides the primary key)

- `idx_number_label_case_number`: `USING btree (case_id, number, label_event_id DESC)`

**Triggers**

- `trg_number_label_events_append_only` (BEFORE DELETE, UPDATE (per row)): Append-only: refuses UPDATE and DELETE.
- `trg_number_label_events_no_truncate` (BEFORE TRUNCATE (per statement)): Append-only: refuses UPDATE and DELETE.

<a id="cdr-analyst_note"></a>
### `cdr.analyst_note`

*Table, 0 rows, 24 kB, 6 columns.*

A free-text note an analyst attached to a location finding.

**When it is stored & where it's read**

- **Stored:** Not by the current code.
- **Read:** Not by the current code.
- **Note:** The table exists, but no screen or job uses it yet.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `note_id` | uuid | no |  | PK |  |
| 2 | `case_id` | character varying(64) | no |  | FK → `cdr.location_finding` |  |
| 3 | `finding_id` | uuid | yes |  | FK → `cdr.location_finding` |  |
| 4 | `text` | text | no |  |  |  |
| 5 | `created_by` | character varying(64) | no |  |  |  |
| 6 | `created_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_analyst_note_finding_id_location_finding`: `FOREIGN KEY (finding_id, case_id) REFERENCES cdr.location_finding(finding_id, case_id)`
- Check `ck_analyst_note_case_id_format`: `CHECK (((case_id)::text ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'))`
- Check `ck_analyst_note_text_length`: `CHECK (((char_length(text) >= 1) AND (char_length(text) <= 4000)))`

**Indexes** (besides the primary key)

- `ix_analyst_note_case_id_created_at`: `USING btree (case_id, created_at)`

**Triggers**

- `trg_analyst_note_guard` (BEFORE DELETE, UPDATE (per row)): Append-only: refuses UPDATE and DELETE.
- `trg_analyst_note_insert_guard` (BEFORE INSERT (per row)): Sets `created_at` to the database's time on INSERT.
- `trg_analyst_note_no_truncate` (BEFORE TRUNCATE (per statement)): Refuses TRUNCATE of the table.

<a id="cdr-case_registry"></a>
### `cdr.case_registry`

*Table, 0 rows, 24 kB, 3 columns.*

Registry of case ids known to the CDR module. Empty in this database: cases come from the main application.

**When it is stored & where it's read**

- **Stored:** `POST /api/cdr/cases` only. In the merged app cases come from the main application.
- **Read:** Nothing reads it.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `case_id` | text | no |  | PK |  |
| 2 | `created_by` | text | no |  |  |  |
| 3 | `created_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Check `ck_case_registry_format`: `CHECK (((case_id = btrim(case_id)) AND ((length(case_id) >= 1) AND (length(case_id) <= 200))))`

**Indexes** (besides the primary key)

- `uq_case_registry_case_id_lower` (unique): `USING btree (lower(case_id))`

<a id="cdr-case_access"></a>
### `cdr.case_access`

*Table, 0 rows, 24 kB, 4 columns.*

Which CDR users (subjects) were granted access to which case. Empty: access follows the main application's case teams.

**When it is stored & where it's read**

- **Stored:** With `case_registry`, by `POST /api/cdr/cases`.
- **Read:** The CDR access check, which adds any granted cases.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `case_id` | text | no |  | PK, FK → `cdr.case_registry` |  |
| 2 | `subject` | text | no |  | PK |  |
| 3 | `granted_by` | text | no |  |  |  |
| 4 | `granted_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_case_access_case_id_case_registry`: `FOREIGN KEY (case_id) REFERENCES cdr.case_registry(case_id) ON DELETE RESTRICT`

**Indexes** (besides the primary key)

- `ix_case_access_subject`: `USING btree (subject)`

<a id="cdr-cell_tower_version"></a>
### `cdr.cell_tower_version`

*Table, 15 rows, 192 kB, 50 columns.*

Cell tower master data, versioned: one row per version of a tower (network generation, MCC/MNC, area code, cell identity, site, latitude/longitude, address, district, validity, verification status). Used to place records on the map.

**When it is stored & where it's read**

- **Stored:** Tower imports (new versions), closing old versions, and verification.
- **Read:** Location analysis (matching a call's cell to a tower), towers in an area, and the tower register.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `tower_version_id` | uuid | no |  | PK, UQ |  |
| 2 | `logical_key` | character varying(96) | no |  | FK → `cdr.cell_tower_version`, UQ |  |
| 3 | `network_generation` | character varying(2) | no |  |  |  |
| 4 | `mcc` | character(3) | no |  |  |  |
| 5 | `mnc` | character varying(3) | no |  |  |  |
| 6 | `operator_code` | character varying(16) | yes |  |  |  |
| 7 | `area_code_type` | character varying(3) | no |  |  |  |
| 8 | `area_code` | integer | yes |  |  |  |
| 9 | `cell_id_kind` | character varying(8) | no |  |  |  |
| 10 | `cell_identity` | bigint | no |  |  |  |
| 11 | `site_id` | bigint | yes |  |  |  |
| 12 | `local_cell_id` | bigint | yes |  |  |  |
| 13 | `raw_identifier` | jsonb | no |  |  |  |
| 14 | `latitude` | numeric(9,6) | yes |  |  |  |
| 15 | `longitude` | numeric(9,6) | yes |  |  |  |
| 16 | `location` | geography(Point,4326) | yes |  |  |  |
| 17 | `coordinates_status` | character varying(16) | no |  |  |  |
| 18 | `address` | text | yes |  |  | yes |
| 19 | `ward` | character varying(64) | yes |  |  |  |
| 20 | `municipality` | character varying(128) | yes |  |  |  |
| 21 | `district` | character varying(64) | yes |  |  |  |
| 22 | `province` | character varying(64) | yes |  |  |  |
| 23 | `area_label` | character varying(128) | yes |  |  |  |
| 24 | `site_name` | character varying(128) | yes |  |  |  |
| 25 | `azimuth_deg` | smallint | yes |  |  |  |
| 26 | `beamwidth_deg` | smallint | yes |  |  |  |
| 27 | `coverage_basis` | character varying(32) | yes |  |  |  |
| 28 | `coverage_radius_m` | integer | yes |  |  |  |
| 29 | `coverage_source_reference` | character varying(255) | yes |  |  |  |
| 30 | `coverage_verified_by` | character varying(64) | yes |  |  |  |
| 31 | `coverage_verified_at` | timestamp with time zone | yes |  |  |  |
| 32 | `source_type` | character varying(24) | no |  |  |  |
| 33 | `source_reference` | character varying(255) | yes |  |  |  |
| 34 | `batch_id` | uuid | yes |  | FK → `cdr.tower_import_batch` |  |
| 35 | `source_row_number` | integer | yes |  |  |  |
| 36 | `source_file_id` | uuid | yes |  | FK → `cdr.d3_file_object` |  |
| 37 | `verification_status` | character varying(16) | no | `'unverified'::character varying` |  |  |
| 38 | `verified_by` | character varying(64) | yes |  |  |  |
| 39 | `verified_at` | timestamp with time zone | yes |  |  |  |
| 40 | `verification_note` | text | yes |  |  |  |
| 41 | `valid_from` | timestamp with time zone | no |  | UQ |  |
| 42 | `valid_to` | timestamp with time zone | yes |  |  |  |
| 43 | `validity` | tstzrange | yes | `generated: tstzrange(valid_from, valid_to, '[)'::text)` |  |  |
| 44 | `change_type` | character varying(16) | no |  |  |  |
| 45 | `supersedes_version_id` | uuid | yes |  | FK → `cdr.cell_tower_version` |  |
| 46 | `created_by` | character varying(64) | no |  |  |  |
| 47 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 48 | `cell_attribution` | character varying(8) | no | `'unknown'::character varying` |  |  |
| 49 | `telecom_circle` | character varying(64) | yes |  |  |  |
| 50 | `pincode` | character(6) | yes |  |  | yes |

Personal or sensitive columns: `address`, `pincode`.

**Rules (constraints)**

- Foreign key `fk_cell_tower_version_batch_id_tower_import_batch`: `FOREIGN KEY (batch_id, source_file_id) REFERENCES cdr.tower_import_batch(batch_id, file_id) MATCH FULL`
- Foreign key `fk_cell_tower_version_source_file_id_d3_file_object`: `FOREIGN KEY (source_file_id) REFERENCES cdr.d3_file_object(file_id)`
- Foreign key `fk_cell_tower_version_supersedes_version_id_cell_tower_version`: `FOREIGN KEY (supersedes_version_id, logical_key) REFERENCES cdr.cell_tower_version(tower_version_id, logical_key)`
- Unique `uq_cell_tower_version_logical_key_valid_from`: `UNIQUE (logical_key, valid_from)`
- Unique `uq_cell_tower_version_tower_version_id_logical_key`: `UNIQUE (tower_version_id, logical_key)`
- Check `ck_cell_tower_version_area_code_matches_generation`: `CHECK (((((network_generation)::text = ANY ((ARRAY['2G', '3G'])::text[])) AND ((area_code_type)::text = 'LAC') AND (area_code IS NOT NULL) AND ((area_code >= 0) AND (area_code <= 65535))) OR (((network_generation)::text = '4G') AND ((area_code_type)::text = 'TAC') AND ((area_code IS NULL) OR ((area_code >= 0) AND (area_code <= 65535)))) OR (((network_generation)::text = '5G') AND ((area_code_type)::text = 'TAC') AND ((area_code IS NULL) OR ((area_code >= 0) AND (area_code <= 16777215))))))`
- Check `ck_cell_tower_version_attribution`: `CHECK (((cell_attribution)::text = ANY ((ARRAY['a_party', 'b_party', 'unknown'])::text[])))`
- Check `ck_cell_tower_version_azimuth_range`: `CHECK (((azimuth_deg IS NULL) OR ((azimuth_deg >= 0) AND (azimuth_deg <= 359))))`
- Check `ck_cell_tower_version_beamwidth_range`: `CHECK (((beamwidth_deg IS NULL) OR ((beamwidth_deg >= 1) AND (beamwidth_deg <= 360))))`
- Check `ck_cell_tower_version_cell_identity_range`: `CHECK (((cell_identity >= 0) AND (cell_identity < CASE cell_id_kind     WHEN 'ci16' THEN (65536)::bigint     WHEN 'cid16' THEN (65536)::bigint     WHEN 'ucid28' THEN (268435456)::bigint     WHEN 'eci28' THEN (268435456)::bigint     ELSE '68719476736'::bigint END)))`
- Check `ck_cell_tower_version_cell_kind_matches_generation`: `CHECK (((((network_generation)::text = '2G') AND ((cell_id_kind)::text = 'ci16')) OR (((network_generation)::text = '3G') AND ((cell_id_kind)::text = ANY ((ARRAY['cid16', 'ucid28'])::text[]))) OR (((network_generation)::text = '4G') AND ((cell_id_kind)::text = 'eci28')) OR (((network_generation)::text = '5G') AND ((cell_id_kind)::text = 'nci36'))))`
- Check `ck_cell_tower_version_change_type_valid`: `CHECK (((change_type)::text = ANY ((ARRAY['initial', 'update', 'retirement'])::text[])))`
- Check `ck_cell_tower_version_coordinates_pair`: `CHECK (((latitude IS NULL) = (longitude IS NULL)))`
- Check `ck_cell_tower_version_coordinates_status_valid`: `CHECK ((((coordinates_status)::text = ANY ((ARRAY['present', 'missing', 'disputed'])::text[])) AND (((coordinates_status)::text <> 'present') OR (latitude IS NOT NULL)) AND (((coordinates_status)::text <> 'missing') OR (latitude IS NULL))))`
- Check `ck_cell_tower_version_coverage_radius_positive`: `CHECK (((coverage_radius_m IS NULL) OR (coverage_radius_m > 0)))`
- Check `ck_cell_tower_version_generation_valid`: `CHECK (((network_generation)::text = ANY ((ARRAY['2G', '3G', '4G', '5G'])::text[])))`
- Check `ck_cell_tower_version_latitude_range`: `CHECK (((latitude IS NULL) OR ((latitude >= ('-90'::integer)::numeric) AND (latitude <= (90)::numeric))))`
- Check `ck_cell_tower_version_location_matches_coordinates`: `CHECK ((((location IS NULL) = (latitude IS NULL)) AND ((location IS NULL) OR ((abs((st_y((location)::geometry) - (latitude)::double precision)) < (0.0000005)::double precision) AND (abs((st_x((location)::geometry) - (longitude)::double precision)) < (0.0000005)::double precision)))))`
- Check `ck_cell_tower_version_logical_key_consistent`: `CHECK (((logical_key)::text = (((((((network_generation)::text \|\| ':') \|\| (mcc)::text) \|\| '-') \|\| (mnc)::text) \|\| ':') \|\| CASE cell_id_kind     WHEN 'ci16' THEN (((('LAC=' \|\| (area_code)::text) \|\| ':') \|\| 'CI=') \|\| (cell_identity)::text)     WHEN 'cid16' THEN (((('LAC=' \|\| (area_code)::text) \|\| ':') \|\| 'CID16=') \|\| (cell_identity)::text)     WHEN 'ucid28' THEN (((('LAC=' \|\| (area_code)::text) \|\| ':') \|\| 'UCID=') \|\| (cell_identity)::text)     WHEN 'eci28' THEN ('ECI=' \|\| (cell_identity)::text)     ELSE ('NCI=' \|\| (cell_identity)::text) END)))`
- Check `ck_cell_tower_version_longitude_range`: `CHECK (((longitude IS NULL) OR ((longitude >= ('-180'::integer)::numeric) AND (longitude <= (180)::numeric))))`
- Check `ck_cell_tower_version_mcc_digits`: `CHECK ((mcc ~ '^[0-9]{3}$'))`
- Check `ck_cell_tower_version_mnc_digits`: `CHECK (((mnc)::text ~ '^[0-9]{2,3}$'))`
- Check `ck_cell_tower_version_pincode`: `CHECK (((pincode IS NULL) OR (pincode ~ '^[1-9][0-9]{5}$')))`
- Check `ck_cell_tower_version_source_row_positive`: `CHECK (((source_row_number IS NULL) OR (source_row_number >= 1)))`
- Check `ck_cell_tower_version_source_type_valid`: `CHECK (((source_type)::text = ANY ((ARRAY['operator_list', 'regulator', 'field_survey', 'manual'])::text[])))`
- Check `ck_cell_tower_version_supersedes_consistent`: `CHECK ((((change_type)::text = 'initial') = (supersedes_version_id IS NULL)))`
- Check `ck_cell_tower_version_valid_to_after_valid_from`: `CHECK (((valid_to IS NULL) OR (valid_to > valid_from)))`
- Check `ck_cell_tower_version_verification_has_actor`: `CHECK ((((verification_status)::text = 'unverified') OR (verified_by IS NOT NULL)))`
- Check `ck_cell_tower_version_verification_status_valid`: `CHECK (((verification_status)::text = ANY ((ARRAY['unverified', 'verified', 'disputed', 'retired'])::text[])))`
- Exclusion `xc_cell_tower_version_no_overlap`: `EXCLUDE USING gist (logical_key WITH =, validity WITH &&)`

**Indexes** (besides the primary key)

- `ix_cell_tower_version_batch_id`: `USING btree (batch_id)`
- `ix_cell_tower_version_district`: `USING btree (district)`
- `ix_cell_tower_version_location`: `USING gist (location)`
- `ix_cell_tower_version_mcc_mnc_network_generation_cell_identity`: `USING btree (mcc, mnc, network_generation, cell_identity)`
- `ix_cell_tower_version_operator_code_site_id`: `USING btree (operator_code, site_id)`
- `ix_cell_tower_version_verification_status`: `USING btree (verification_status)`
- `uq_cell_tower_version_logical_key_valid_from` (unique): `USING btree (logical_key, valid_from)`
- `uq_cell_tower_version_tower_version_id_logical_key` (unique): `USING btree (tower_version_id, logical_key)`
- `xc_cell_tower_version_no_overlap`: `USING gist (logical_key, validity)`

**Triggers**

- `trg_cell_tower_version_guard` (BEFORE DELETE, UPDATE (per row)): Tower versions can't be deleted; only `valid_to`, `validity` and the verification columns may change.
- `trg_cell_tower_version_insert_guard` (BEFORE INSERT (per row)): A new tower version must start unverified; sets `created_at`.
- `trg_cell_tower_version_no_truncate` (BEFORE TRUNCATE (per statement)): Refuses TRUNCATE of the table.
- `trg_cell_tower_version_verification_log` (AFTER UPDATE (per row)): When a tower version's verification status, verifier or note changes, writes the change to `cell_tower_verification_log`.

<a id="cdr-cell_tower_verification_log"></a>
### `cdr.cell_tower_verification_log`

*Table, 1 rows, 48 kB, 7 columns.*

Append-only log of every change of a cell tower version's verification status (old status, new status, note, who).

**When it is stored & where it's read**

- **Stored:** By a database trigger, whenever a tower version's verification status, verifier or note changes.
- **Read:** The tower's verification history.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `log_id` | bigint | no | `identity (always)` | PK |  |
| 2 | `tower_version_id` | uuid | no |  | FK → `cdr.cell_tower_version` |  |
| 3 | `old_status` | character varying(16) | no |  |  |  |
| 4 | `new_status` | character varying(16) | no |  |  |  |
| 5 | `note` | text | yes |  |  |  |
| 6 | `actor` | character varying(64) | no |  |  |  |
| 7 | `recorded_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_cell_tower_verification_log_tower_version_id_cell_tower_vers`: `FOREIGN KEY (tower_version_id) REFERENCES cdr.cell_tower_version(tower_version_id)`
- Check `ck_cell_tower_verification_log_status_valid`: `CHECK ((old_status IN ('unverified', 'verified', 'disputed', 'retired') AND new_status IN ('unverified', 'verified', 'disputed', 'retired')))`

**Indexes** (besides the primary key)

- `ix_cell_tower_verification_log_tower_version_id`: `USING btree (tower_version_id)`

**Triggers**

- `trg_cell_tower_verification_log_guard` (BEFORE DELETE, UPDATE (per row)): Append-only: refuses UPDATE and DELETE.
- `trg_cell_tower_verification_log_no_truncate` (BEFORE TRUNCATE (per statement)): Refuses TRUNCATE of the table.
- `trg_cell_tower_verification_log_recorded_at` (BEFORE INSERT (per row)): Sets `recorded_at` to the database's time on INSERT.

<a id="cdr-tower_import_batch"></a>
### `cdr.tower_import_batch`

*Table, 10 rows, 64 kB, 20 columns.*

One tower master-data import (file, operator, identifier format, effective date, status) with counts of rows accepted, rejected, warned, new versions, closed versions and unchanged.

**When it is stored & where it's read**

- **Stored:** When a tower file is submitted and while it is processed.
- **Read:** Import status and results, duplicate-file checks, and tower source verification.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `batch_id` | uuid | no |  | PK, UQ |  |
| 2 | `file_id` | uuid | no |  | FK → `cdr.d3_file_object`, UQ |  |
| 3 | `source_type` | character varying(24) | no |  |  |  |
| 4 | `source_reference` | character varying(255) | yes |  |  |  |
| 5 | `operator_code` | character varying(16) | yes |  |  |  |
| 6 | `identifier_format` | jsonb | no |  |  |  |
| 7 | `effective_from` | timestamp with time zone | no |  |  |  |
| 8 | `status` | character varying(24) | no | `'awaiting_release'::character varying` |  |  |
| 9 | `duplicate_of_batch_id` | uuid | yes |  | FK → `cdr.tower_import_batch` |  |
| 10 | `count_total` | integer | no | `0` |  |  |
| 11 | `count_accepted` | integer | no | `0` |  |  |
| 12 | `count_rejected` | integer | no | `0` |  |  |
| 13 | `count_warnings` | integer | no | `0` |  |  |
| 14 | `count_new_versions` | integer | no | `0` |  |  |
| 15 | `count_closed_versions` | integer | no | `0` |  |  |
| 16 | `count_unchanged` | integer | no | `0` |  |  |
| 17 | `failure_reason` | character varying(64) | yes |  |  |  |
| 18 | `requested_by` | character varying(64) | no |  |  |  |
| 19 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 20 | `completed_at` | timestamp with time zone | yes |  |  |  |

**Rules (constraints)**

- Foreign key `fk_tower_import_batch_duplicate_of_batch_id_tower_import_batch`: `FOREIGN KEY (duplicate_of_batch_id) REFERENCES cdr.tower_import_batch(batch_id)`
- Foreign key `fk_tower_import_batch_file_id_d3_file_object`: `FOREIGN KEY (file_id) REFERENCES cdr.d3_file_object(file_id)`
- Unique `uq_tower_import_batch_batch_id_file_id`: `UNIQUE (batch_id, file_id)`
- Check `ck_tower_import_batch_completed_when_terminal`: `CHECK ((status IN ('validated_only', 'completed', 'partially_completed', 'failed', 'rejected_duplicate', 'rejected_content') = (completed_at IS NOT NULL)))`
- Check `ck_tower_import_batch_counts_non_negative`: `CHECK (((count_total >= 0) AND (count_accepted >= 0) AND (count_rejected >= 0) AND (count_warnings >= 0) AND (count_new_versions >= 0) AND (count_closed_versions >= 0) AND (count_unchanged >= 0)))`
- Check `ck_tower_import_batch_duplicate_not_self`: `CHECK ((duplicate_of_batch_id IS DISTINCT FROM batch_id))`
- Check `ck_tower_import_batch_duplicate_reference`: `CHECK ((((status)::text <> 'rejected_duplicate') OR (duplicate_of_batch_id IS NOT NULL)))`
- Check `ck_tower_import_batch_identifier_format_object`: `CHECK ((jsonb_typeof(identifier_format) = 'object'))`
- Check `ck_tower_import_batch_source_type_valid`: `CHECK (source_type IN ('operator_list', 'regulator', 'field_survey', 'manual'))`
- Check `ck_tower_import_batch_status_valid`: `CHECK (status IN ('awaiting_release', 'validating', 'processing', 'validated_only', 'completed', 'partially_completed', 'failed', 'rejected_duplicate', 'rejected_content'))`

**Indexes** (besides the primary key)

- `ix_tower_import_batch_file_id`: `USING btree (file_id)`
- `uq_tower_import_batch_batch_id_file_id` (unique): `USING btree (batch_id, file_id)`

**Triggers**

- `trg_tower_import_batch_guard` (BEFORE DELETE, UPDATE (per row)): Tower import batches can't be deleted, and their identifying columns can't change.
- `trg_tower_import_batch_insert_guard` (BEFORE INSERT (per row)): A new tower import batch must start as `awaiting_release` with all counts at zero.
- `trg_tower_import_batch_no_truncate` (BEFORE TRUNCATE (per statement)): Refuses TRUNCATE of the table.

<a id="cdr-tower_import_error"></a>
### `cdr.tower_import_error`

*Table, 0 rows, 24 kB, 9 columns.*

A row-level problem found in a tower import (row number, field, error code, severity, message, raw row).

**When it is stored & where it's read**

- **Stored:** During a tower import, for every row with a problem.
- **Read:** The tower import's error list.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `error_id` | bigint | no | `identity (always)` | PK |  |
| 2 | `batch_id` | uuid | no |  | FK → `cdr.tower_import_batch` |  |
| 3 | `row_number` | integer | no |  |  |  |
| 4 | `field_name` | character varying(64) | no |  |  |  |
| 5 | `error_code` | character varying(48) | no |  |  |  |
| 6 | `severity` | character varying(8) | no |  |  |  |
| 7 | `message` | character varying(500) | no |  |  |  |
| 8 | `raw_row` | jsonb | yes |  |  |  |
| 9 | `recorded_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_tower_import_error_batch_id_tower_import_batch`: `FOREIGN KEY (batch_id) REFERENCES cdr.tower_import_batch(batch_id)`
- Check `ck_tower_import_error_row_number_positive`: `CHECK ((row_number >= 1))`
- Check `ck_tower_import_error_severity_valid`: `CHECK (severity IN ('error', 'warning'))`

**Indexes** (besides the primary key)

- `ix_tower_import_error_batch_id_row_number`: `USING btree (batch_id, row_number)`

**Triggers**

- `trg_tower_import_error_guard` (BEFORE DELETE, UPDATE (per row)): Append-only: refuses UPDATE and DELETE.
- `trg_tower_import_error_no_truncate` (BEFORE TRUNCATE (per statement)): Refuses TRUNCATE of the table.
- `trg_tower_import_error_recorded_at` (BEFORE INSERT (per row)): Sets `recorded_at` to the database's time on INSERT.

<a id="cdr-location_finding"></a>
### `cdr.location_finding`

*Table, 0 rows, 32 kB, 13 columns.*

A saved result of a location analysis (type, parameters, result, rule version) with its review status and reviewer.

**When it is stored & where it's read**

- **Stored:** Not by the current code.
- **Read:** Not by the current code.
- **Note:** The table exists, but no screen or job uses it yet.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `finding_id` | uuid | no |  | PK, UQ |  |
| 2 | `case_id` | character varying(64) | no |  | UQ |  |
| 3 | `analysis_type` | character varying(32) | no |  |  |  |
| 4 | `title` | character varying(200) | no |  |  |  |
| 5 | `parameters` | jsonb | no |  |  |  |
| 6 | `result` | jsonb | no |  |  |  |
| 7 | `rule_version` | character varying(32) | no |  |  |  |
| 8 | `created_by` | character varying(64) | no |  |  |  |
| 9 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 10 | `review_status` | character varying(16) | no | `'pending_review'::character varying` |  |  |
| 11 | `reviewed_by` | character varying(64) | yes |  |  |  |
| 12 | `reviewed_at` | timestamp with time zone | yes |  |  |  |
| 13 | `review_note` | text | yes |  |  |  |

**Rules (constraints)**

- Unique `uq_location_finding_finding_id_case_id`: `UNIQUE (finding_id, case_id)`
- Check `ck_location_finding_analysis_type_valid`: `CHECK (analysis_type IN ('common_towers', 'co_location', 'anomalies'))`
- Check `ck_location_finding_case_id_format`: `CHECK (((case_id)::text ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'))`
- Check `ck_location_finding_json_objects`: `CHECK (((jsonb_typeof(parameters) = 'object') AND (jsonb_typeof(result) = 'object')))`
- Check `ck_location_finding_review_complete`: `CHECK ((((review_status)::text = 'pending_review') = ((reviewed_by IS NULL) AND (reviewed_at IS NULL) AND (review_note IS NULL))))`
- Check `ck_location_finding_review_status_valid`: `CHECK (review_status IN ('pending_review', 'accepted', 'rejected'))`
- Check `ck_location_finding_reviewer_not_creator`: `CHECK (((reviewed_by IS NULL) OR ((reviewed_by)::text <> (created_by)::text)))`

**Indexes** (besides the primary key)

- `ix_location_finding_case_id_created_at`: `USING btree (case_id, created_at)`
- `uq_location_finding_finding_id_case_id` (unique): `USING btree (finding_id, case_id)`

**Triggers**

- `trg_location_finding_guard` (BEFORE DELETE, UPDATE (per row)): Findings can't be deleted; only the review columns may change.
- `trg_location_finding_insert_guard` (BEFORE INSERT (per row)): A new finding must start as `pending_review`; sets `created_at`.
- `trg_location_finding_no_truncate` (BEFORE TRUNCATE (per statement)): Refuses TRUNCATE of the table.

<a id="cdr-summary_final"></a>
### `cdr.summary_final`

*Table, 0 rows, 32 kB, 11 columns.*

A finalised, signed-off summary of a location analysis: parameters, the snapshot, its SHA-256, rule version, who finalised it and when.

**When it is stored & where it's read**

- **Stored:** Not by the current code.
- **Read:** Not by the current code.
- **Note:** The table exists, but no screen or job uses it yet.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `final_id` | uuid | no |  | PK |  |
| 2 | `case_id` | character varying(64) | no |  | UQ |  |
| 3 | `version` | integer | no |  | UQ |  |
| 4 | `period_from` | timestamp with time zone | no |  |  |  |
| 5 | `period_to` | timestamp with time zone | no |  |  |  |
| 6 | `parameters` | jsonb | no |  |  |  |
| 7 | `snapshot` | jsonb | no |  |  |  |
| 8 | `snapshot_sha256` | character(64) | no |  |  |  |
| 9 | `rule_version` | character varying(32) | no |  |  |  |
| 10 | `finalized_by` | character varying(64) | no |  |  |  |
| 11 | `finalized_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Unique `uq_summary_final_case_id_version`: `UNIQUE (case_id, version)`
- Check `ck_summary_final_case_id_format`: `CHECK (((case_id)::text ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$'))`
- Check `ck_summary_final_json_objects`: `CHECK (((jsonb_typeof(parameters) = 'object') AND (jsonb_typeof(snapshot) = 'object')))`
- Check `ck_summary_final_period_order`: `CHECK ((period_from < period_to))`
- Check `ck_summary_final_sha256_hex`: `CHECK ((snapshot_sha256 ~ '^[0-9a-f]{64}$'))`
- Check `ck_summary_final_version_positive`: `CHECK ((version > 0))`

**Indexes** (besides the primary key)

- `ix_summary_final_case_id_finalized_at`: `USING btree (case_id, finalized_at)`
- `uq_summary_final_case_id_version` (unique): `USING btree (case_id, version)`

**Triggers**

- `trg_summary_final_guard` (BEFORE DELETE, UPDATE (per row)): Append-only: refuses UPDATE and DELETE.
- `trg_summary_final_insert_guard` (BEFORE INSERT (per row)): A final summary must be the next version for its case, and an author of the case's notes can't finalise it (four-eyes rule).
- `trg_summary_final_no_truncate` (BEFORE TRUNCATE (per statement)): Refuses TRUNCATE of the table.

<a id="cdr-d3_file_object"></a>
### `cdr.d3_file_object`

*Table, 15 rows, 112 kB, 26 columns.*

Index of the encrypted files of the location module (reports, tower CSVs): purpose, status, case, name, sizes, SHA-256 of content and ciphertext, storage path, key version, scan result. The bytes are in the file store on disk, not in the database.

**When it is stored & where it's read**

- **Stored:** When the location module stores a file (report or tower CSV).
- **Read:** Report lists and downloads, file verification, and "Check a report file" (CDR location reports).

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `file_id` | uuid | no |  | PK |  |
| 2 | `purpose` | character varying(32) | no |  |  |  |
| 3 | `status` | character varying(24) | no | `'staging'::character varying` |  |  |
| 4 | `case_id` | character varying(64) | yes |  |  |  |
| 5 | `original_file_name` | character varying(255) | yes |  |  |  |
| 6 | `declared_media_type` | character varying(100) | yes |  |  |  |
| 7 | `detected_media_type` | character varying(100) | yes |  |  |  |
| 8 | `size_bytes` | bigint | yes |  |  |  |
| 9 | `content_sha256` | character(64) | yes |  |  |  |
| 10 | `ciphertext_sha256` | character(64) | yes |  |  |  |
| 11 | `storage_path` | text | yes |  |  |  |
| 12 | `key_version` | character varying(64) | yes |  |  |  |
| 13 | `encryption_format` | character varying(16) | yes |  |  |  |
| 14 | `scan_status` | character varying(24) | yes |  |  |  |
| 15 | `scan_details` | jsonb | yes |  |  |  |
| 16 | `rejection_reason` | text | yes |  |  |  |
| 17 | `created_by` | character varying(64) | no |  |  |  |
| 18 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 19 | `status_changed_at` | timestamp with time zone | no | `now()` |  |  |
| 20 | `finalized_at` | timestamp with time zone | yes |  |  |  |
| 21 | `quarantine_reason` | character varying(64) | yes |  |  |  |
| 22 | `validation_report` | jsonb | yes |  |  |  |
| 23 | `review_status` | character varying(24) | yes |  |  |  |
| 24 | `reviewed_by` | character varying(64) | yes |  |  |  |
| 25 | `reviewed_at` | timestamp with time zone | yes |  |  |  |
| 26 | `review_note` | text | yes |  |  |  |

**Rules (constraints)**

- Check `ck_d3_file_object_ciphertext_sha256_hex`: `CHECK (((ciphertext_sha256 IS NULL) OR (ciphertext_sha256 ~ '^[0-9a-f]{64}$')))`
- Check `ck_d3_file_object_content_sha256_hex`: `CHECK (((content_sha256 IS NULL) OR (content_sha256 ~ '^[0-9a-f]{64}$')))`
- Check `ck_d3_file_object_final_is_complete`: `CHECK ((((status)::text <> 'final') OR ((content_sha256 IS NOT NULL) AND (ciphertext_sha256 IS NOT NULL) AND (size_bytes IS NOT NULL) AND (storage_path IS NOT NULL) AND (key_version IS NOT NULL) AND (encryption_format IS NOT NULL) AND (finalized_at IS NOT NULL))))`
- Check `ck_d3_file_object_purpose_valid`: `CHECK (purpose IN ('tower_source', 'report'))`
- Check `ck_d3_file_object_review_status_valid`: `CHECK (((review_status IS NULL) OR review_status IN ('pending', 'release_approved', 'released', 'rejected')))`
- Check `ck_d3_file_object_scan_status_valid`: `CHECK (((scan_status IS NULL) OR scan_status IN ('not_required', 'pending', 'clean', 'detected', 'error', 'unavailable', 'timeout', 'inconclusive')))`
- Check `ck_d3_file_object_size_non_negative`: `CHECK (((size_bytes IS NULL) OR (size_bytes >= 0)))`
- Check `ck_d3_file_object_status_valid`: `CHECK (status IN ('staging', 'quarantined', 'final', 'rejected_content', 'rejected_malware', 'failed'))`

**Indexes** (besides the primary key)

- `ix_d3_file_object_content_sha256`: `USING btree (content_sha256)`
- `ix_d3_file_object_purpose_status`: `USING btree (purpose, status)`
- `ix_d3_file_object_status_created_at`: `USING btree (status, created_at)`

**Triggers**

- `trg_d3_file_object_guard` (BEFORE DELETE, UPDATE (per row)): File records can't be deleted; a file in a final status (final, rejected, failed) can't change; its identity and content columns never change.
- `trg_d3_file_object_no_truncate` (BEFORE TRUNCATE (per statement)): Refuses TRUNCATE of the table.

<a id="cdr-d3_event_outbox"></a>
### `cdr.d3_event_outbox`

*Table, 495 rows, 784 kB, 22 columns.*

Outbox of location-module events waiting to be delivered to other systems (payload, hash, delivery status, attempts, lease). Guarantees events are delivered once and in order.

**When it is stored & where it's read**

- **Stored:** When the location module records an event; delivery and reconciliation update its state.
- **Read:** Delivery, reconciliation, evidence history views and outbox metrics.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `outbox_id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `event_id` | uuid | no |  | UQ |  |
| 3 | `event_kind` | character varying(8) | no |  |  |  |
| 4 | `aggregate_key` | character varying(128) | no |  | UQ |  |
| 5 | `sequence_no` | bigint | no |  | UQ |  |
| 6 | `payload` | jsonb | no |  |  |  |
| 7 | `payload_sha256` | character(64) | no |  |  |  |
| 8 | `status` | character varying(16) | no | `'pending'::character varying` |  |  |
| 9 | `attempts` | integer | no | `0` |  |  |
| 10 | `next_attempt_at` | timestamp with time zone | no | `now()` |  |  |
| 11 | `last_error` | text | yes |  |  |  |
| 12 | `receipt_id` | character varying(128) | yes |  |  |  |
| 13 | `occurred_at` | timestamp with time zone | no |  |  |  |
| 14 | `created_at` | timestamp with time zone | no | `now()` |  |  |
| 15 | `delivered_at` | timestamp with time zone | yes |  |  |  |
| 16 | `reconciled_at` | timestamp with time zone | yes |  |  |  |
| 17 | `lease_owner` | character varying(128) | yes |  |  |  |
| 18 | `lease_token` | uuid | yes |  |  |  |
| 19 | `lease_expires_at` | timestamp with time zone | yes |  |  |  |
| 20 | `last_attempt_at` | timestamp with time zone | yes |  |  |  |
| 21 | `last_error_code` | character varying(32) | yes |  |  |  |
| 22 | `attempts_at_replay` | integer | no | `0` |  |  |

**Rules (constraints)**

- Unique `uq_d3_event_outbox_aggregate_key_sequence_no`: `UNIQUE (aggregate_key, sequence_no)`
- Unique `uq_d3_event_outbox_event_id`: `UNIQUE (event_id)`
- Check `ck_d3_event_outbox_attempts_non_negative`: `CHECK ((attempts >= 0))`
- Check `ck_d3_event_outbox_delivered_has_receipt`: `CHECK ((((status)::text <> 'delivered') OR ((delivered_at IS NOT NULL) AND (receipt_id IS NOT NULL))))`
- Check `ck_d3_event_outbox_event_kind_valid`: `CHECK (event_kind IN ('audit', 'custody'))`
- Check `ck_d3_event_outbox_lease_consistent`: `CHECK (((((status)::text = 'processing') AND (lease_owner IS NOT NULL) AND (lease_token IS NOT NULL) AND (lease_expires_at IS NOT NULL)) OR (((status)::text <> 'processing') AND (lease_owner IS NULL) AND (lease_token IS NULL) AND (lease_expires_at IS NULL))))`
- Check `ck_d3_event_outbox_payload_sha256_hex`: `CHECK ((payload_sha256 ~ '^[0-9a-f]{64}$'))`
- Check `ck_d3_event_outbox_reconciled_only_delivered`: `CHECK (((reconciled_at IS NULL) OR ((status)::text = 'delivered')))`
- Check `ck_d3_event_outbox_replay_within_attempts`: `CHECK (((attempts_at_replay >= 0) AND (attempts_at_replay <= attempts)))`
- Check `ck_d3_event_outbox_sequence_positive`: `CHECK ((sequence_no >= 1))`
- Check `ck_d3_event_outbox_status_valid`: `CHECK (status IN ('pending', 'retrying', 'delivered', 'dead_letter', 'processing'))`

**Indexes** (besides the primary key)

- `ix_d3_event_outbox_due`: `USING btree (next_attempt_at) WHERE ((status)::text = ANY (ARRAY[('pending'::character varying)::text, ('retrying'::character varying)::text]))`
- `ix_d3_event_outbox_lease_expires_at`: `USING btree (lease_expires_at) WHERE ((status)::text = 'processing'::text)`
- `ix_d3_event_outbox_order`: `USING btree (aggregate_key, event_kind, sequence_no)`
- `ix_d3_event_outbox_status_created_at`: `USING btree (status, created_at)`
- `uq_d3_event_outbox_aggregate_key_sequence_no` (unique): `USING btree (aggregate_key, sequence_no)`
- `uq_d3_event_outbox_event_id` (unique): `USING btree (event_id)`

**Triggers**

- `trg_d3_event_outbox_guard` (BEFORE DELETE, UPDATE (per row)): Outbox events can't be deleted, and their identity and payload can't change.
- `trg_d3_event_outbox_no_truncate` (BEFORE TRUNCATE (per statement)): Refuses TRUNCATE of the table.

<a id="cdr-d3_outbox_delivery_log"></a>
### `cdr.d3_outbox_delivery_log`

*Table, 0 rows, 24 kB, 12 columns.*

Append-only delivery history (no UPDATE/DELETE/TRUNCATE; trigger + grants)

**When it is stored & where it's read**

- **Stored:** On each delivery attempt.
- **Read:** Reconciliation (delivery receipts).

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `log_id` | bigint | no | `identity (by default)` | PK |  |
| 2 | `outbox_id` | bigint | no |  | FK → `cdr.d3_event_outbox` |  |
| 3 | `event_id` | uuid | no |  |  |  |
| 4 | `action` | character varying(24) | no |  |  |  |
| 5 | `outcome` | character varying(24) | no |  |  |  |
| 6 | `attempt_no` | integer | yes |  |  |  |
| 7 | `error_code` | character varying(32) | yes |  |  |  |
| 8 | `worker_id` | character varying(128) | yes |  |  |  |
| 9 | `actor` | character varying(64) | yes |  |  |  |
| 10 | `note` | character varying(500) | yes |  |  |  |
| 11 | `receipt_id` | character varying(128) | yes |  |  |  |
| 12 | `recorded_at` | timestamp with time zone | no | `now()` |  |  |

**Rules (constraints)**

- Foreign key `fk_d3_outbox_delivery_log_outbox_id_d3_event_outbox`: `FOREIGN KEY (outbox_id) REFERENCES cdr.d3_event_outbox(outbox_id)`
- Check `ck_d3_outbox_delivery_log_action_valid`: `CHECK (action IN ('delivery', 'lease_expired', 'manual_replay', 'reconcile_confirm', 'redelivery', 'integrity_check'))`
- Check `ck_d3_outbox_delivery_log_replay_has_actor_and_note`: `CHECK ((((action)::text <> 'manual_replay') OR ((actor IS NOT NULL) AND (note IS NOT NULL))))`

**Indexes** (besides the primary key)

- `ix_d3_outbox_delivery_log_event_id`: `USING btree (event_id, log_id)`

**Triggers**

- `trg_d3_outbox_delivery_log_guard` (BEFORE DELETE, UPDATE (per row)): Append-only: refuses UPDATE and DELETE.
- `trg_d3_outbox_delivery_log_no_truncate` (BEFORE TRUNCATE (per statement)): Refuses TRUNCATE of the table.

<a id="cdr-alembic_version_import"></a>
### `cdr.alembic_version_import`

*Table, 1 rows, 24 kB, 1 columns.*

Alembic marker: which revision of the CDR import migration chain (`backend/cdr_alembic/import`) is applied.

**When it is stored & where it's read**

- **Stored:** CDR import migrations (`backend/cdr_alembic/import`).
- **Read:** Alembic, to know which migrations are still to run.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `version_num` | character varying(32) | no |  | PK |  |

<a id="cdr-alembic_version_location"></a>
### `cdr.alembic_version_location`

*Table, 1 rows, 24 kB, 1 columns.*

Alembic marker: which revision of the CDR location migration chain (`backend/cdr_alembic/location`) is applied.

**When it is stored & where it's read**

- **Stored:** CDR location migrations (`backend/cdr_alembic/location`).
- **Read:** Alembic, to know which migrations are still to run.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `version_num` | character varying(32) | no |  | PK |  |

## 4. Views

<a id="cdr-cdr_records_v1"></a>
### `cdr.cdr_records_v1`

*View, no stored rows (a view reads other tables), 0 bytes, 35 columns.*

VIEW. The stable, versioned contract view over `cdr_records` that the analysis code reads (UTC and local times, durations, source references).

**When it is stored & where it's read**

- **Stored:** Never: a view holds no rows; it shows `cdr_records` live.
- **Read:** The CDR integration adapter when the "D1 view" option is switched on; off by default, so normally unused.

Reads from: `cdr.cdr_records`.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `schema_version` | text | yes |  |  |  |
| 2 | `record_id` | uuid | yes |  |  |  |
| 3 | `source_record_ref` | text | yes |  |  |  |
| 4 | `case_id` | text | yes |  |  |  |
| 5 | `import_id` | uuid | yes |  |  |  |
| 6 | `source_file_id` | uuid | yes |  |  |  |
| 7 | `source_row_number` | integer | yes |  |  |  |
| 8 | `source_file_name` | text | yes |  |  |  |
| 9 | `record_fingerprint` | text | yes |  |  |  |
| 10 | `ingested_at` | timestamp with time zone | yes |  |  |  |
| 11 | `event_start_utc` | timestamp with time zone | yes |  |  |  |
| 12 | `event_start_local` | timestamp without time zone | yes |  |  |  |
| 13 | `event_start_offset_minutes` | integer | yes |  |  |  |
| 14 | `event_start_tz_source` | text | yes |  |  |  |
| 15 | `event_end_utc` | timestamp with time zone | yes |  |  |  |
| 16 | `duration_seconds` | integer | yes |  |  |  |
| 17 | `call_type_raw` | text | yes |  |  |  |
| 18 | `direction` | text | yes |  |  |  |
| 19 | `service_type` | text | yes |  |  |  |
| 20 | `a_party` | text | yes |  |  | yes |
| 21 | `b_party` | text | yes |  |  | yes |
| 22 | `a_party_raw` | text | yes |  |  | yes |
| 23 | `b_party_raw` | text | yes |  |  | yes |
| 24 | `msisdn_rule_version` | text | yes |  |  | yes |
| 25 | `imei` | text | yes |  |  | yes |
| 26 | `imsi` | text | yes |  |  | yes |
| 27 | `cell_raw` | text | yes |  |  |  |
| 28 | `area_code_raw` | text | yes |  |  |  |
| 29 | `mcc` | text | yes |  |  |  |
| 30 | `mnc` | text | yes |  |  |  |
| 31 | `network_type_raw` | text | yes |  |  |  |
| 32 | `network_generation` | text | yes |  |  |  |
| 33 | `operator_raw` | text | yes |  |  |  |
| 34 | `cell_attribution` | text | yes |  |  |  |
| 35 | `date_range_status` | text | yes |  |  |  |

Personal or sensitive columns: `a_party`, `b_party`, `a_party_raw`, `b_party_raw`, `msisdn_rule_version`, `imei`, `imsi`.

<a id="cdr-custody_events_v1"></a>
### `cdr.custody_events_v1`

*View, no stored rows (a view reads other tables), 0 bytes, 14 columns.*

VIEW. The stable, versioned contract view over `custody_events` (public details only).

**When it is stored & where it's read**

- **Stored:** Never: a view holds no rows; it shows `custody_events` live.
- **Read:** The CDR custody reader when the "D1 view" option is switched on; off by default, so normally unused.

Reads from: `cdr.custody_events`.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `schema_version` | text | yes |  |  |  |
| 2 | `event_id` | uuid | yes |  |  |  |
| 3 | `source_file_id` | uuid | yes |  |  |  |
| 4 | `case_id` | text | yes |  |  |  |
| 5 | `import_id` | uuid | yes |  |  |  |
| 6 | `sequence_number` | integer | yes |  |  |  |
| 7 | `event_type` | text | yes |  |  |  |
| 8 | `occurred_at` | timestamp with time zone | yes |  |  |  |
| 9 | `actor_type` | text | yes |  |  |  |
| 10 | `actor_id` | text | yes |  |  |  |
| 11 | `sha256_observed` | text | yes |  |  |  |
| 12 | `previous_event_hash` | text | yes |  |  |  |
| 13 | `event_hash` | text | yes |  |  |  |
| 14 | `details_public` | jsonb | yes |  |  |  |

<a id="cdr-source_files_v1"></a>
### `cdr.source_files_v1`

*View, no stored rows (a view reads other tables), 0 bytes, 12 columns.*

VIEW. The stable, versioned contract view over `source_files` (evidence id, recorded SHA-256, status).

**When it is stored & where it's read**

- **Stored:** Never: a view holds no rows; it shows `source_files` live.
- **Read:** The CDR custody reader when the "D1 view" option is switched on; off by default, so normally unused.

Reads from: `cdr.source_files`.

| # | Column | Type | Empty allowed | Default | Key | Personal |
|---:|---|---|---|---|---|---|
| 1 | `schema_version` | text | yes |  |  |  |
| 2 | `evidence_id` | uuid | yes |  |  |  |
| 3 | `case_id` | text | yes |  |  |  |
| 4 | `import_id` | uuid | yes |  |  |  |
| 5 | `original_filename` | text | yes |  |  |  |
| 6 | `recorded_sha256` | text | yes |  |  |  |
| 7 | `hash_algorithm` | text | yes |  |  |  |
| 8 | `size_bytes` | bigint | yes |  |  |  |
| 9 | `received_at` | timestamp with time zone | yes |  |  |  |
| 10 | `media_type` | text | yes |  |  |  |
| 11 | `status` | text | yes |  |  |  |
| 12 | `total_rows` | integer | yes |  |  |  |

## 5. Relationships

22 foreign keys link tables of this schema. An arrow goes from the table holding the link to the table it points to.

```mermaid
flowchart LR
  analyst_note -->|finding_id, case_id| location_finding
  case_access -->|case_id| case_registry
  cdr_records -->|source_file_id, import_id, case_id| source_files
  cell_tower_verification_log -->|tower_version_id| cell_tower_version
  cell_tower_version -->|supersedes_version_id, logical_key| cell_tower_version
  cell_tower_version -->|source_file_id| d3_file_object
  cell_tower_version -->|batch_id, source_file_id| tower_import_batch
  custody_events -->|import_id, case_id| import_batches
  custody_events -->|source_file_id, case_id| source_files
  d3_outbox_delivery_log -->|outbox_id| d3_event_outbox
  duplicate_detections -->|cdr_record_id| cdr_records
  duplicate_detections -->|matched_cdr_record_id| cdr_records
  duplicate_detections -->|matched_source_file_id| source_files
  duplicate_detections -->|source_file_id, import_id, case_id| source_files
  record_identities -->|cdr_record_id| cdr_records
  source_files -->|import_id, case_id| import_batches
  source_files -->|duplicate_of_file_id| source_files
  tower_import_batch -->|file_id| d3_file_object
  tower_import_batch -->|duplicate_of_batch_id| tower_import_batch
  tower_import_error -->|batch_id| tower_import_batch
  validation_errors -->|cdr_record_id| cdr_records
  validation_errors -->|source_file_id, import_id, case_id| source_files
```

<details><summary>The same links as a list</summary>

| Table | Column(s) | Points to |
|---|---|---|
| `analyst_note` | `finding_id, case_id` | `location_finding` |
| `case_access` | `case_id` | `case_registry` |
| `cdr_records` | `source_file_id, import_id, case_id` | `source_files` |
| `cell_tower_verification_log` | `tower_version_id` | `cell_tower_version` |
| `cell_tower_version` | `supersedes_version_id, logical_key` | `cell_tower_version` |
| `cell_tower_version` | `source_file_id` | `d3_file_object` |
| `cell_tower_version` | `batch_id, source_file_id` | `tower_import_batch` |
| `custody_events` | `import_id, case_id` | `import_batches` |
| `custody_events` | `source_file_id, case_id` | `source_files` |
| `d3_outbox_delivery_log` | `outbox_id` | `d3_event_outbox` |
| `duplicate_detections` | `cdr_record_id` | `cdr_records` |
| `duplicate_detections` | `matched_cdr_record_id` | `cdr_records` |
| `duplicate_detections` | `matched_source_file_id` | `source_files` |
| `duplicate_detections` | `source_file_id, import_id, case_id` | `source_files` |
| `record_identities` | `cdr_record_id` | `cdr_records` |
| `source_files` | `import_id, case_id` | `import_batches` |
| `source_files` | `duplicate_of_file_id` | `source_files` |
| `tower_import_batch` | `file_id` | `d3_file_object` |
| `tower_import_batch` | `duplicate_of_batch_id` | `tower_import_batch` |
| `tower_import_error` | `batch_id` | `tower_import_batch` |
| `validation_errors` | `cdr_record_id` | `cdr_records` |
| `validation_errors` | `source_file_id, import_id, case_id` | `source_files` |

</details>

**Links to other schemas.** There are no foreign keys across schemas. The schemas are tied together by the case id (`KH-YYYY-NNNN`) held as a value, not by foreign keys.

## 6. Triggers and functions

### Functions

| Function | Returns | Language | What it does | Used by triggers on |
|---|---|---|---|---|
| `analysis_custody_events_reject_change()` | trigger | plpgsql | Append-only: refuses UPDATE and DELETE. | `analysis_custody_events` |
| `analyst_note_insert_guard()` | trigger | plpgsql | Sets `created_at` to the database's time on INSERT. | `analyst_note` |
| `audit_events_reject_change()` | trigger | plpgsql | Append-only: refuses UPDATE and DELETE. | `audit_events` |
| `cell_tower_verification_log_writer()` | trigger | plpgsql | When a tower version's verification status, verifier or note changes, writes the change to `cell_tower_verification_log`. | `cell_tower_version` |
| `cell_tower_version_guard()` | trigger | plpgsql | Tower versions can't be deleted; only `valid_to`, `validity` and the verification columns may change. | `cell_tower_version` |
| `cell_tower_version_insert_guard()` | trigger | plpgsql | A new tower version must start unverified; sets `created_at`. | `cell_tower_version` |
| `custody_events_reject_modification()` | trigger | plpgsql | Append-only: refuses UPDATE, DELETE and TRUNCATE. | `custody_events` |
| `d3_append_only_guard()` | trigger | plpgsql | Append-only: refuses UPDATE and DELETE. | `analyst_note`, `summary_final` |
| `d3_event_outbox_guard()` | trigger | plpgsql | Outbox events can't be deleted, and their identity and payload can't change. | `d3_event_outbox` |
| `d3_file_object_guard()` | trigger | plpgsql | File records can't be deleted; a file in a final status (final, rejected, failed) can't change; its identity and content columns never change. | `d3_file_object` |
| `d3_forbid_truncate()` | trigger | plpgsql | Refuses TRUNCATE of the table. | `analyst_note`, `cell_tower_verification_log`, `cell_tower_version`, `d3_event_outbox`, `d3_file_object`, `d3_outbox_delivery_log`, `location_finding`, `summary_final`, `tower_import_batch`, `tower_import_error` |
| `d3_outbox_delivery_log_guard()` | trigger | plpgsql | Append-only: refuses UPDATE and DELETE. | `d3_outbox_delivery_log` |
| `evidence_blob_reject_change()` | trigger | plpgsql | Evidence copies are append-only: refuses UPDATE and DELETE. | `evidence_blob`, `evidence_blob_chunk` |
| `evidence_withdrawal_reject_change()` | trigger | plpgsql | Withdrawal records are permanent: refuses UPDATE and DELETE. | `evidence_withdrawal` |
| `location_finding_guard()` | trigger | plpgsql | Findings can't be deleted; only the review columns may change. | `location_finding` |
| `location_finding_insert_guard()` | trigger | plpgsql | A new finding must start as `pending_review`; sets `created_at`. | `location_finding` |
| `number_label_events_reject_change()` | trigger | plpgsql | Append-only: refuses UPDATE and DELETE. | `number_label_events` |
| `source_files_protect_evidence()` | trigger | plpgsql | Source files are evidence: no DELETE or TRUNCATE, and their identifying columns (import, case, file name, format, size, hash...) can't change. | `source_files` |
| `summary_final_insert_guard()` | trigger | plpgsql | A final summary must be the next version for its case, and an author of the case's notes can't finalise it (four-eyes rule). | `summary_final` |
| `tower_append_only_guard()` | trigger | plpgsql | Append-only: refuses UPDATE and DELETE. | `cell_tower_verification_log`, `tower_import_error` |
| `tower_import_batch_guard()` | trigger | plpgsql | Tower import batches can't be deleted, and their identifying columns can't change. | `tower_import_batch` |
| `tower_import_batch_insert_guard()` | trigger | plpgsql | A new tower import batch must start as `awaiting_release` with all counts at zero. | `tower_import_batch` |
| `tower_set_recorded_at()` | trigger | plpgsql | Sets `recorded_at` to the database's time on INSERT. | `cell_tower_verification_log`, `tower_import_error` |

### Triggers

| Table | Trigger | Fires | Function | Effect |
|---|---|---|---|---|
| `analysis_custody_events` | `trg_analysis_custody_append_only` | BEFORE DELETE, UPDATE (per row) | `analysis_custody_events_reject_change` | Append-only: refuses UPDATE and DELETE. |
| `analysis_custody_events` | `trg_analysis_custody_no_truncate` | BEFORE TRUNCATE (per statement) | `analysis_custody_events_reject_change` | Append-only: refuses UPDATE and DELETE. |
| `analyst_note` | `trg_analyst_note_guard` | BEFORE DELETE, UPDATE (per row) | `d3_append_only_guard` | Append-only: refuses UPDATE and DELETE. |
| `analyst_note` | `trg_analyst_note_insert_guard` | BEFORE INSERT (per row) | `analyst_note_insert_guard` | Sets `created_at` to the database's time on INSERT. |
| `analyst_note` | `trg_analyst_note_no_truncate` | BEFORE TRUNCATE (per statement) | `d3_forbid_truncate` | Refuses TRUNCATE of the table. |
| `audit_events` | `trg_audit_events_append_only` | BEFORE DELETE, UPDATE (per row) | `audit_events_reject_change` | Append-only: refuses UPDATE and DELETE. |
| `audit_events` | `trg_audit_events_no_truncate` | BEFORE TRUNCATE (per statement) | `audit_events_reject_change` | Append-only: refuses UPDATE and DELETE. |
| `cell_tower_verification_log` | `trg_cell_tower_verification_log_guard` | BEFORE DELETE, UPDATE (per row) | `tower_append_only_guard` | Append-only: refuses UPDATE and DELETE. |
| `cell_tower_verification_log` | `trg_cell_tower_verification_log_no_truncate` | BEFORE TRUNCATE (per statement) | `d3_forbid_truncate` | Refuses TRUNCATE of the table. |
| `cell_tower_verification_log` | `trg_cell_tower_verification_log_recorded_at` | BEFORE INSERT (per row) | `tower_set_recorded_at` | Sets `recorded_at` to the database's time on INSERT. |
| `cell_tower_version` | `trg_cell_tower_version_guard` | BEFORE DELETE, UPDATE (per row) | `cell_tower_version_guard` | Tower versions can't be deleted; only `valid_to`, `validity` and the verification columns may change. |
| `cell_tower_version` | `trg_cell_tower_version_insert_guard` | BEFORE INSERT (per row) | `cell_tower_version_insert_guard` | A new tower version must start unverified; sets `created_at`. |
| `cell_tower_version` | `trg_cell_tower_version_no_truncate` | BEFORE TRUNCATE (per statement) | `d3_forbid_truncate` | Refuses TRUNCATE of the table. |
| `cell_tower_version` | `trg_cell_tower_version_verification_log` | AFTER UPDATE (per row) | `cell_tower_verification_log_writer` | When a tower version's verification status, verifier or note changes, writes the change to `cell_tower_verification_log`. |
| `custody_events` | `trg_custody_events_append_only` | BEFORE DELETE, UPDATE (per row) | `custody_events_reject_modification` | Append-only: refuses UPDATE, DELETE and TRUNCATE. |
| `custody_events` | `trg_custody_events_no_truncate` | BEFORE TRUNCATE (per statement) | `custody_events_reject_modification` | Append-only: refuses UPDATE, DELETE and TRUNCATE. |
| `d3_event_outbox` | `trg_d3_event_outbox_guard` | BEFORE DELETE, UPDATE (per row) | `d3_event_outbox_guard` | Outbox events can't be deleted, and their identity and payload can't change. |
| `d3_event_outbox` | `trg_d3_event_outbox_no_truncate` | BEFORE TRUNCATE (per statement) | `d3_forbid_truncate` | Refuses TRUNCATE of the table. |
| `d3_file_object` | `trg_d3_file_object_guard` | BEFORE DELETE, UPDATE (per row) | `d3_file_object_guard` | File records can't be deleted; a file in a final status (final, rejected, failed) can't change; its identity and content columns never change. |
| `d3_file_object` | `trg_d3_file_object_no_truncate` | BEFORE TRUNCATE (per statement) | `d3_forbid_truncate` | Refuses TRUNCATE of the table. |
| `d3_outbox_delivery_log` | `trg_d3_outbox_delivery_log_guard` | BEFORE DELETE, UPDATE (per row) | `d3_outbox_delivery_log_guard` | Append-only: refuses UPDATE and DELETE. |
| `d3_outbox_delivery_log` | `trg_d3_outbox_delivery_log_no_truncate` | BEFORE TRUNCATE (per statement) | `d3_forbid_truncate` | Refuses TRUNCATE of the table. |
| `evidence_blob` | `trg_evidence_blob_append_only` | BEFORE DELETE, UPDATE (per row) | `evidence_blob_reject_change` | Evidence copies are append-only: refuses UPDATE and DELETE. |
| `evidence_blob_chunk` | `trg_evidence_blob_chunk_append_only` | BEFORE DELETE, UPDATE (per row) | `evidence_blob_reject_change` | Evidence copies are append-only: refuses UPDATE and DELETE. |
| `evidence_withdrawal` | `trg_evidence_withdrawal_permanent` | BEFORE DELETE, UPDATE (per row) | `evidence_withdrawal_reject_change` | Withdrawal records are permanent: refuses UPDATE and DELETE. |
| `location_finding` | `trg_location_finding_guard` | BEFORE DELETE, UPDATE (per row) | `location_finding_guard` | Findings can't be deleted; only the review columns may change. |
| `location_finding` | `trg_location_finding_insert_guard` | BEFORE INSERT (per row) | `location_finding_insert_guard` | A new finding must start as `pending_review`; sets `created_at`. |
| `location_finding` | `trg_location_finding_no_truncate` | BEFORE TRUNCATE (per statement) | `d3_forbid_truncate` | Refuses TRUNCATE of the table. |
| `number_label_events` | `trg_number_label_events_append_only` | BEFORE DELETE, UPDATE (per row) | `number_label_events_reject_change` | Append-only: refuses UPDATE and DELETE. |
| `number_label_events` | `trg_number_label_events_no_truncate` | BEFORE TRUNCATE (per statement) | `number_label_events_reject_change` | Append-only: refuses UPDATE and DELETE. |
| `source_files` | `trg_source_files_no_truncate` | BEFORE TRUNCATE (per statement) | `source_files_protect_evidence` | Source files are evidence: no DELETE or TRUNCATE, and their identifying columns (import, case, file name, format, size, hash...) can't change. |
| `source_files` | `trg_source_files_protect_evidence` | BEFORE DELETE, UPDATE (per row) | `source_files_protect_evidence` | Source files are evidence: no DELETE or TRUNCATE, and their identifying columns (import, case, file name, format, size, hash...) can't change. |
| `summary_final` | `trg_summary_final_guard` | BEFORE DELETE, UPDATE (per row) | `d3_append_only_guard` | Append-only: refuses UPDATE and DELETE. |
| `summary_final` | `trg_summary_final_insert_guard` | BEFORE INSERT (per row) | `summary_final_insert_guard` | A final summary must be the next version for its case, and an author of the case's notes can't finalise it (four-eyes rule). |
| `summary_final` | `trg_summary_final_no_truncate` | BEFORE TRUNCATE (per statement) | `d3_forbid_truncate` | Refuses TRUNCATE of the table. |
| `tower_import_batch` | `trg_tower_import_batch_guard` | BEFORE DELETE, UPDATE (per row) | `tower_import_batch_guard` | Tower import batches can't be deleted, and their identifying columns can't change. |
| `tower_import_batch` | `trg_tower_import_batch_insert_guard` | BEFORE INSERT (per row) | `tower_import_batch_insert_guard` | A new tower import batch must start as `awaiting_release` with all counts at zero. |
| `tower_import_batch` | `trg_tower_import_batch_no_truncate` | BEFORE TRUNCATE (per statement) | `d3_forbid_truncate` | Refuses TRUNCATE of the table. |
| `tower_import_error` | `trg_tower_import_error_guard` | BEFORE DELETE, UPDATE (per row) | `tower_append_only_guard` | Append-only: refuses UPDATE and DELETE. |
| `tower_import_error` | `trg_tower_import_error_no_truncate` | BEFORE TRUNCATE (per statement) | `d3_forbid_truncate` | Refuses TRUNCATE of the table. |
| `tower_import_error` | `trg_tower_import_error_recorded_at` | BEFORE INSERT (per row) | `tower_set_recorded_at` | Sets `recorded_at` to the database's time on INSERT. |

## 7. Sequences

Number generators for id columns.

| Sequence | Type | Feeds |
|---|---|---|
| `analysis_custody_events_custody_id_seq` | bigint | `cdr.analysis_custody_events.custody_id` |
| `audit_events_event_id_seq` | bigint | `cdr.audit_events.event_id` |
| `cell_tower_verification_log_log_id_seq` | bigint | `cdr.cell_tower_verification_log.log_id` |
| `d3_event_outbox_outbox_id_seq` | bigint | `cdr.d3_event_outbox.outbox_id` |
| `d3_outbox_delivery_log_log_id_seq` | bigint | `cdr.d3_outbox_delivery_log.log_id` |
| `number_label_events_label_event_id_seq` | bigint | `cdr.number_label_events.label_event_id` |
| `tower_import_error_error_id_seq` | bigint | `cdr.tower_import_error.error_id` |

## 8. Access (roles and rights)

**Who may use the schema** (U = use its objects, C = create objects in it):

| Role | Rights on the schema |
|---|---|
| `nrbrrngxmy` | UC |
| `cdr_it_migrator` | UC |
| `d3_owner` | UC |
| `cdr_it_reader` | U |
| `cdr_it_d2` | U |
| `cdr_it_audit_w` | U |
| `cdr_it_audit_r` | U |
| `d3_app` | U |
| `cdr_contract_reader` | U |

**Rights on tables and views** (number of tables or views on which the role has each right):

| Role | SELECT | INSERT | UPDATE | DELETE | TRUNCATE | REFERENCES | TRIGGER |
|---|---:|---:|---:|---:|---:|---:|---:|
| `cdr_contract_reader` | 3 |  |  |  |  |  |  |
| `cdr_it_audit_r` | 2 |  |  |  |  |  |  |
| `cdr_it_audit_w` | 3 | 3 |  |  |  |  |  |
| `cdr_it_migrator` | 16 | 16 | 16 | 16 | 16 | 16 | 16 |
| `d3_app` | 11 | 9 |  |  |  |  |  |
| `d3_owner` | 11 | 11 | 11 | 11 | 11 | 11 | 11 |
| `nrbrrngxmy` | 3 | 3 | 3 | 3 | 3 | 3 | 3 |

The application connects with the login set in `.env` (`POSTGRES_USER`). Passwords are never stored in the repository.
