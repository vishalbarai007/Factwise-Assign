export const TOTAL_ROOMS = 74;
export const FEVER_THRESHOLD_F = 99.5;
export const CRITICAL_FEVER_F = 103.0;
export const MIN_VALID_TEMP_F = 93.0;
export const MAX_VALID_TEMP_F = 108.0;
export const FEVER_FREE_DAYS_REQUIRED = 3;
export const MORTALITY_BENCHMARK_PCT = 15.0;
export const SUCCESS_BENCHMARK_PCT = 85.0;

export type UserRole = "NURSE" | "DOCTOR" | "ADMIN";

export type PatientStatus =
  | "ADMITTED"
  | "DISCHARGE_APPROVED"
  | "DISCHARGED"
  | "DECEASED";

export type DoctorDecision =
  | "CONTINUE_CARE"
  | "APPROVED_DISCHARGE"
  | "MARKED_DECEASED";

export type RoomDailyStatus =
  | "VACANT"
  | "NEEDS_TEMP"
  | "READY_FOR_DOCTOR"
  | "VISITED_TODAY"
  | "READY_FOR_DISCHARGE";

export type WingName = "Ward A" | "Ward B" | "Ward C";

export interface TemperatureLogDTO {
  id: number;
  patientId: number;
  simDay: number;
  tempF: number;
  nurseName: string;
  notes: string | null;
  recordedAt: string;
}

export interface DoctorVisitDTO {
  id: number;
  patientId: number;
  simDay: number;
  doctorName: string;
  treatmentNotes: string;
  decision: DoctorDecision;
  hadTempBeforeVisit: boolean;
  visitedAt: string;
}

export interface PatientViewDTO {
  id: number;
  mrn: string;
  fullName: string;
  age: number;
  sex: string;
  roomNumber: number | null;
  status: PatientStatus;
  admittedDay: number;
  dischargeApprovedDay: number | null;
  outcomeDay: number | null;
  daysInFacility: number;
  todayTemp: TemperatureLogDTO | null;
  todayVisit: DoctorVisitDTO | null;
  latestTemp: TemperatureLogDTO | null;
  consecutiveFeverFreeDays: number;
  eligibleForDischarge: boolean;
  hasFeverToday: boolean;
  temperatureHistory: TemperatureLogDTO[];
  visitHistory: DoctorVisitDTO[];
}

export interface RoomViewDTO {
  roomNumber: number;
  wing: WingName;
  dailyStatus: RoomDailyStatus;
  patient: PatientViewDTO | null;
}

export interface AuditLogDTO {
  id: number;
  simDay: number;
  actorRole: string;
  actorName: string;
  action: string;
  roomNumber: number | null;
  patientName: string | null;
  details: string;
  createdAt: string;
}

export interface WardMetricsDTO {
  totalRooms: number;
  occupiedRooms: number;
  vacantRooms: number;
  occupancyPct: number;
  needsTempCount: number;
  tempsLoggedTodayCount: number;
  readyForDoctorCount: number;
  visitedTodayCount: number;
  eligibleAwaitingDoctorCount: number;
  pendingAdminDischargeCount: number;
  activeFeverCount: number;
  dischargedTotal: number;
  deceasedTotal: number;
  completedOutcomes: number;
  mortalityRatePct: number;
  successRatePct: number;
  isMortalityAboveBenchmark: boolean;
}

export interface WardDashboardPayload {
  storageMode: "neon-postgres" | "sandbox-memory";
  currentSimDay: number;
  simDateLabel: string;
  rooms: RoomViewDTO[];
  recentOutcomes: Array<{
    id: number;
    mrn: string;
    fullName: string;
    age: number;
    sex: string;
    status: "DISCHARGED" | "DECEASED";
    admittedDay: number;
    outcomeDay: number;
    lengthOfStay: number;
  }>;
  auditLogs: AuditLogDTO[];
  metrics: WardMetricsDTO;
}

export function getWingForRoom(roomNumber: number): WingName {
  if (roomNumber <= 25) return "Ward A";
  if (roomNumber <= 50) return "Ward B";
  return "Ward C";
}

export function isFeverTemp(tempF: number): boolean {
  return tempF >= FEVER_THRESHOLD_F;
}

export function validateTemperature(tempF: number): {
  valid: boolean;
  error?: string;
  warning?: string;
} {
  if (!Number.isFinite(tempF)) {
    return { valid: false, error: "Enter a valid numeric temperature in °F." };
  }
  if (tempF < MIN_VALID_TEMP_F || tempF > MAX_VALID_TEMP_F) {
    return {
      valid: false,
      error: `Temperature must be between ${MIN_VALID_TEMP_F.toFixed(1)}°F and ${MAX_VALID_TEMP_F.toFixed(1)}°F.`,
    };
  }
  if (tempF >= CRITICAL_FEVER_F) {
    return {
      valid: true,
      warning: `Critical hyperpyrexia (${tempF.toFixed(1)}°F). Prioritize immediate doctor review.`,
    };
  }
  return { valid: true };
}

/**
 * Counts consecutive fever-free days (< 99.5°F) leading up to currentSimDay.
 * If today's reading is already logged, starts counting from currentSimDay;
 * otherwise starts from currentSimDay - 1 so a patient's existing streak stays
 * visible before today's nursing round completes.
 */
export function computeConsecutiveFeverFreeDays(
  tempLogs: Pick<TemperatureLogDTO, "simDay" | "tempF">[],
  currentSimDay: number
): number {
  const byDay = new Map<number, number>();
  for (const log of tempLogs) {
    byDay.set(log.simDay, log.tempF);
  }

  const startDay = byDay.has(currentSimDay) ? currentSimDay : currentSimDay - 1;
  let streak = 0;

  for (let d = startDay; d >= 1; d--) {
    const t = byDay.get(d);
    if (t === undefined || isFeverTemp(t)) {
      break;
    }
    streak += 1;
  }

  return streak;
}

export function deriveRoomDailyStatus(
  patient: PatientViewDTO | null
): RoomDailyStatus {
  if (!patient) return "VACANT";
  if (patient.status === "DISCHARGE_APPROVED") return "READY_FOR_DISCHARGE";
  if (!patient.todayTemp) return "NEEDS_TEMP";
  if (!patient.todayVisit) return "READY_FOR_DOCTOR";
  return "VISITED_TODAY";
}

export function formatSimDate(simDay: number): string {
  // Base date: Nov 26, 2026 = Day 1 so initial Day 14 = Dec 9, 2026
  const base = new Date(Date.UTC(2026, 10, 26));
  base.setUTCDate(base.getUTCDate() + (simDay - 1));
  return base.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatShortSimDate(simDay: number): string {
  const base = new Date(Date.UTC(2026, 10, 26));
  base.setUTCDate(base.getUTCDate() + (simDay - 1));
  return base.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatClockTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}
