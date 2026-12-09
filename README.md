# Quarantine Ward OS — Clinical Operations & Fever Tracking Prototype

A full-stack clinical operations web application built for a **74-room virus quarantine and treatment facility**. Designed to replace error-prone paper journals with a real-time daily workflow connecting **Nurses**, **Doctors**, and **Admin / Head Doctor** staff—ensuring every patient has their temperature measured once per day, doctors only round on temp-logged patients, cured patients are discharged immediately after **3 consecutive fever-free days**, and facility outcomes are continuously benchmarked against the **15% mortality ceiling / 85% success target**.

---

## Why This App Exists (Plain-English Summary)

In a busy, understaffed 74-room quarantine center running at full capacity, paper journals cause four costly bottlenecks:

1. **Duplicate or missed temperature checks:** Nobody knows at a glance which rooms have been measured today.
2. **Wasted physician rounds:** Doctors walk into rooms before a nurse has recorded today's temperature and have to measure it themselves or return later.
3. **Avoidable extra days in beds:** Patients who hit 3 consecutive fever-free days stay an extra 1–2 days because doctors don't promptly notify Admin staff.
4. **Blind clinical quality:** The Head Doctor has no live way to see if facility mortality crosses the expected **15% threshold** (or falls below the **85% cure benchmark**).

**Quarantine Ward OS** solves all four with a single scannable 74-room visual ward map, role-tailored worklists, hard clinical guardrails, and live outcome tracking backed by **Neon PostgreSQL**.

---

## 60-Second Evaluator Walkthrough

Start on the **Staff Access Landing Page (`/`)** and sign in using the built-in **Demo Staff Logins** (1-click **"Use Account"** buttons auto-fill Name, Staff ID, Password, and Role):

| Role | Demo Name | Staff ID | Password |
| :--- | :--- | :--- | :--- |
| **Nurse** | Nurse Riya Kapoor | `NRS-101` | `nurse123` |
| **Doctor** | Dr. Arjun Sen | `DOC-201` | `doctor123` |
| **Admin / Head Doctor** | Dr. Meera Nair | `ADM-301` | `admin123` |

1. **Check the 74-Room Floor Map & Full-Capacity Guardrail**
   * Sign in as **Admin / Head Doctor (`ADM-301`)** — the ward initializes on **Dec 9, 2026 (Day 14)** at **74/74 occupancy**, and **`Admit Patient (74/74 Full)`** is locked.
   * Click **Room 01** or **Room 02** (highlighted Emerald as *Ready for Discharge*) and click **`Complete Discharge`**. Occupancy drops to **73/74**, the room turns *Vacant*, and **`Admit Patient (1 Open)`** immediately unlocks.

2. **Experience the End-to-End Nurse → Doctor → Admin Cure Flow**
   * Click **`Sign Out`** and sign in as **Nurse (`NRS-101`)**, then click **Room 07** (currently sitting at **2/3 consecutive fever-free days** across Dec 7 & Dec 8).
   * Click **`98.2° Normal`** → **`Log Temp`**.
   * Watch two things happen immediately:
     1. The button disables and displays **`Logged at <time>`** (preventing duplicate daily entries).
     2. The patient's streak updates to **3/3 Days (Dec 7, Dec 8, Dec 9) — Eligible for Discharge**.
   * Sign out, sign in as **Doctor (`DOC-201`)**, open **Room 07**, and click **`Approve Discharge`**.
   * Sign out, sign in as **Admin / Head Doctor (`ADM-301`)**, open **Room 07**, and click **`Complete Discharge`**.

3. **Verify the Doctor Guardrail (Premature Visit Prevention)**
   * Signed in as **Doctor (`DOC-201`)**, open any **Amber (`Needs Temp`)** room (e.g., Room 12).
   * You will see a clear amber warning: *"Today's temperature not yet recorded by Nurse"*, with routine visit and discharge actions locked until a nurse logs Dec 9's reading.

4. **Test Multi-Day Simulation (`Advance Day +1`)**
   * Click **`Advance Day (+1)`** in the top navigation bar.
   * The facility clock moves from **Dec 9, 2026 → Dec 10, 2026 (Day 15)**, reopening daily nurse temperature rounds while preserving every patient's consecutive fever-free streak.

5. **Trigger the Live 15% Mortality Red-Line Alert**
   * The demo starts with **18 Discharged** and **3 Deceased** (**14.3% mortality / 85.7% success** — safely within benchmark).
   * Signed in as **Doctor (`DOC-201`)**, open a high-fever room (e.g., **Room 29 — 103.2°F**) and select **`Record Mortality Outcome (Mark Deceased)`**.
   * Mortality rises to **18.2%** (>15%), immediately triggering the **Red Clinical Alert Banner** across the top of the dashboard and shifting the Admin benchmark progress bars red.

6. **Reset Anytime**
   * Click **`Reset Demo`** in the top bar to restore the clean **Dec 9, 2026** baseline in PostgreSQL.

---

## Role-Based Capabilities & Guardrails

| Role | Primary Workspace | Allowed Actions | Built-In Guardrails |
| :--- | :--- | :--- | :--- |
| **Nurse** | Floor Map + Fast-Round Worklist (`Needs Temp` sorted first) | Log daily temperature (°F) with optional nursing note (inline or drawer) | • Strictly 1 reading per patient per day (UI disabled with timestamp + DB unique index)<br>• Enforces physiological range (`93.0°F–108.0°F`)<br>• Flags critical fever (`≥103.0°F`)<br>• Cannot approve discharges or admit patients |
| **Doctor** | Floor Map + Physician Queue (`Ready for Doctor`, critical fevers & 3/3 eligible sorted first) | Record daily visit & treatment notes; Approve Discharge; Record Deceased outcome | • Amber warning & lock if Nurse has not logged today's temp<br>• `Approve Discharge` strictly locked until `consecutiveFeverFreeDays ≥ 3` (`<99.5°F`)<br>• Two-step confirmation before marking Deceased |
| **Admin / Head Doctor** | Floor Map + Benchmark Dashboard + Outcomes & Audit Feed | Complete Discharge (Doctor-approved patients only); Admit Patient; Monitor Mortality/Success benchmarks | • `Admit Patient` locked at `74/74` occupancy<br>• `Complete Discharge` locked without Doctor approval<br>• Live Red-Line Alert whenever Mortality > 15% |

---

## Tech Stack

* **Frontend & Full-Stack Framework:** Next.js 15 (App Router, React 19, TypeScript)
* **Database:** Neon Serverless PostgreSQL (`@neondatabase/serverless`)
* **ORM & Schema:** Drizzle ORM (`drizzle-orm`, `drizzle-kit`)
* **Styling & Icons:** Tailwind CSS v4, `Inter` (`tabular-nums`), `lucide-react`
* **Deployment Target:** Vercel + Neon Postgres

---

## Local Setup & Neon Deployment

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Neon PostgreSQL

Copy `.env.example` to `.env.local` and paste your Neon connection string:

```bash
cp .env.example .env.local
```

```env
DATABASE_URL="postgresql://<user>:<password>@<your-neon-host>/neondb?sslmode=require"
```

> **Zero-config startup:** On the very first request with `DATABASE_URL` configured, the app automatically creates the required PostgreSQL tables/constraints and seeds the Day 14 74-room clinical dataset. You can also inspect or sync the schema explicitly with `npm run db:push`.
>
> *(If `DATABASE_URL` is omitted locally, the app automatically falls back to an in-memory sandbox mode so you can still preview the UI immediately.)*

### 3. Run Locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### 4. Deploy Live on Vercel

1. Push this repository to GitHub.
2. Import the repository in **Vercel**.
3. Add the **`DATABASE_URL`** environment variable (your Neon PostgreSQL connection string) under **Project Settings → Environment Variables**.
4. Click **Deploy**. On first load, the live Vercel deployment initializes Neon automatically and is immediately ready for evaluation.

---

## Further Reading

See [ARCHITECTURE.md](./ARCHITECTURE.md) for a non-technical walkthrough of the system design, patient lifecycle diagram, database schema, and complete list of clinical constraints.
