# System Architecture — Quarantine Ward OS

This document explains how **Quarantine Ward OS** works from both a **non-technical product perspective** (how hospital staff interact with the system) and an **engineering perspective** (how Next.js, API routes, clinical rules, and Neon PostgreSQL guarantee accuracy).

---

## 1. Non-Technical Overview: How the Ward Runs Digitally

Think of the system as a **single digital whiteboard shared by the entire 74-room hospital**, where each staff role sees the exact queue they need and cannot accidentally skip a medical safety step.

### Daily Patient Lifecycle

Every occupied room moves through a strict, visible daily state machine:

```mermaid
flowchart LR
    V["Vacant Room"] -->|"Admin Admits Patient (if < 74 occupied)"| NT["Needs Temp (Amber)"]
    NT -->|"Nurse Logs Today's Temp (°F)"| RFD["Ready for Doctor (Blue / Red if Fever)"]
    RFD -->|"Doctor Visits & Updates Notes"| VT["Visited Today (Slate)"]
    RFD -->|"3 Consecutive Days < 99.5°F + Doctor Approves"| RD["Ready for Discharge (Emerald)"]
    VT -->|"3 Consecutive Days < 99.5°F + Doctor Approves"| RD
    VT -->|"Next Day (+1 Day)"| NT
    RD -->|"Admin Completes Discharge"| V
    RFD -->|"Doctor Marks Deceased"| V
    VT -->|"Doctor Marks Deceased"| V
```

### How the 3-Day Fever-Free Rule Works

* **Fever threshold:** `99.5°F` or higher = **Fever** (colored Red). Below `99.5°F` = **Fever-Free / Normal** (colored Emerald).
* **Consecutive streak:** A patient is eligible for discharge **only** when they have **3 consecutive calendar days** with recorded temperatures below `99.5°F`.
* **Resets automatically:**
  * If a patient spikes a fever (`≥99.5°F`), their streak immediately resets to `0/3`.
  * If a day's temperature is missed (no log on Day N before moving to Day N+1), consecutive verification is broken and restarts—making missed nursing rounds immediately visible.

### How the Mortality & Success Benchmark Works

* Only **completed patient outcomes** (`Discharged` + `Deceased`) are counted in the quality rates:
  * **Mortality Rate** = `Deceased ÷ (Discharged + Deceased) × 100`
  * **Success Rate** = `Discharged ÷ (Discharged + Deceased) × 100`
* Whenever **Mortality Rate > 15.0%**, the dashboard automatically triggers a **Red-Line Clinical Alert Banner** visible across every view so the Head Doctor can intervene immediately.

---

## 2. Technical Architecture

```mermaid
flowchart TD
    subgraph Client["Browser Client (React 19 + Next.js App Router)"]
        UI["WardDashboard Shell\n(Role Switcher, KPIs, Day Simulator)"]
        Grid["WardFloorGrid\n(74 Rooms across Wards A, B, C)"]
        Table["WardWorklistTable\n(Role-Sorted Queue + Nurse Fast-Round)"]
        Drawer["PatientDrawer & AdmitModal\n(Native HTML dialog + Temp Sparkline)"]
    end

    subgraph Server["Next.js Server (Vercel Serverless Functions)"]
        API["Validated Route Handlers\n/api/ward, /api/temperatures, /api/visits,\n/api/patients/admit, /api/patients/[id]/discharge,\n/api/simulate/next-day, /api/reset"]
        Rules["Clinical Rules Engine\n(src/lib/clinical.ts)\nStreak Calc · Fever Bounds · Status Derivation"]
        Store["Ward Data Access Layer\n(src/lib/ward-store.ts)\nDrizzle ORM + Auto-Init"]
    end

    subgraph DB["Neon Serverless PostgreSQL"]
        PG[("6 Normalized Tables\nfacility_state · rooms · patients\ntemperature_logs · doctor_visits · audit_logs")]
    end

    UI --> Grid & Table & Drawer
    Grid & Table & Drawer -->|"POST / GET JSON"| API
    API --> Rules
    API --> Store
    Store -->|"HTTPS Serverless SQL"| PG
```

### Why This Stack Was Chosen

| Layer | Choice | Why It Fits This Use Case |
| :--- | :--- | :--- |
| **Framework** | Next.js 15 (App Router) | Single deployable codebase on Vercel containing both SSR React UI and serverless API endpoints. |
| **Database** | Neon Serverless PostgreSQL | Real relational ACID persistence with HTTP-based serverless driver (`@neondatabase/serverless`)—no connection pool exhaustion on Vercel. |
| **ORM** | Drizzle ORM | Zero heavy native binaries (instant serverless cold starts), strict TypeScript types, clean SQL schema. |
| **UI Primitives** | Native `<dialog>` + Tailwind v4 | Accessible top-layer Slide-Over Drawer and Admission Modal with built-in Escape/focus handling and zero heavy UI library bloat. |

---

## 3. Database Schema (Neon PostgreSQL)

All 6 tables are defined in [`src/db/schema.ts`](./src/db/schema.ts):

```mermaid
erDiagram
    FACILITY_STATE {
        int id PK
        int current_sim_day
        timestamp updated_at
    }
    ROOMS {
        int room_number PK "1..74 CHECK constraint"
        varchar wing "Ward A | Ward B | Ward C"
        int current_patient_id FK "nullable"
    }
    PATIENTS {
        int id PK
        varchar mrn UK
        varchar full_name
        int age
        varchar sex
        int room_number
        varchar status "ADMITTED | DISCHARGE_APPROVED | DISCHARGED | DECEASED"
        int admitted_day
        int discharge_approved_day
        int outcome_day
    }
    TEMPERATURE_LOGS {
        int id PK
        int patient_id FK
        int sim_day
        numeric temp_f
        varchar nurse_name
        text notes
        timestamp recorded_at
    }
    DOCTOR_VISITS {
        int id PK
        int patient_id FK
        int sim_day
        varchar doctor_name
        text treatment_notes
        varchar decision
        boolean had_temp_before_visit
        timestamp visited_at
    }
    AUDIT_LOGS {
        int id PK
        int sim_day
        varchar actor_role
        varchar actor_name
        varchar action
        int room_number
        varchar patient_name
        text details
        timestamp created_at
    }

    ROOMS ||--o| PATIENTS : "houses"
    PATIENTS ||--o{ TEMPERATURE_LOGS : "has daily readings"
    PATIENTS ||--o{ DOCTOR_VISITS : "has daily rounds"
```

### Database-Level Integrity Rules

* **Room Capacity Cap:** `rooms.room_number` enforces `CHECK (room_number BETWEEN 1 AND 74)` and is seeded with exactly 74 rows.
* **No Duplicate Daily Temperatures:** `UNIQUE (patient_id, sim_day)` on `temperature_logs` makes double-logging impossible even under concurrent requests.
* **One Physician Round Record per Day:** `UNIQUE (patient_id, sim_day)` on `doctor_visits` ensures clean daily round history (upgrading an existing day's note if the doctor returns to approve discharge).

---

## 4. End-to-End Logical Constraints & Guardrails

Every clinical constraint is enforced in **both** the UI (clear visual feedback) and the API/Database (hard server validation):

| Constraint | UI Behavior | Server / Database Enforcement |
| :--- | :--- | :--- |
| **No duplicate daily temp** | Nurse `Log Temp` button disables and displays `Logged at HH:MM AM` | `409 Conflict` + `UNIQUE(patient_id, sim_day)` index |
| **Valid temperature bounds** | Live inline validation (`93.0°F–108.0°F`); critical alert banner at `≥103.0°F` | `400 Bad Request` via `validateTemperature()` |
| **Nurse-before-Doctor sequence** | Doctor drawer shows amber warning (*"Today's temperature not yet recorded by Nurse"*) and locks routine visit | `400 Bad Request` on `POST /api/visits` if no `temperature_logs` row exists for `currentSimDay` |
| **Strict 3-day no-fever cure rule** | `Approve Discharge` button disabled with `X/3 days` tooltip until streak hits 3 | `400 Bad Request` on `APPROVED_DISCHARGE` if `computeConsecutiveFeverFreeDays() < 3` |
| **Doctor-before-Admin discharge** | Admin `Complete Discharge` button disabled unless patient status is `DISCHARGE_APPROVED` | `400 Bad Request` on `POST /api/patients/[id]/discharge` |
| **Hard 74-room occupancy cap** | Admin `Admit Patient` button disabled with `(74/74 Full)` lock badge | `409 Conflict` on `POST /api/patients/admit` when 0 vacant rooms exist |
| **Mortality red-line monitoring** | Red clinical alert banner automatically renders across dashboard when Mortality > 15% | Real-time calculation from `DISCHARGED` & `DECEASED` records in `assembleDashboardPayload()` |

---

## 5. Project Directory Map

```text
src/
├── app/
│   ├── api/
│   │   ├── ward/route.ts                     # GET full ward state, metrics & logs
│   │   ├── temperatures/route.ts             # POST nurse daily temperature reading
│   │   ├── visits/route.ts                   # POST doctor visit, discharge approval, or deceased
│   │   ├── patients/admit/route.ts           # POST admin patient admission (74-room guard)
│   │   ├── patients/[id]/discharge/route.ts  # POST admin final discharge completion
│   │   ├── simulate/next-day/route.ts        # POST advance facility clock (+1 day)
│   │   └── reset/route.ts                    # POST reset demo dataset to Day 14
│   ├── globals.css                           # Clinical theme + native <dialog> & table rules
│   ├── layout.tsx                            # Root layout + Inter font
│   └── page.tsx                              # Server-rendered initial ward load
├── components/
│   ├── WardDashboard.tsx                     # Main interactive clinical workspace
│   ├── WardFloorGrid.tsx                     # 74-room visual floor map (Wards A, B, C)
│   ├── WardWorklistTable.tsx                 # Dense role-sorted table + Nurse inline quick-log
│   ├── PatientDrawer.tsx                     # Right-side native <dialog> patient chart & actions
│   ├── AdmitPatientModal.tsx                 # Native <dialog> admission form
│   ├── MortalityBanner.tsx                   # 15% Red-Line Alert & 85% Success benchmark bars
│   ├── TempSparkline.tsx                     # Inline SVG temperature trend chart
│   └── AdminInsightsPanel.tsx                # Recent outcomes ledger & real-time audit feed
├── db/
│   ├── schema.ts                             # Drizzle PostgreSQL schema (6 tables)
│   └── index.ts                              # Neon serverless client wrapper
└── lib/
    ├── clinical.ts                           # Pure clinical rules, types & streak calculator
    ├── seed-data.ts                          # Deterministic Day 14 74-room clinical dataset
    ├── ward-store.ts                         # Neon Postgres repository + local sandbox fallback
    └── api-response.ts                       # Consistent HTTP error handler
```
