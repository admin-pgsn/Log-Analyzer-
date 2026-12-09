# CDR module test data – 100 fictional records (Hyderabad)

All numbers, devices and SIMs are **fictional**. Tower site names are real Hyderabad localities with approximate locality coordinates; the cell IDs are test values, not real operator towers. Use a separate test case.

## Files

| File | What it is |
|---|---|
| `KH-DEMO-towers-FICTIONAL-v3.csv` | 13 towers (9 × 2G, 4 × 4G), Hyderabad area. Import first. |
| `KH-DEMO-towers-FICTIONAL-v3-update-H07.csv` | Optional update: tower H07 moved (re-surveyed). For the tower version-history test. |
| `KH-DEMO-cdr-100-FICTIONAL.csv` | 100 CDR rows, 15–21 Nov 2026, 4 subject phones. |

## Subjects

| Subject | Number | Rows | Home tower | Work tower (Mon–Fri) |
|---|---|---|---|---|
| P1 | 919900001001 | 34 | H01 Ameerpet | H03 Gachibowli |
| P2 | 919900001002 | 28 | H05 Charminar | H06 Koti |
| P3 | 919900001003 | 21 | H07 Jubilee Hills | H04 Kukatpally |
| P4 | 919900001004 | 17 | H08 LB Nagar | H12 Khairatabad |

## Towers (v3)

| Site | Gen | LAC/TAC | Cell ID | Note |
|---|---|---|---|---|
| H01–H08 | 2G | 81–84 | 9301–9308 | Ameerpet, Tank Bund, Gachibowli, Kukatpally, Charminar, Koti, Jubilee Hills, LB Nagar |
| H09, H10 | 4G | 5101 | 26500011, 26500012 | HITEC City, Madhapur – ~0.6 km apart |
| H11 | 4G | 5102 | 26500021 | RGI Airport – Shamshabad |
| H12 | 4G | 5103 | 26500031 | Khairatabad |
| H13 | 2G | 84 | 9313 | Uppal – **no coordinates** (tests "tower without coordinates") |
| – | 2G | 84 | 9999 | **not in the list** (tests "no tower match"), used once by P4 |

---

## Step 1 – Tower master data

1. As **investigator**: CDR Analysis → **Towers** → *Import a tower list*.
   File `KH-DEMO-towers-FICTIONAL-v3.csv`, **Effective from `01-11-2026 00:00`**, LAC and Cell ID **decimal** → *Upload file*.
2. Expected: batch with **13 rows, no row errors**.
3. Log in as a **different user** (supervisor / admin / super_admin) → open the batch → **Release** with a note.
4. Check: tower list shows 13 towers; H13 shows no coordinates.

**Version history (optional, do it after Step 2 to see the effect):**
import `KH-DEMO-towers-FICTIONAL-v3-update-H07.csv` with **Effective from `18-11-2026 00:00`**, release it with another user.
Expected: H07 has **2 versions** – old position valid until 18 Nov, new position (17.415000, 78.412000) from 18 Nov.
P3's calls at H07 before 18 Nov use the old position and later ones the new position.

## Step 2 – Import & Evidence

Upload `KH-DEMO-cdr-100-FICTIONAL.csv`. The columns map automatically.
Expected: **100 records imported, 0 errors** (date span 15 Nov 07:07 – 21 Nov 23:44 IST; 78 voice, 22 SMS).
Then check **Audit & Custody**: the import and the file hash are recorded.

## Step 3 – Search & Analytics / Call Graph / Contacts

| Check | Expected |
|---|---|
| Search a_party `919900001001` | 34 records |
| Calls between P1 and P2 | 8 records: KH-T-0008, 0021, 0028, 0036, 0050, 0054, 0086, 0088 |
| Calls P3 → P4 | 3 records: KH-T-0013, 0059, 0084 |
| Call graph | P1–P2 strong link; P3–P4 link; all four connected through shared contacts |
| P1 top contact | `919900002002` – 8 records |
| Common contact of all 4 | `919900002001` (deliberate); also 2003, 2005, 2006, 2007, 2008, 2009 |

## Step 4 – Frequency & Behaviour

| Subject | Voice | SMS | Outgoing | Night calls (22:00–06:00) |
|---|---|---|---|---|
| P1 | 24 | 10 | 21 | 7 |
| P2 | 21 | 7 | 16 | 6 |
| P3 | 19 | 2 | 10 | 0 |
| P4 | 14 | 3 | 12 | 0 |

## Step 5 – Devices & SIMs

| Scenario | Expected |
|---|---|
| **P1 changed handset** | 919900001001 → IMEI `356938031000111` (until 17 Nov) and `356938031000228` (from 18 Nov); one IMSI `404490000001001` |
| **P2 changed SIM** | 919900001002 → one IMEI `356938031000335`; IMSI `404490000001002` (until 16 Nov) and `404490000001902` (from 17 Nov) |
| **One handset, two numbers** | IMEI `356938031000442` → used by 919900001003 (15–17 Nov) **and** 919900001004 (19–21 Nov) |
| P3 / P4 other handsets | P3 later uses `356938031000558`; P4 earlier used `356938031000665` |

## Step 6 – Map & Location (Tower map)

Enter one number, click **Show towers**, then **Show events and movement**.

| Subject | Located events | Not placed on the map |
|---|---|---|
| P1 | 34 | 0 |
| P2 | 28 | 0 |
| P3 | 19 | 2 (KH-T-0029, 0062 – tower H13 has no coordinates) |
| P4 | 16 | 1 (KH-T-0073 – cell 84/9999 not in tower list) |

## Step 7 – Movement

| Subject | Stays | Segments |
|---|---|---|
| P1 | 19 | 18 |
| P2 | 17 | 16 |
| P3 | 12 (13 after the H07 update) | 11 (12) |
| P4 | 14 | 13 |

**P1 trip on 20 Nov** (check in the movement table):
H03 Gachibowli (office) (11:06) → H01 Ameerpet (home) (18:00) → H07 Jubilee Hills (19:10, 2 events) → H09 HITEC City (20:05) → H11 RGI Airport (21:40) → H01 Ameerpet (home) (23:36).

## Step 8 – Geographic search

Circle centre **17.4489, 78.3785**, radius **1 km**, period 15–21 Nov.
Expected: sites **H09 and H10** only, **4 events**:

| Record | Who | Site | Time |
|---|---|---|---|
| KH-T-0043 | P2 | H09 | 18 Nov 19:00 |
| KH-T-0045 | P1 | H10 | 18 Nov 20:00 |
| KH-T-0047 | P2 | H10 | 18 Nov 20:10 |
| KH-T-0083 | P1 | H09 | 20 Nov 20:05 |

## Step 9 – Timeline

Pick P1, period 15–21 Nov: 34 events in time order, every day has events, SMS and voice mixed.
20 Nov evening shows the trip sequence from Step 7.

## Step 10 – Common towers

Enter all four numbers, match **site**, period 15–21 Nov. Expected **9 shared sites**:

| Site | Shared by |
|---|---|
| **H06 Koti** | **P1, P2, P3, P4** (all four, on different days – not a meeting) |
| H02, H09, H10, H11 | P1, P2 |
| H03 | P1, P4 |
| H04 | P3, P4 |
| H07 | P1, P3 |
| H12 | P2, P4 |

## Step 11 – Co-location (P1 = 919900001001, P2 = 919900001002, match site)

| Window | Expected occasions |
|---|---|
| 900 s (15 min) | **2**: H02 16 Nov 13:00 / 13:03 (KH-T-0012 / 0014, 180 s); H10 18 Nov 20:00 / 20:10 (KH-T-0045 / 0047, 600 s) |
| 3600 s (1 h) | **3**: the two above + H11 RGI Airport 20 Nov 21:40 / 22:10 (KH-T-0085 / 0087, 1800 s) |

Other pairs (P1–P3, P3–P4, P2–P4) give **0** occasions at 15 min and 1 h – sharing a tower on different days is not co-location.

## Step 12 – Anomalies

Run for P2 and P4. The movement rules need thresholds – enter:
**max speed 120 km/h, min distance 3 km, rapid change window 300 s, concurrent window 60 s**.

| Rule | Expected |
|---|---|
| **DQ-06** – tower has no coordinates | P3: KH-T-0029, 0062 (H13) |
| **DQ-01 / DQ-02** – no tower match | P4: KH-T-0073 (cell 84/9999) |
| **DQ-05** – same time, two sites | P2: KH-T-0053 (H05) and KH-T-0054 (H12), both 19 Nov 09:30 |
| **LA-01** impossible travel | P4: KH-T-0076 H08 15:00 → KH-T-0077 H03 15:04 on 20 Nov – 25.2 km in 4 min ≈ 378 km/h |
| **LA-02** rapid tower change | P4: KH-T-0076 → 0077 (240 s); P2: KH-T-0053 → 0054 (0 s) |
| **LA-03** possible cloning | P2: KH-T-0053 / 0054 – two sites 5.0 km apart at the same moment |

With the app's default limits (900 km/h, 50 km) LA-01/LA-03 report **nothing** – that is correct; the thresholds above are needed.

## Step 13 – Reports

Generate the case report: it should include the import, device/SIM changes, co-location occasions and anomalies above,
each with its source record references.

## If something does not match

| Symptom | Cause |
|---|---|
| Nothing on the map / 0 co-location | Tower batch not released, or Effective from later than 15 Nov 2026 |
| "permission denied" | `d3_app` database grants missing |
| Import errors on numbers/IMEI | CSV was opened and re-saved in Excel (long numbers get changed) – use the original file |
