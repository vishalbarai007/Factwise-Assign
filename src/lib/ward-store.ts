import { eq, desc, asc, and, sql } from "drizzle-orm";
import { getDb, getNeonSql, isDatabaseConfigured } from "@/db";
import {
  facilityState,
  patients,
  rooms,
  temperatureLogs,
  doctorVisits,
  auditLogs,
} from "@/db/schema";
import {
  TOTAL_ROOMS,
  FEVER_FREE_DAYS_REQUIRED,
  MORTALITY_BENCHMARK_PCT,
  computeConsecutiveFeverFreeDays,
  deriveRoomDailyStatus,
  formatClockTime,
  formatSimDate,
  getWingForRoom,
  isFeverTemp,
  validateTemperature,
  type AuditLogDTO,
  type DoctorDecision,
  type DoctorVisitDTO,
  type PatientStatus,
  type PatientViewDTO,
  type RoomViewDTO,
  type TemperatureLogDTO,
  type WardDashboardPayload,
  type WardMetricsDTO,
} from "./clinical";
import { buildSeedDataset } from "./seed-data";

export class WardActionError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "WardActionError";
    this.statusCode = statusCode;
  }
}

/* -------------------------------------------------------------------------- */
/*  Shared dashboard assembler (used by both Neon Postgres & Sandbox store)   */
/* -------------------------------------------------------------------------- */

interface RawPatientRow {
  id: number;
  mrn: string;
  fullName: string;
  age: number;
  sex: string;
  roomNumber: number | null;
  status: string;
  admittedDay: number;
  dischargeApprovedDay: number | null;
  outcomeDay: number | null;
}

interface RawRoomRow {
  roomNumber: number;
  wing: string;
  currentPatientId: number | null;
}

function assembleDashboardPayload(params: {
  storageMode: "neon-postgres" | "sandbox-memory";
  currentSimDay: number;
  rawRooms: RawRoomRow[];
  rawPatients: RawPatientRow[];
  rawTemps: TemperatureLogDTO[];
  rawVisits: DoctorVisitDTO[];
  rawAudits: AuditLogDTO[];
}): WardDashboardPayload {
  const {
    storageMode,
    currentSimDay,
    rawRooms,
    rawPatients,
    rawTemps,
    rawVisits,
    rawAudits,
  } = params;

  const tempsByPatient = new Map<number, TemperatureLogDTO[]>();
  for (const t of rawTemps) {
    const list = tempsByPatient.get(t.patientId) ?? [];
    list.push(t);
    tempsByPatient.set(t.patientId, list);
  }
  for (const list of tempsByPatient.values()) {
    list.sort((a, b) => a.simDay - b.simDay);
  }

  const visitsByPatient = new Map<number, DoctorVisitDTO[]>();
  for (const v of rawVisits) {
    const list = visitsByPatient.get(v.patientId) ?? [];
    list.push(v);
    visitsByPatient.set(v.patientId, list);
  }
  for (const list of visitsByPatient.values()) {
    list.sort((a, b) => b.simDay - a.simDay);
  }

  const patientMap = new Map<number, PatientViewDTO>();
  let dischargedTotal = 0;
  let deceasedTotal = 0;
  const recentOutcomes: WardDashboardPayload["recentOutcomes"] = [];

  for (const p of rawPatients) {
    const status = p.status as PatientStatus;
    if (status === "DISCHARGED") {
      dischargedTotal += 1;
      const outDay = p.outcomeDay ?? currentSimDay;
      recentOutcomes.push({
        id: p.id,
        mrn: p.mrn,
        fullName: p.fullName,
        age: p.age,
        sex: p.sex,
        status: "DISCHARGED",
        admittedDay: p.admittedDay,
        outcomeDay: outDay,
        lengthOfStay: Math.max(1, outDay - p.admittedDay + 1),
      });
      continue;
    }
    if (status === "DECEASED") {
      deceasedTotal += 1;
      const outDay = p.outcomeDay ?? currentSimDay;
      recentOutcomes.push({
        id: p.id,
        mrn: p.mrn,
        fullName: p.fullName,
        age: p.age,
        sex: p.sex,
        status: "DECEASED",
        admittedDay: p.admittedDay,
        outcomeDay: outDay,
        lengthOfStay: Math.max(1, outDay - p.admittedDay + 1),
      });
      continue;
    }

    const pTemps = tempsByPatient.get(p.id) ?? [];
    const pVisits = visitsByPatient.get(p.id) ?? [];
    const todayTemp = pTemps.find((t) => t.simDay === currentSimDay) ?? null;
    const todayVisit = pVisits.find((v) => v.simDay === currentSimDay) ?? null;
    const latestTemp = pTemps.length > 0 ? pTemps[pTemps.length - 1] : null;
    const consecutiveFeverFreeDays = computeConsecutiveFeverFreeDays(
      pTemps,
      currentSimDay
    );
    const eligibleForDischarge =
      consecutiveFeverFreeDays >= FEVER_FREE_DAYS_REQUIRED;
    const hasFeverToday = todayTemp ? isFeverTemp(todayTemp.tempF) : false;

    patientMap.set(p.id, {
      id: p.id,
      mrn: p.mrn,
      fullName: p.fullName,
      age: p.age,
      sex: p.sex,
      roomNumber: p.roomNumber,
      status,
      admittedDay: p.admittedDay,
      dischargeApprovedDay: p.dischargeApprovedDay,
      outcomeDay: p.outcomeDay,
      daysInFacility: Math.max(1, currentSimDay - p.admittedDay + 1),
      todayTemp,
      todayVisit,
      latestTemp,
      consecutiveFeverFreeDays,
      eligibleForDischarge,
      hasFeverToday,
      temperatureHistory: pTemps,
      visitHistory: pVisits,
    });
  }

  recentOutcomes.sort((a, b) => b.outcomeDay - a.outcomeDay || b.id - a.id);

  const sortedRooms = [...rawRooms].sort((a, b) => a.roomNumber - b.roomNumber);
  const roomViews: RoomViewDTO[] = sortedRooms.map((r) => {
    const patient = r.currentPatientId
      ? patientMap.get(r.currentPatientId) ?? null
      : null;
    return {
      roomNumber: r.roomNumber,
      wing: getWingForRoom(r.roomNumber),
      dailyStatus: deriveRoomDailyStatus(patient),
      patient,
    };
  });

  let occupiedRooms = 0;
  let needsTempCount = 0;
  let tempsLoggedTodayCount = 0;
  let readyForDoctorCount = 0;
  let visitedTodayCount = 0;
  let eligibleAwaitingDoctorCount = 0;
  let pendingAdminDischargeCount = 0;
  let activeFeverCount = 0;

  for (const rv of roomViews) {
    if (!rv.patient) continue;
    occupiedRooms += 1;
    if (rv.patient.todayTemp) tempsLoggedTodayCount += 1;
    if (rv.patient.hasFeverToday) activeFeverCount += 1;

    switch (rv.dailyStatus) {
      case "NEEDS_TEMP":
        needsTempCount += 1;
        break;
      case "READY_FOR_DOCTOR":
        readyForDoctorCount += 1;
        if (rv.patient.eligibleForDischarge) eligibleAwaitingDoctorCount += 1;
        break;
      case "VISITED_TODAY":
        visitedTodayCount += 1;
        if (rv.patient.eligibleForDischarge) eligibleAwaitingDoctorCount += 1;
        break;
      case "READY_FOR_DISCHARGE":
        pendingAdminDischargeCount += 1;
        break;
    }
  }

  const vacantRooms = TOTAL_ROOMS - occupiedRooms;
  const completedOutcomes = dischargedTotal + deceasedTotal;
  const mortalityRatePct =
    completedOutcomes > 0
      ? Math.round((deceasedTotal / completedOutcomes) * 1000) / 10
      : 0;
  const successRatePct =
    completedOutcomes > 0
      ? Math.round((dischargedTotal / completedOutcomes) * 1000) / 10
      : 100;

  const metrics: WardMetricsDTO = {
    totalRooms: TOTAL_ROOMS,
    occupiedRooms,
    vacantRooms,
    occupancyPct: Math.round((occupiedRooms / TOTAL_ROOMS) * 1000) / 10,
    needsTempCount,
    tempsLoggedTodayCount,
    readyForDoctorCount,
    visitedTodayCount,
    eligibleAwaitingDoctorCount,
    pendingAdminDischargeCount,
    activeFeverCount,
    dischargedTotal,
    deceasedTotal,
    completedOutcomes,
    mortalityRatePct,
    successRatePct,
    isMortalityAboveBenchmark: mortalityRatePct > MORTALITY_BENCHMARK_PCT,
  };

  return {
    storageMode,
    currentSimDay,
    simDateLabel: formatSimDate(currentSimDay),
    rooms: roomViews,
    recentOutcomes: recentOutcomes.slice(0, 25),
    auditLogs: rawAudits.slice(0, 40),
    metrics,
  };
}

/* -------------------------------------------------------------------------- */
/*  Neon PostgreSQL Implementation                                            */
/* -------------------------------------------------------------------------- */

let pgReady = false;
let pgInitPromise: Promise<void> | null = null;

async function createPgTables(): Promise<void> {
  const sqlClient = getNeonSql();

  await sqlClient`
    CREATE TABLE IF NOT EXISTS facility_state (
      id INTEGER PRIMARY KEY,
      current_sim_day INTEGER NOT NULL DEFAULT 14,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `;
  await sqlClient`
    CREATE TABLE IF NOT EXISTS patients (
      id SERIAL PRIMARY KEY,
      mrn VARCHAR(24) NOT NULL UNIQUE,
      full_name VARCHAR(120) NOT NULL,
      age INTEGER NOT NULL,
      sex VARCHAR(10) NOT NULL,
      room_number INTEGER,
      status VARCHAR(32) NOT NULL DEFAULT 'ADMITTED',
      admitted_day INTEGER NOT NULL,
      discharge_approved_day INTEGER,
      outcome_day INTEGER,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `;
  await sqlClient`
    CREATE TABLE IF NOT EXISTS rooms (
      room_number INTEGER PRIMARY KEY CHECK (room_number BETWEEN 1 AND 74),
      wing VARCHAR(16) NOT NULL,
      current_patient_id INTEGER REFERENCES patients(id) ON DELETE SET NULL
    )
  `;
  await sqlClient`
    CREATE TABLE IF NOT EXISTS temperature_logs (
      id SERIAL PRIMARY KEY,
      patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      sim_day INTEGER NOT NULL,
      temp_f NUMERIC(4, 1) NOT NULL,
      nurse_name VARCHAR(80) NOT NULL,
      notes TEXT,
      recorded_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `;
  await sqlClient`
    CREATE UNIQUE INDEX IF NOT EXISTS temp_logs_patient_day_idx
    ON temperature_logs (patient_id, sim_day)
  `;
  await sqlClient`
    CREATE TABLE IF NOT EXISTS doctor_visits (
      id SERIAL PRIMARY KEY,
      patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      sim_day INTEGER NOT NULL,
      doctor_name VARCHAR(80) NOT NULL,
      treatment_notes TEXT NOT NULL,
      decision VARCHAR(32) NOT NULL,
      had_temp_before_visit BOOLEAN NOT NULL DEFAULT TRUE,
      visited_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `;
  await sqlClient`
    CREATE UNIQUE INDEX IF NOT EXISTS doctor_visits_patient_day_idx
    ON doctor_visits (patient_id, sim_day)
  `;
  await sqlClient`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id SERIAL PRIMARY KEY,
      sim_day INTEGER NOT NULL,
      actor_role VARCHAR(24) NOT NULL,
      actor_name VARCHAR(80) NOT NULL,
      action VARCHAR(64) NOT NULL,
      room_number INTEGER,
      patient_name VARCHAR(120),
      details TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `;
}

async function seedPgDatabase(): Promise<void> {
  const sqlClient = getNeonSql();
  const db = getDb();
  const seed = buildSeedDataset();

  await sqlClient`TRUNCATE TABLE audit_logs, doctor_visits, temperature_logs, rooms, patients, facility_state RESTART IDENTITY CASCADE`;

  const [, insertedPatients] = await Promise.all([
    db.insert(facilityState).values({
      id: 1,
      currentSimDay: seed.simDay,
    }),
    db
      .insert(patients)
      .values(
        seed.patients.map((p) => ({
          mrn: p.mrn,
          fullName: p.fullName,
          age: p.age,
          sex: p.sex,
          roomNumber: p.roomNumber,
          status: p.status,
          admittedDay: p.admittedDay,
          dischargeApprovedDay: p.dischargeApprovedDay,
          outcomeDay: p.outcomeDay,
        }))
      )
      .returning({
        id: patients.id,
        mrn: patients.mrn,
        roomNumber: patients.roomNumber,
      }),
  ]);

  const idByMrn = new Map<string, number>();
  const patientIdByRoom = new Map<number, number>();
  for (const row of insertedPatients) {
    idByMrn.set(row.mrn, row.id);
    if (row.roomNumber !== null) {
      patientIdByRoom.set(row.roomNumber, row.id);
    }
  }

  const nowBase = new Date();
  nowBase.setHours(7, 30, 0, 0);

  const allTemps: Array<typeof temperatureLogs.$inferInsert> = [];
  const allVisits: Array<typeof doctorVisits.$inferInsert> = [];

  for (const p of seed.patients) {
    const pid = idByMrn.get(p.mrn);
    if (!pid) continue;
    for (const t of p.temps) {
      const ts = new Date(nowBase.getTime() + t.minutesOffset * 60_000);
      allTemps.push({
        patientId: pid,
        simDay: t.simDay,
        tempF: t.tempF.toFixed(1),
        nurseName: t.nurseName,
        notes: t.notes ?? null,
        recordedAt: ts,
      });
    }
    for (const v of p.visits) {
      const ts = new Date(nowBase.getTime() + v.minutesOffset * 60_000);
      allVisits.push({
        patientId: pid,
        simDay: v.simDay,
        doctorName: v.doctorName,
        treatmentNotes: v.treatmentNotes,
        decision: v.decision,
        hadTempBeforeVisit: v.hadTempBeforeVisit,
        visitedAt: ts,
      });
    }
  }

  await Promise.all([
    db.insert(rooms).values(
      seed.rooms.map((r) => ({
        roomNumber: r.roomNumber,
        wing: r.wing,
        currentPatientId: patientIdByRoom.get(r.roomNumber) ?? null,
      }))
    ),
    allTemps.length > 0 ? db.insert(temperatureLogs).values(allTemps) : Promise.resolve(),
    allVisits.length > 0 ? db.insert(doctorVisits).values(allVisits) : Promise.resolve(),
    db.insert(auditLogs).values([
      {
        simDay: seed.simDay,
        actorRole: "DOCTOR",
        actorName: "Dr. A. Sen (Attending)",
        action: "APPROVED_DISCHARGE",
        roomNumber: 2,
        patientName:
          seed.patients.find((p) => p.roomNumber === 2)?.fullName ?? "Patient",
        details:
          "3 consecutive fever-free days verified. Queued for Admin discharge.",
      },
      {
        simDay: seed.simDay,
        actorRole: "DOCTOR",
        actorName: "Dr. P. Narayanan",
        action: "APPROVED_DISCHARGE",
        roomNumber: 1,
        patientName:
          seed.patients.find((p) => p.roomNumber === 1)?.fullName ?? "Patient",
        details:
          "3 consecutive fever-free days verified. Queued for Admin discharge.",
      },
      {
        simDay: seed.simDay,
        actorRole: "NURSE",
        actorName: "Nurse R. Kapoor",
        action: "LOGGED_TEMP",
        roomNumber: 29,
        patientName:
          seed.patients.find((p) => p.roomNumber === 29)?.fullName ?? "Patient",
        details:
          "Recorded 103.2°F (Critical Fever). Flagged for urgent doctor visit.",
      },
      {
        simDay: seed.simDay,
        actorRole: "SYSTEM",
        actorName: "Ward Operations",
        action: "SHIFT_INITIALIZED",
        roomNumber: null,
        patientName: null,
        details: "Dec 9, 2026 (Day 14) morning roster active — 74/74 rooms occupied.",
      },
    ]),
  ]);

  pgReady = true;
}

async function ensurePgSeeded(): Promise<void> {
  if (pgReady) return;
  if (!pgInitPromise) {
    pgInitPromise = (async () => {
      const db = getDb();
      try {
        const stateRows = await db.select().from(facilityState).limit(1);
        if (stateRows.length > 0) {
          pgReady = true;
          return;
        }
      } catch {
        // Tables likely do not exist yet — create them below
        await createPgTables();
      }
      await seedPgDatabase();
    })().finally(() => {
      pgInitPromise = null;
    });
  }
  await pgInitPromise;
}

async function getPgDashboard(): Promise<WardDashboardPayload> {
  await ensurePgSeeded();
  const db = getDb();

  const [stateRows, rawRooms, rawPatients, rawTempRows, rawVisitRows, rawAuditRows] =
    await Promise.all([
      db.select().from(facilityState).limit(1),
      db.select().from(rooms).orderBy(asc(rooms.roomNumber)),
      db.select().from(patients),
      db.select().from(temperatureLogs),
      db.select().from(doctorVisits),
      db.select().from(auditLogs).orderBy(desc(auditLogs.id)).limit(40),
    ]);

  const currentSimDay = stateRows[0]?.currentSimDay ?? 14;

  const rawTemps: TemperatureLogDTO[] = rawTempRows.map((t) => ({
    id: t.id,
    patientId: t.patientId,
    simDay: t.simDay,
    tempF: Number(t.tempF),
    nurseName: t.nurseName,
    notes: t.notes,
    recordedAt: t.recordedAt.toISOString(),
  }));

  const rawVisits: DoctorVisitDTO[] = rawVisitRows.map((v) => ({
    id: v.id,
    patientId: v.patientId,
    simDay: v.simDay,
    doctorName: v.doctorName,
    treatmentNotes: v.treatmentNotes,
    decision: v.decision as DoctorDecision,
    hadTempBeforeVisit: v.hadTempBeforeVisit,
    visitedAt: v.visitedAt.toISOString(),
  }));

  const rawAudits: AuditLogDTO[] = rawAuditRows.map((a) => ({
    id: a.id,
    simDay: a.simDay,
    actorRole: a.actorRole,
    actorName: a.actorName,
    action: a.action,
    roomNumber: a.roomNumber,
    patientName: a.patientName,
    details: a.details,
    createdAt: a.createdAt.toISOString(),
  }));

  return assembleDashboardPayload({
    storageMode: "neon-postgres",
    currentSimDay,
    rawRooms,
    rawPatients,
    rawTemps,
    rawVisits,
    rawAudits,
  });
}

/* -------------------------------------------------------------------------- */
/*  Sandbox In-Memory Fallback (when DATABASE_URL is not configured yet)      */
/* -------------------------------------------------------------------------- */

interface SandboxState {
  currentSimDay: number;
  nextPatientId: number;
  nextTempId: number;
  nextVisitId: number;
  nextAuditId: number;
  nextMrnNum: number;
  rooms: RawRoomRow[];
  patients: RawPatientRow[];
  temps: TemperatureLogDTO[];
  visits: DoctorVisitDTO[];
  audits: AuditLogDTO[];
}

declare global {
  var __WARD_SANDBOX_STATE__: SandboxState | undefined;
}

function createSandboxSeed(): SandboxState {
  const seed = buildSeedDataset();
  const state: SandboxState = {
    currentSimDay: seed.simDay,
    nextPatientId: 1,
    nextTempId: 1,
    nextVisitId: 1,
    nextAuditId: 1,
    nextMrnNum: 1001 + seed.patients.length + 1,
    rooms: seed.rooms.map((r) => ({
      roomNumber: r.roomNumber,
      wing: r.wing,
      currentPatientId: null,
    })),
    patients: [],
    temps: [],
    visits: [],
    audits: [],
  };

  const nowBase = new Date();
  nowBase.setHours(7, 30, 0, 0);

  for (const sp of seed.patients) {
    const pid = state.nextPatientId++;
    state.patients.push({
      id: pid,
      mrn: sp.mrn,
      fullName: sp.fullName,
      age: sp.age,
      sex: sp.sex,
      roomNumber: sp.roomNumber,
      status: sp.status,
      admittedDay: sp.admittedDay,
      dischargeApprovedDay: sp.dischargeApprovedDay,
      outcomeDay: sp.outcomeDay,
    });
    if (sp.roomNumber !== null) {
      const room = state.rooms.find((r) => r.roomNumber === sp.roomNumber);
      if (room) room.currentPatientId = pid;
    }
    for (const t of sp.temps) {
      state.temps.push({
        id: state.nextTempId++,
        patientId: pid,
        simDay: t.simDay,
        tempF: t.tempF,
        nurseName: t.nurseName,
        notes: t.notes ?? null,
        recordedAt: new Date(nowBase.getTime() + t.minutesOffset * 60_000).toISOString(),
      });
    }
    for (const v of sp.visits) {
      state.visits.push({
        id: state.nextVisitId++,
        patientId: pid,
        simDay: v.simDay,
        doctorName: v.doctorName,
        treatmentNotes: v.treatmentNotes,
        decision: v.decision,
        hadTempBeforeVisit: v.hadTempBeforeVisit,
        visitedAt: new Date(nowBase.getTime() + v.minutesOffset * 60_000).toISOString(),
      });
    }
  }

  const room1Name = state.patients.find((p) => p.roomNumber === 1)?.fullName ?? "Patient";
  const room2Name = state.patients.find((p) => p.roomNumber === 2)?.fullName ?? "Patient";
  const room29Name = state.patients.find((p) => p.roomNumber === 29)?.fullName ?? "Patient";

  state.audits = [
    {
      id: state.nextAuditId++,
      simDay: seed.simDay,
      actorRole: "DOCTOR",
      actorName: "Dr. A. Sen (Attending)",
      action: "APPROVED_DISCHARGE",
      roomNumber: 2,
      patientName: room2Name,
      details: "3 consecutive fever-free days verified. Queued for Admin discharge.",
      createdAt: new Date(nowBase.getTime() + 160 * 60_000).toISOString(),
    },
    {
      id: state.nextAuditId++,
      simDay: seed.simDay,
      actorRole: "DOCTOR",
      actorName: "Dr. P. Narayanan",
      action: "APPROVED_DISCHARGE",
      roomNumber: 1,
      patientName: room1Name,
      details: "3 consecutive fever-free days verified. Queued for Admin discharge.",
      createdAt: new Date(nowBase.getTime() + 150 * 60_000).toISOString(),
    },
    {
      id: state.nextAuditId++,
      simDay: seed.simDay,
      actorRole: "NURSE",
      actorName: "Nurse R. Kapoor",
      action: "LOGGED_TEMP",
      roomNumber: 29,
      patientName: room29Name,
      details: "Recorded 103.2°F (Critical Fever). Flagged for urgent doctor visit.",
      createdAt: new Date(nowBase.getTime() + 85 * 60_000).toISOString(),
    },
    {
      id: state.nextAuditId++,
      simDay: seed.simDay,
      actorRole: "SYSTEM",
      actorName: "Ward Operations",
      action: "SHIFT_INITIALIZED",
      roomNumber: null,
      patientName: null,
      details: "Day 14 morning roster active — 74/74 rooms occupied.",
      createdAt: new Date(nowBase.getTime()).toISOString(),
    },
  ];

  return state;
}

function getSandbox(): SandboxState {
  if (!globalThis.__WARD_SANDBOX_STATE__) {
    globalThis.__WARD_SANDBOX_STATE__ = createSandboxSeed();
  }
  return globalThis.__WARD_SANDBOX_STATE__;
}

function getSandboxDashboard(): WardDashboardPayload {
  const s = getSandbox();
  return assembleDashboardPayload({
    storageMode: "sandbox-memory",
    currentSimDay: s.currentSimDay,
    rawRooms: s.rooms,
    rawPatients: s.patients,
    rawTemps: s.temps,
    rawVisits: s.visits,
    rawAudits: [...s.audits].sort((a, b) => b.id - a.id),
  });
}

/* -------------------------------------------------------------------------- */
/*  Public Operations                                                         */
/* -------------------------------------------------------------------------- */

export async function getWardDashboard(): Promise<WardDashboardPayload> {
  if (isDatabaseConfigured()) {
    return getPgDashboard();
  }
  return getSandboxDashboard();
}

export async function logTemperature(input: {
  patientId: number;
  tempF: number;
  nurseName?: string;
  notes?: string;
}): Promise<{ payload: WardDashboardPayload; warning?: string }> {
  const rounded = Math.round(input.tempF * 10) / 10;
  const validation = validateTemperature(rounded);
  if (!validation.valid) {
    throw new WardActionError(validation.error ?? "Invalid temperature.", 400);
  }
  const nurseName = input.nurseName?.trim() || "Nurse R. Kapoor";
  const notes = input.notes?.trim() || null;

  if (isDatabaseConfigured()) {
    await ensurePgSeeded();
    const db = getDb();
    const [stateRow] = await db.select().from(facilityState).limit(1);
    const currentSimDay = stateRow?.currentSimDay ?? 14;

    const [patient] = await db
      .select()
      .from(patients)
      .where(eq(patients.id, input.patientId))
      .limit(1);
    if (!patient) throw new WardActionError("Patient not found.", 404);
    if (patient.status === "DISCHARGED" || patient.status === "DECEASED") {
      throw new WardActionError(
        `Cannot log temperature for ${patient.status.toLowerCase()} patient.`,
        400
      );
    }

    const existing = await db
      .select()
      .from(temperatureLogs)
      .where(
        and(
          eq(temperatureLogs.patientId, patient.id),
          eq(temperatureLogs.simDay, currentSimDay)
        )
      )
      .limit(1);

    if (existing.length > 0) {
      throw new WardActionError(
        `Temperature already logged today at ${formatClockTime(
          existing[0].recordedAt.toISOString()
        )} (${Number(existing[0].tempF).toFixed(1)}°F). Duplicate daily entries are blocked.`,
        409
      );
    }

    await db.insert(temperatureLogs).values({
      patientId: patient.id,
      simDay: currentSimDay,
      tempF: rounded.toFixed(1),
      nurseName,
      notes,
    });

    const tag = isFeverTemp(rounded) ? "Fever Alert" : "Afebrile";
    await db.insert(auditLogs).values({
      simDay: currentSimDay,
      actorRole: "NURSE",
      actorName: nurseName,
      action: "LOGGED_TEMP",
      roomNumber: patient.roomNumber,
      patientName: patient.fullName,
      details: `Recorded ${rounded.toFixed(1)}°F (${tag})${notes ? ` — ${notes}` : ""}.`,
    });

    return { payload: await getPgDashboard(), warning: validation.warning };
  }

  // Sandbox fallback
  const s = getSandbox();
  const patient = s.patients.find((p) => p.id === input.patientId);
  if (!patient) throw new WardActionError("Patient not found.", 404);
  if (patient.status === "DISCHARGED" || patient.status === "DECEASED") {
    throw new WardActionError(
      `Cannot log temperature for ${patient.status.toLowerCase()} patient.`,
      400
    );
  }
  const existing = s.temps.find(
    (t) => t.patientId === patient.id && t.simDay === s.currentSimDay
  );
  if (existing) {
    throw new WardActionError(
      `Temperature already logged today at ${formatClockTime(
        existing.recordedAt
      )} (${existing.tempF.toFixed(1)}°F). Duplicate daily entries are blocked.`,
      409
    );
  }

  s.temps.push({
    id: s.nextTempId++,
    patientId: patient.id,
    simDay: s.currentSimDay,
    tempF: rounded,
    nurseName,
    notes,
    recordedAt: new Date().toISOString(),
  });

  const tag = isFeverTemp(rounded) ? "Fever Alert" : "Afebrile";
  s.audits.unshift({
    id: s.nextAuditId++,
    simDay: s.currentSimDay,
    actorRole: "NURSE",
    actorName: nurseName,
    action: "LOGGED_TEMP",
    roomNumber: patient.roomNumber,
    patientName: patient.fullName,
    details: `Recorded ${rounded.toFixed(1)}°F (${tag})${notes ? ` — ${notes}` : ""}.`,
    createdAt: new Date().toISOString(),
  });

  return { payload: getSandboxDashboard(), warning: validation.warning };
}

export async function recordDoctorVisit(input: {
  patientId: number;
  doctorName?: string;
  treatmentNotes: string;
  decision: DoctorDecision;
}): Promise<WardDashboardPayload> {
  const doctorName = input.doctorName?.trim() || "Dr. A. Sen (Attending)";
  const treatmentNotes = input.treatmentNotes?.trim();
  if (!treatmentNotes) {
    throw new WardActionError("Clinical treatment notes are required.", 400);
  }
  const allowedDecisions: DoctorDecision[] = [
    "CONTINUE_CARE",
    "APPROVED_DISCHARGE",
    "MARKED_DECEASED",
  ];
  if (!allowedDecisions.includes(input.decision)) {
    throw new WardActionError("Invalid clinical decision.", 400);
  }

  if (isDatabaseConfigured()) {
    await ensurePgSeeded();
    const db = getDb();
    const [stateRow] = await db.select().from(facilityState).limit(1);
    const currentSimDay = stateRow?.currentSimDay ?? 14;

    const [patient] = await db
      .select()
      .from(patients)
      .where(eq(patients.id, input.patientId))
      .limit(1);
    if (!patient) throw new WardActionError("Patient not found.", 404);
    if (patient.status === "DISCHARGED" || patient.status === "DECEASED") {
      throw new WardActionError(
        `Patient is already ${patient.status.toLowerCase()}.`,
        400
      );
    }

    const pTempRows = await db
      .select()
      .from(temperatureLogs)
      .where(eq(temperatureLogs.patientId, patient.id));
    const pTemps = pTempRows.map((t) => ({
      simDay: t.simDay,
      tempF: Number(t.tempF),
    }));
    const hasTodayTemp = pTemps.some((t) => t.simDay === currentSimDay);

    if (!hasTodayTemp && input.decision !== "MARKED_DECEASED") {
      throw new WardActionError(
        "Today's temperature has not been recorded by a Nurse yet. Please wait for the nursing round before completing this doctor visit.",
        400
      );
    }

    const streak = computeConsecutiveFeverFreeDays(pTemps, currentSimDay);
    if (
      input.decision === "APPROVED_DISCHARGE" &&
      streak < FEVER_FREE_DAYS_REQUIRED
    ) {
      throw new WardActionError(
        `Discharge approval blocked: patient has ${streak}/${FEVER_FREE_DAYS_REQUIRED} consecutive fever-free days.`,
        400
      );
    }

    const existingVisit = await db
      .select()
      .from(doctorVisits)
      .where(
        and(
          eq(doctorVisits.patientId, patient.id),
          eq(doctorVisits.simDay, currentSimDay)
        )
      )
      .limit(1);

    if (existingVisit.length > 0) {
      await db
        .update(doctorVisits)
        .set({
          doctorName,
          treatmentNotes,
          decision: input.decision,
          hadTempBeforeVisit: hasTodayTemp,
          visitedAt: new Date(),
        })
        .where(eq(doctorVisits.id, existingVisit[0].id));
    } else {
      await db.insert(doctorVisits).values({
        patientId: patient.id,
        simDay: currentSimDay,
        doctorName,
        treatmentNotes,
        decision: input.decision,
        hadTempBeforeVisit: hasTodayTemp,
      });
    }

    const oldRoom = patient.roomNumber;
    if (input.decision === "APPROVED_DISCHARGE") {
      await db
        .update(patients)
        .set({
          status: "DISCHARGE_APPROVED",
          dischargeApprovedDay: currentSimDay,
        })
        .where(eq(patients.id, patient.id));
    } else if (input.decision === "MARKED_DECEASED") {
      await db
        .update(patients)
        .set({
          status: "DECEASED",
          outcomeDay: currentSimDay,
          roomNumber: null,
        })
        .where(eq(patients.id, patient.id));
      if (oldRoom !== null) {
        await db
          .update(rooms)
          .set({ currentPatientId: null })
          .where(eq(rooms.roomNumber, oldRoom));
      }
    }

    const actionDetails =
      input.decision === "APPROVED_DISCHARGE"
        ? `Approved discharge (${streak} fever-free days). Admin notified. Notes: ${treatmentNotes}`
        : input.decision === "MARKED_DECEASED"
        ? `Recorded mortality outcome. Room ${oldRoom ?? "—"} released. Notes: ${treatmentNotes}`
        : `Completed daily doctor visit. Notes: ${treatmentNotes}`;

    await db.insert(auditLogs).values({
      simDay: currentSimDay,
      actorRole: "DOCTOR",
      actorName: doctorName,
      action: input.decision,
      roomNumber: oldRoom,
      patientName: patient.fullName,
      details: actionDetails,
    });

    return getPgDashboard();
  }

  // Sandbox fallback
  const s = getSandbox();
  const patient = s.patients.find((p) => p.id === input.patientId);
  if (!patient) throw new WardActionError("Patient not found.", 404);
  if (patient.status === "DISCHARGED" || patient.status === "DECEASED") {
    throw new WardActionError(
      `Patient is already ${patient.status.toLowerCase()}.`,
      400
    );
  }

  const pTemps = s.temps.filter((t) => t.patientId === patient.id);
  const hasTodayTemp = pTemps.some((t) => t.simDay === s.currentSimDay);

  if (!hasTodayTemp && input.decision !== "MARKED_DECEASED") {
    throw new WardActionError(
      "Today's temperature has not been recorded by a Nurse yet. Please wait for the nursing round before completing this doctor visit.",
      400
    );
  }

  const streak = computeConsecutiveFeverFreeDays(pTemps, s.currentSimDay);
  if (
    input.decision === "APPROVED_DISCHARGE" &&
    streak < FEVER_FREE_DAYS_REQUIRED
  ) {
    throw new WardActionError(
      `Discharge approval blocked: patient has ${streak}/${FEVER_FREE_DAYS_REQUIRED} consecutive fever-free days.`,
      400
    );
  }

  const existingVisit = s.visits.find(
    (v) => v.patientId === patient.id && v.simDay === s.currentSimDay
  );
  if (existingVisit) {
    existingVisit.doctorName = doctorName;
    existingVisit.treatmentNotes = treatmentNotes;
    existingVisit.decision = input.decision;
    existingVisit.hadTempBeforeVisit = hasTodayTemp;
    existingVisit.visitedAt = new Date().toISOString();
  } else {
    s.visits.push({
      id: s.nextVisitId++,
      patientId: patient.id,
      simDay: s.currentSimDay,
      doctorName,
      treatmentNotes,
      decision: input.decision,
      hadTempBeforeVisit: hasTodayTemp,
      visitedAt: new Date().toISOString(),
    });
  }

  const oldRoom = patient.roomNumber;
  if (input.decision === "APPROVED_DISCHARGE") {
    patient.status = "DISCHARGE_APPROVED";
    patient.dischargeApprovedDay = s.currentSimDay;
  } else if (input.decision === "MARKED_DECEASED") {
    patient.status = "DECEASED";
    patient.outcomeDay = s.currentSimDay;
    patient.roomNumber = null;
    if (oldRoom !== null) {
      const rm = s.rooms.find((r) => r.roomNumber === oldRoom);
      if (rm) rm.currentPatientId = null;
    }
  }

  const actionDetails =
    input.decision === "APPROVED_DISCHARGE"
      ? `Approved discharge (${streak} fever-free days). Admin notified. Notes: ${treatmentNotes}`
      : input.decision === "MARKED_DECEASED"
      ? `Recorded mortality outcome. Room ${oldRoom ?? "—"} released. Notes: ${treatmentNotes}`
      : `Completed daily doctor visit. Notes: ${treatmentNotes}`;

  s.audits.unshift({
    id: s.nextAuditId++,
    simDay: s.currentSimDay,
    actorRole: "DOCTOR",
    actorName: doctorName,
    action: input.decision,
    roomNumber: oldRoom,
    patientName: patient.fullName,
    details: actionDetails,
    createdAt: new Date().toISOString(),
  });

  return getSandboxDashboard();
}

export async function completeAdminDischarge(input: {
  patientId: number;
  adminName?: string;
}): Promise<WardDashboardPayload> {
  const adminName = input.adminName?.trim() || "Admin Desk";

  if (isDatabaseConfigured()) {
    await ensurePgSeeded();
    const db = getDb();
    const [stateRow] = await db.select().from(facilityState).limit(1);
    const currentSimDay = stateRow?.currentSimDay ?? 14;

    const [patient] = await db
      .select()
      .from(patients)
      .where(eq(patients.id, input.patientId))
      .limit(1);
    if (!patient) throw new WardActionError("Patient not found.", 404);
    if (patient.status !== "DISCHARGE_APPROVED") {
      throw new WardActionError(
        "Discharge blocked: Only patients explicitly approved by a Doctor can be discharged by Admin.",
        400
      );
    }

    const freedRoom = patient.roomNumber;
    await db
      .update(patients)
      .set({
        status: "DISCHARGED",
        outcomeDay: currentSimDay,
        roomNumber: null,
      })
      .where(eq(patients.id, patient.id));

    if (freedRoom !== null) {
      await db
        .update(rooms)
        .set({ currentPatientId: null })
        .where(eq(rooms.roomNumber, freedRoom));
    }

    await db.insert(auditLogs).values({
      simDay: currentSimDay,
      actorRole: "ADMIN",
      actorName: adminName,
      action: "COMPLETED_DISCHARGE",
      roomNumber: freedRoom,
      patientName: patient.fullName,
      details: `Completed discharge paperwork. Room ${freedRoom ?? "—"} is now Vacant and ready for admission.`,
    });

    return getPgDashboard();
  }

  // Sandbox fallback
  const s = getSandbox();
  const patient = s.patients.find((p) => p.id === input.patientId);
  if (!patient) throw new WardActionError("Patient not found.", 404);
  if (patient.status !== "DISCHARGE_APPROVED") {
    throw new WardActionError(
      "Discharge blocked: Only patients explicitly approved by a Doctor can be discharged by Admin.",
      400
    );
  }

  const freedRoom = patient.roomNumber;
  patient.status = "DISCHARGED";
  patient.outcomeDay = s.currentSimDay;
  patient.roomNumber = null;
  if (freedRoom !== null) {
    const rm = s.rooms.find((r) => r.roomNumber === freedRoom);
    if (rm) rm.currentPatientId = null;
  }

  s.audits.unshift({
    id: s.nextAuditId++,
    simDay: s.currentSimDay,
    actorRole: "ADMIN",
    actorName: adminName,
    action: "COMPLETED_DISCHARGE",
    roomNumber: freedRoom,
    patientName: patient.fullName,
    details: `Completed discharge paperwork. Room ${freedRoom ?? "—"} is now Vacant and ready for admission.`,
    createdAt: new Date().toISOString(),
  });

  return getSandboxDashboard();
}

export async function admitPatient(input: {
  fullName: string;
  age: number;
  sex: string;
  roomNumber?: number;
  adminName?: string;
}): Promise<WardDashboardPayload> {
  const fullName = input.fullName?.trim();
  const age = Number(input.age);
  const sex = input.sex?.trim() || "M";
  const adminName = input.adminName?.trim() || "Admin Desk";

  if (!fullName || fullName.length < 2) {
    throw new WardActionError("Patient full name is required.", 400);
  }
  if (!Number.isInteger(age) || age < 1 || age > 115) {
    throw new WardActionError("Age must be a whole number between 1 and 115.", 400);
  }

  if (isDatabaseConfigured()) {
    await ensurePgSeeded();
    const db = getDb();
    const [stateRow] = await db.select().from(facilityState).limit(1);
    const currentSimDay = stateRow?.currentSimDay ?? 14;

    const allRooms = await db
      .select()
      .from(rooms)
      .orderBy(asc(rooms.roomNumber));
    const vacantRooms = allRooms.filter((r) => r.currentPatientId === null);

    if (vacantRooms.length === 0) {
      throw new WardActionError(
        `Facility at maximum capacity (${TOTAL_ROOMS}/${TOTAL_ROOMS} rooms occupied). Complete a pending discharge before admitting a new patient.`,
        409
      );
    }

    let targetRoom = vacantRooms[0];
    if (input.roomNumber !== undefined) {
      const requested = vacantRooms.find((r) => r.roomNumber === input.roomNumber);
      if (!requested) {
        throw new WardActionError(
          `Room ${input.roomNumber} is not vacant. Choose an available room.`,
          409
        );
      }
      targetRoom = requested;
    }

    const [{ maxId }] = await db
      .select({ maxId: sql<number>`COALESCE(MAX(${patients.id}), 0)` })
      .from(patients);
    const mrn = `QW-${1001 + Number(maxId) + 1}`;

    const [created] = await db
      .insert(patients)
      .values({
        mrn,
        fullName,
        age,
        sex,
        roomNumber: targetRoom.roomNumber,
        status: "ADMITTED",
        admittedDay: currentSimDay,
      })
      .returning();

    await db
      .update(rooms)
      .set({ currentPatientId: created.id })
      .where(eq(rooms.roomNumber, targetRoom.roomNumber));

    await db.insert(auditLogs).values({
      simDay: currentSimDay,
      actorRole: "ADMIN",
      actorName: adminName,
      action: "ADMITTED_PATIENT",
      roomNumber: targetRoom.roomNumber,
      patientName: fullName,
      details: `Admitted ${fullName} (${mrn}, ${age}${sex}) to Room ${targetRoom.roomNumber} (${targetRoom.wing}). Queued for initial nurse temp.`,
    });

    return getPgDashboard();
  }

  // Sandbox fallback
  const s = getSandbox();
  const vacantRooms = s.rooms.filter((r) => r.currentPatientId === null);
  if (vacantRooms.length === 0) {
    throw new WardActionError(
      `Facility at maximum capacity (${TOTAL_ROOMS}/${TOTAL_ROOMS} rooms occupied). Complete a pending discharge before admitting a new patient.`,
      409
    );
  }

  let targetRoom = vacantRooms[0];
  if (input.roomNumber !== undefined) {
    const requested = vacantRooms.find((r) => r.roomNumber === input.roomNumber);
    if (!requested) {
      throw new WardActionError(
        `Room ${input.roomNumber} is not vacant. Choose an available room.`,
        409
      );
    }
    targetRoom = requested;
  }

  const newId = s.nextPatientId++;
  const mrn = `QW-${s.nextMrnNum++}`;
  s.patients.push({
    id: newId,
    mrn,
    fullName,
    age,
    sex,
    roomNumber: targetRoom.roomNumber,
    status: "ADMITTED",
    admittedDay: s.currentSimDay,
    dischargeApprovedDay: null,
    outcomeDay: null,
  });
  targetRoom.currentPatientId = newId;

  s.audits.unshift({
    id: s.nextAuditId++,
    simDay: s.currentSimDay,
    actorRole: "ADMIN",
    actorName: adminName,
    action: "ADMITTED_PATIENT",
    roomNumber: targetRoom.roomNumber,
    patientName: fullName,
    details: `Admitted ${fullName} (${mrn}, ${age}${sex}) to Room ${targetRoom.roomNumber} (${targetRoom.wing}). Queued for initial nurse temp.`,
    createdAt: new Date().toISOString(),
  });

  return getSandboxDashboard();
}

export async function advanceSimulationDay(): Promise<WardDashboardPayload> {
  if (isDatabaseConfigured()) {
    await ensurePgSeeded();
    const db = getDb();
    const [stateRow] = await db.select().from(facilityState).limit(1);
    const nextDay = (stateRow?.currentSimDay ?? 14) + 1;

    await db
      .update(facilityState)
      .set({ currentSimDay: nextDay, updatedAt: new Date() })
      .where(eq(facilityState.id, 1));

    await db.insert(auditLogs).values({
      simDay: nextDay,
      actorRole: "SYSTEM",
      actorName: "Day Simulator",
      action: "ADVANCED_DAY",
      roomNumber: null,
      patientName: null,
      details: `Advanced ward clock to Day ${nextDay} (${formatSimDate(
        nextDay
      )}). Daily nurse temperature rounds reopened for all admitted patients.`,
    });

    return getPgDashboard();
  }

  const s = getSandbox();
  s.currentSimDay += 1;
  s.audits.unshift({
    id: s.nextAuditId++,
    simDay: s.currentSimDay,
    actorRole: "SYSTEM",
    actorName: "Day Simulator",
    action: "ADVANCED_DAY",
    roomNumber: null,
    patientName: null,
    details: `Advanced ward clock to Day ${s.currentSimDay} (${formatSimDate(
      s.currentSimDay
    )}). Daily nurse temperature rounds reopened for all admitted patients.`,
    createdAt: new Date().toISOString(),
  });
  return getSandboxDashboard();
}

export async function resetDemoData(): Promise<WardDashboardPayload> {
  if (isDatabaseConfigured()) {
    if (!pgReady) {
      await createPgTables();
    }
    await seedPgDatabase();
    return getPgDashboard();
  }
  globalThis.__WARD_SANDBOX_STATE__ = createSandboxSeed();
  return getSandboxDashboard();
}
