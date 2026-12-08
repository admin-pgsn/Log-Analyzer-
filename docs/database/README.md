# Knight Hawk database: start here

This folder documents the Knight Hawk database: what every table holds, when data is stored in it, where it is read, and how the parts fit together. Start with this page, then open the file for the schema you need.

## What is in the database

One PostgreSQL database, `pramod-test-2` (PostgreSQL 14.24, shared Azure server), used by the local app and the Azure app alike. It is divided into three **schemas**, one per part of the application:

| Schema | Part of Knight Hawk | Tables | Views | What it holds | File |
|---|---|---:|---:|---|---|
| `public` | Main application | 59 (58 app + 1 PostGIS) | 2 (PostGIS) | Accounts and stations, cases and their teams, notes, evidence, reports, audit, governance, integrations, search inside a case, and the library of past judgments for Similar-case search | [public.md](public.md) |
| `cdr` | CDR Analysis | 27 | 3 | Call detail records imported from operators, their chain of custody and audit, phone-number labels, cell towers and location analysis | [cdr.md](cdr.md) |
| `ipdr` | IPDR Analysis | 27 (one split into 16 daily partitions) | 0 | Internet session records, who held which IP address, subscriber data, threat intelligence, GeoIP, anomalies, signed exports and an audit ledger | [ipdr.md](ipdr.md) |
| **Total** | | **113** | **5** | | |

The counts match what pgAdmin shows. Figures in these files are a snapshot taken on **2026-12-07**; the descriptions of when tables are stored and read come from the backend code as of **2026-12-08**.

## How the three schemas connect

The main application (`public`) is the system of record: it owns the cases, the people and who may see what. CDR and IPDR keep their own data in their own schemas, but always for a case of the main application, identified by the **case id** `KH-YYYY-NNNN`.

```mermaid
flowchart LR
  PUB["public<br/>cases, people, access, evidence, reports, audit"]
  CDR["cdr<br/>call records of a case"]
  IPDR["ipdr<br/>internet sessions of a case"]
  PUB -->|"case id KH-YYYY-NNNN, user's case access"| CDR
  PUB -->|"cases copied into ipdr.case_links when IPDR opens"| IPDR
  CDR -.->|"CDR reports found by 'Check a report file'"| PUB
  IPDR -.->|"IPDR export PDFs found by 'Check a report file'"| PUB
```

- **Same case, three places.** The case id is `public.case_families.display_id`, `case_id` in the `cdr` tables, and `ipdr.case_links.case_ref`.
- **Access follows the main application.** Who may open a case in CDR or IPDR is decided by the case team in `public` (`case_members`).
- **One report check for everything.** "Check a report file" looks for a PDF's SHA-256 in `public.report_exports`, `ipdr.exports`, `cdr.audit_events` and `cdr.d3_file_object`, and records the check in `public.report_verifications`.
- **One backend.** CDR and IPDR run inside the same backend process as the main application.

## Where to look

| I want to know... | Go to |
|---|---|
| What a table holds, when it is filled and what uses it | The **Quick reference** at the top of the schema's file |
| The big picture of one schema | Section **1. Overview** of that file, including **How the data flows** |
| The tables of one area (e.g. Evidence) | Section **2. Tables at a glance** |
| Every column, key, rule and index of a table | Section **3. Table details** (click the table name in the quick reference) |
| Which table points to which | Section **Relationships** |
| What happens automatically in the database | Section **Triggers and functions** |
| Who may read or change what | Section **Access (roles and rights)** |
| A word you don't know | The **Glossary** below |

## Glossary

**Investigation terms**

| Term | Meaning |
|---|---|
| Case | One investigation, numbered `KH-YYYY-NNNN` (for example `KH-2026-0007`). Stored in `public.case_families`. |
| Case lead, case team | The officers working a case. The lead manages the team. |
| Clearance | How sensitive a case a user may see. A case above a user's clearance stays hidden unless access is granted. |
| Exhibit (evidence item) | A file kept as evidence in a case, for example a seized document or a phone extract. |
| Chain of custody | The record of who held, handed over, received or opened an exhibit, and when. |
| FIR | First Information Report: the police report that opens a criminal case in India. |
| Legal hold | A block on a case: while it is active, nothing about the case may be archived or disposed of. |
| Retention | How long closed cases are kept, and the decision on what happens to them afterwards. |
| Provenance | Where a piece of data came from (which system, which import, which file). |
| Similar-case search | Finding past Supreme Court judgments that resemble a case or an uploaded document. |
| Provision | A section of a law cited in a judgment (for example "IPC 302"). |

**Telecom terms**

| Term | Meaning |
|---|---|
| CDR | Call Detail Record: an operator's record of one call, SMS or data event (who, whom, when, how long, which tower). |
| IPDR | Internet Protocol Detail Record: an operator's record of one internet session (which IP, which site, when, how much data). |
| Operator | A telecom company supplying the records. |
| MSISDN | A mobile phone number. |
| IMSI | The identity of a SIM card. |
| IMEI | The identity of a handset (the phone itself). |
| Cell, cell tower, cell site | The radio mast that served a phone. Its location places the phone on a map. |
| Azimuth | The direction a cell antenna points. |
| AAA / RADIUS session | The operator's log of which subscriber held which private IP address, and when. |
| NAT / CGNAT | Many subscribers sharing one public IP address. The NAT log tells which subscriber used which public IP and port at a moment. |
| NetFlow, IPFIX, sFlow | Formats in which network equipment reports traffic flows. |
| KYC | Know Your Customer: the subscriber's details held by the operator (name, address, ID). |
| Threat intelligence (TI) | Lists of known bad IP addresses, domains and URLs. A **match** means a session touched one of them. |
| GeoIP | A table of IP ranges and their country, city and network owner (ASN). |
| Anomaly | Unusual activity found automatically, for example far more traffic than normal. **Triage** is an analyst reviewing it. |
| Masking, unmasking | Personal data is shown hidden (masked) by default. An approved **unmask grant** lets a user see it for one case, for a limited time. |

**Database and security terms**

| Term | Meaning |
|---|---|
| Database | The whole store of data: here, `pramod-test-2`. |
| Schema | A named section of a database that groups related tables: `public`, `cdr`, `ipdr`. |
| Table | A list of records of one kind, in rows and columns. |
| Row, column | One record, and one field of every record. |
| View | A saved query that shows data from tables; it holds no rows of its own. |
| Partition | A slice of a big table; `ipdr.ipdr_flow` keeps one slice per day. |
| Primary key (PK) | The column that identifies each row uniquely. |
| Foreign key (FK) | A column that points to a row of another table, for example a case member's `case_family_id`. |
| Index | A lookup structure that makes searches fast. |
| Constraint, rule | A condition the database enforces, for example "status must be one of these values". |
| Trigger | Code the database runs by itself when a row is added or changed. |
| Sequence | A counter that gives each new row its id number. |
| Role | A database login or group with its own rights. |
| Migration | A versioned change to the database structure, applied by the tool Alembic; `alembic_version` tables record which ones ran. |
| Append-only | Rows can be added but never changed or deleted. A correction is a new row. |
| SHA-256, hash | A fingerprint of a file or record. Any change to the content changes the fingerprint. |
| Hash chain | Each row carries the fingerprint of the row before it, so changing or removing a row breaks the chain and is detected. |
| Checkpoint | A signed snapshot of the audit chain at one moment, used to prove later that nothing was changed. |
| Audit log | The record of who did what, and when. |
| Embedding | A list of 384 numbers that captures the meaning of a passage of text; used by meaning-based search. |
| Chunk, passage | A short piece of a document, the unit that search works on. |
| PostGIS | A database extension for maps and coordinates. Its tables (`spatial_ref_sys`) are system data, not Knight Hawk data. |
| Idempotency key | A code sent with a request so that sending it twice does not create two records. |
| Outbox | A queue of events waiting to be delivered to another system, once and in order. |
| Two-step verification (MFA) | Logging in with a password plus a one-time code. |

## Keeping these files up to date

These files describe the database as it was on 2026-12-07 and the code as of 2026-12-08. After a migration or a code change that adds, removes or repurposes a table, the matching file should be refreshed: the structure and counts from the database (read-only queries), and the "when it is stored & where it's read" notes from the code.
