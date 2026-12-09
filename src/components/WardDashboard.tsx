"use client";

import { useCallback, useMemo, useState } from "react";
import {
  Activity,
  BedDouble,
  CalendarPlus,
  Database,
  LayoutGrid,
  List,
  Lock,
  LogOut,
  RotateCcw,
  Search,
  Stethoscope,
  Thermometer,
  UserPlus,
} from "lucide-react";
import type { StaffSession } from "@/lib/auth";
import {
  type DoctorDecision,
  type RoomViewDTO,
  type WardDashboardPayload,
} from "@/lib/clinical";
import { MortalityBanner } from "./MortalityBanner";
import { WardFloorGrid, type RoomFilterKey } from "./WardFloorGrid";
import { WardWorklistTable } from "./WardWorklistTable";
import { PatientDrawer } from "./PatientDrawer";
import { AdmitPatientModal } from "./AdmitPatientModal";
import { AdminInsightsPanel } from "./AdminInsightsPanel";

interface WardDashboardProps {
  initialData: WardDashboardPayload;
  session: StaffSession;
}

interface ToastMessage {
  id: number;
  tone: "success" | "warning" | "error";
  text: string;
}

const ROLE_DISPLAY: Record<
  StaffSession["role"],
  { label: string; badgeClass: string }
> = {
  NURSE: {
    label: "Nurse",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
  },
  DOCTOR: {
    label: "Doctor",
    badgeClass: "border-blue-200 bg-blue-50 text-blue-800",
  },
  ADMIN: {
    label: "Admin / Head Doctor",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
};

export function WardDashboard({ initialData, session }: WardDashboardProps) {
  const [data, setData] = useState<WardDashboardPayload>(initialData);
  const activeRole = session.role;
  const [viewMode, setViewMode] = useState<"GRID" | "TABLE">("GRID");
  const [statusFilter, setStatusFilter] = useState<RoomFilterKey>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedRoomNumber, setSelectedRoomNumber] = useState<number | null>(
    null
  );
  const [admitModalOpen, setAdmitModalOpen] = useState(false);
  const [admitPreselectedRoom, setAdmitPreselectedRoom] = useState<
    number | null
  >(null);
  const [isBusy, setIsBusy] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback(
    (tone: ToastMessage["tone"], text: string) => {
      const id = Date.now();
      setToast({ id, tone, text });
      window.setTimeout(() => {
        setToast((curr) => (curr?.id === id ? null : curr));
      }, 4500);
    },
    []
  );

  async function handleSignOut() {
    setIsBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      window.location.assign("/");
    } finally {
      setIsBusy(false);
    }
  }

  const selectedRoom: RoomViewDTO | null = useMemo(() => {
    if (selectedRoomNumber === null) return null;
    return data.rooms.find((r) => r.roomNumber === selectedRoomNumber) ?? null;
  }, [data.rooms, selectedRoomNumber]);

  const vacantRooms = useMemo(
    () => data.rooms.filter((r) => r.patient === null),
    [data.rooms]
  );

  async function postJson<T>(
    url: string,
    body?: Record<string, unknown>
  ): Promise<T | null> {
    setIsBusy(true);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json();
      if (!res.ok) {
        showToast("error", json.error || "Action could not be completed.");
        return null;
      }
      return json as T;
    } catch {
      showToast("error", "Network error while contacting server.");
      return null;
    } finally {
      setIsBusy(false);
    }
  }

  async function handleLogTemp(
    patientId: number,
    tempF: number,
    notes?: string
  ): Promise<boolean> {
    const res = await postJson<{
      payload: WardDashboardPayload;
      warning?: string;
    }>("/api/temperatures", {
      patientId,
      tempF,
      notes,
      nurseName: session.name,
    });
    if (!res) return false;
    setData(res.payload);
    if (res.warning) {
      showToast("warning", res.warning);
    } else {
      showToast(
        "success",
        `Temperature ${tempF.toFixed(1)}°F logged and queued for Doctor review.`
      );
    }
    return true;
  }

  async function handleRecordVisit(
    patientId: number,
    treatmentNotes: string,
    decision: DoctorDecision
  ): Promise<boolean> {
    const res = await postJson<{ payload: WardDashboardPayload }>(
      "/api/visits",
      {
        patientId,
        treatmentNotes,
        decision,
        doctorName: session.name,
      }
    );
    if (!res) return false;
    setData(res.payload);
    if (decision === "APPROVED_DISCHARGE") {
      showToast(
        "success",
        "Discharge approved — Admin desk notified immediately."
      );
    } else if (decision === "MARKED_DECEASED") {
      showToast(
        "warning",
        "Mortality outcome recorded. Facility benchmark recalculated."
      );
    } else {
      showToast("success", "Daily physician visit and treatment notes saved.");
    }
    return true;
  }

  async function handleCompleteDischarge(patientId: number): Promise<boolean> {
    const res = await postJson<{ payload: WardDashboardPayload }>(
      `/api/patients/${patientId}/discharge`,
      { adminName: session.name }
    );
    if (!res) return false;
    setData(res.payload);
    showToast(
      "success",
      "Patient discharged. Room is now vacant and available for admission."
    );
    return true;
  }

  async function handleAdmitPatient(input: {
    fullName: string;
    age: number;
    sex: string;
    roomNumber: number;
  }): Promise<boolean> {
    const res = await postJson<{ payload: WardDashboardPayload }>(
      "/api/patients/admit",
      { ...input, adminName: session.name }
    );
    if (!res) return false;
    setData(res.payload);
    showToast(
      "success",
      `Admitted ${input.fullName} to Room ${String(input.roomNumber).padStart(
        2,
        "0"
      )}.`
    );
    return true;
  }

  async function handleAdvanceDay() {
    const res = await postJson<{ payload: WardDashboardPayload }>(
      "/api/simulate/next-day"
    );
    if (!res) return;
    setData(res.payload);
    showToast(
      "success",
      `Advanced facility clock to Day ${res.payload.currentSimDay} (${res.payload.simDateLabel}). Daily nurse rounds reopened.`
    );
  }

  async function handleResetDemo() {
    const res = await postJson<{ payload: WardDashboardPayload }>("/api/reset");
    if (!res) return;
    setSelectedRoomNumber(null);
    setStatusFilter("ALL");
    setSearchQuery("");
    setData(res.payload);
    showToast(
      "success",
      `Demo ward reset to ${res.payload.simDateLabel} (74/74 rooms occupied, baseline benchmarks restored).`
    );
  }

  const { metrics } = data;
  const wardFull = metrics.vacantRooms === 0;

  const filterChips: Array<{
    key: RoomFilterKey;
    label: string;
    count: number;
    tone?: "amber" | "blue" | "red" | "emerald" | "neutral";
  }> = [
    { key: "ALL", label: "All Rooms", count: metrics.totalRooms, tone: "neutral" },
    {
      key: "NEEDS_TEMP",
      label: "Needs Temp",
      count: metrics.needsTempCount,
      tone: "amber",
    },
    {
      key: "READY_FOR_DOCTOR",
      label: "Ready for Doctor",
      count: metrics.readyForDoctorCount,
      tone: "blue",
    },
    {
      key: "ACTIVE_FEVER",
      label: "Fever ≥99.5°F",
      count: metrics.activeFeverCount,
      tone: "red",
    },
    {
      key: "ELIGIBLE_3_DAYS",
      label: "3/3 Fever-Free",
      count:
        metrics.eligibleAwaitingDoctorCount + metrics.pendingAdminDischargeCount,
      tone: "emerald",
    },
    {
      key: "READY_FOR_DISCHARGE",
      label: "Ready for Discharge",
      count: metrics.pendingAdminDischargeCount,
      tone: "emerald",
    },
    {
      key: "VISITED_TODAY",
      label: "Visited Today",
      count: metrics.visitedTodayCount,
      tone: "neutral",
    },
    {
      key: "VACANT",
      label: "Vacant",
      count: metrics.vacantRooms,
      tone: "neutral",
    },
  ];

  return (
    <div className="min-h-screen bg-canvas text-slate-900">
      {/* Top Clinical Navigation Bar */}
      <header className="sticky top-0 z-30 border-t-[3px] border-b border-t-brand-600 border-b-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-2.5 px-3 py-2.5 sm:px-6 sm:py-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Brand, Simulated Day & Evaluator Simulation Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 lg:justify-start lg:gap-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-brand-700 bg-brand-600 text-xs font-bold tracking-tight text-white">
                QW
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-sm font-semibold tracking-tight text-slate-900">
                  Quarantine Ward OS
                </h1>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                  <span className="tabular-nums font-medium text-slate-700">
                    {data.simDateLabel} &middot; Day {data.currentSimDay}
                  </span>
                  <span aria-hidden="true" className="hidden sm:inline">&middot;</span>
                  <span className="hidden items-center gap-1 sm:inline-flex">
                    <Database className="h-3 w-3 text-slate-400" />
                    {data.storageMode === "neon-postgres"
                      ? "Neon PostgreSQL"
                      : "Local Sandbox"}
                  </span>
                </div>
              </div>
            </div>

            {/* Evaluator Simulation Controls */}
            <div className="flex items-center gap-1.5 lg:border-l lg:border-slate-200 lg:pl-3">
              <button
                type="button"
                disabled={isBusy}
                onClick={handleAdvanceDay}
                className="inline-flex items-center gap-1.5 rounded border border-brand-700 bg-brand-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-50"
                title="Advance the ward clock by 1 day to test 3-day fever-free streaks"
              >
                <CalendarPlus className="h-3.5 w-3.5 shrink-0" />
                <span>Advance Day (+1)</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={handleResetDemo}
                className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                title="Reset all 74 rooms and outcome benchmarks to Dec 9 baseline"
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Reset Demo</span>
                <span className="sm:hidden">Reset</span>
              </button>
            </div>
          </div>

          {/* Authenticated Staff Identity & Sign Out */}
          <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2 lg:justify-end lg:gap-3 lg:border-t-0 lg:pt-0">
            <div className="flex min-w-0 items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 sm:gap-2.5 sm:px-3">
              <div className="min-w-0 text-left lg:text-right">
                <div className="truncate text-xs font-semibold text-slate-900">
                  {session.name}
                </div>
                <div className="truncate font-mono text-[10px] tabular-nums text-slate-500">
                  {session.staffId}
                  <span className="hidden sm:inline">
                    {" "}
                    &middot; {session.department}
                  </span>
                </div>
              </div>
              <span
                className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-semibold sm:text-[11px] ${ROLE_DISPLAY[activeRole].badgeClass}`}
              >
                {ROLE_DISPLAY[activeRole].label}
              </span>
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={handleSignOut}
              className="inline-flex shrink-0 items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              title="Sign out to switch clinical staff account"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      {/* Main Clinical Workspace */}
      <main className="mx-auto max-w-[1440px] space-y-4 px-3 py-4 sm:px-6 sm:py-5">
        {/* Toast Feedback */}
        {toast && (
          <div
            role="status"
            className={`flex items-center justify-between rounded-md border px-3.5 py-2.5 text-xs font-medium ${
              toast.tone === "error"
                ? "border-red-300 bg-red-50 text-red-800"
                : toast.tone === "warning"
                ? "border-amber-300 bg-amber-50 text-amber-900"
                : "border-emerald-300 bg-emerald-50 text-emerald-900"
            }`}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="ml-4 text-[11px] underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Mortality Alert Banner (Always visible if >15%) + Full Benchmark Card (Admin View) */}
        <MortalityBanner
          metrics={metrics}
          showBenchmarkCard={activeRole === "ADMIN"}
        />

        {/* Dense Clinical KPI Strip */}
        <section
          aria-label="Daily ward summary metrics"
          className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4"
        >
          {/* Card 1: Occupancy */}
          <div className="rounded-md border border-slate-200 bg-white p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Ward Occupancy</span>
              <BedDouble className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between">
              <span className="text-xl font-semibold tabular-nums text-slate-900">
                {metrics.occupiedRooms}
                <span className="text-sm font-normal text-slate-400">
                  /{metrics.totalRooms}
                </span>
              </span>
              <span
                className={`rounded px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                  wardFull
                    ? "bg-amber-50 text-amber-800 border border-amber-200"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                {wardFull ? "Full Capacity" : `${metrics.vacantRooms} Vacant`}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-xs bg-slate-100">
              <div
                className="h-full bg-slate-800 transition-all"
                style={{ width: `${metrics.occupancyPct}%` }}
              />
            </div>
          </div>

          {/* Card 2: Nurse Temperature Rounds */}
          <div className="rounded-md border border-slate-200 bg-white p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Daily Temp Rounds</span>
              <Thermometer className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between">
              <span className="text-xl font-semibold tabular-nums text-slate-900">
                {metrics.tempsLoggedTodayCount}
                <span className="text-sm font-normal text-slate-400">
                  /{metrics.occupiedRooms}
                </span>
              </span>
              <span
                className={`text-xs font-semibold tabular-nums ${
                  metrics.needsTempCount > 0
                    ? "text-amber-700"
                    : "text-emerald-700"
                }`}
              >
                {metrics.needsTempCount > 0
                  ? `${metrics.needsTempCount} pending`
                  : "All logged"}
              </span>
            </div>
            <p className="mt-2 text-[11px] tabular-nums text-slate-500">
              Active fever (&ge;99.5°F):{" "}
              <span
                className={`font-semibold ${
                  metrics.activeFeverCount > 0 ? "text-red-600" : "text-slate-700"
                }`}
              >
                {metrics.activeFeverCount} patients
              </span>
            </p>
          </div>

          {/* Card 3: Physician Visits & Discharge Eligibility */}
          <div className="rounded-md border border-slate-200 bg-white p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Physician Rounds</span>
              <Stethoscope className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between">
              <span className="text-xl font-semibold tabular-nums text-slate-900">
                {metrics.visitedTodayCount + metrics.pendingAdminDischargeCount}
                <span className="text-sm font-normal text-slate-400">
                  /{metrics.occupiedRooms}
                </span>
              </span>
              <span className="text-xs font-semibold tabular-nums text-blue-700">
                {metrics.readyForDoctorCount} ready now
              </span>
            </div>
            <p className="mt-2 text-[11px] tabular-nums text-slate-500">
              3/3 eligible awaiting MD approval:{" "}
              <span className="font-semibold text-emerald-700">
                {metrics.eligibleAwaitingDoctorCount}
              </span>
            </p>
          </div>

          {/* Card 4: Discharge Queue & Mortality Benchmark */}
          <div className="rounded-md border border-slate-200 bg-white p-3.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Mortality vs. 15% Benchmark</span>
              <Activity className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between">
              <span
                className={`text-xl font-semibold tabular-nums ${
                  metrics.isMortalityAboveBenchmark
                    ? "text-red-600"
                    : "text-emerald-700"
                }`}
              >
                {metrics.mortalityRatePct.toFixed(1)}%
              </span>
              <span className="text-xs font-medium tabular-nums text-slate-600">
                Success: {metrics.successRatePct.toFixed(1)}%
              </span>
            </div>
            <p className="mt-2 text-[11px] tabular-nums text-slate-500">
              Pending Admin discharge:{" "}
              <span className="font-semibold text-emerald-700">
                {metrics.pendingAdminDischargeCount} ready
              </span>
            </p>
          </div>
        </section>

        {/* Role Context Action Bar + Filters + View Toggle */}
        <section className="rounded-md border border-slate-200 bg-white p-3 sm:p-3.5">
          <div className="flex flex-col gap-2.5 md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-3">
            {/* Search & View Switch */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="grid grid-cols-2 rounded border border-slate-200 bg-slate-50 p-0.5 sm:inline-flex">
                <button
                  type="button"
                  onClick={() => setViewMode("GRID")}
                  className={`inline-flex items-center justify-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium sm:py-1 ${
                    viewMode === "GRID"
                      ? "bg-white text-slate-900 ring-1 ring-slate-200"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
                  <span>74-Room Map</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("TABLE")}
                  className={`inline-flex items-center justify-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium sm:py-1 ${
                    viewMode === "TABLE"
                      ? "bg-white text-slate-900 ring-1 ring-slate-200"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <List className="h-3.5 w-3.5 shrink-0" />
                  <span>Worklist</span>
                </button>
              </div>

              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search room #, patient, MRN..."
                  aria-label="Search rooms or patients"
                  className="w-full rounded border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>
            </div>

            {/* Role-Specific Primary Action */}
            <div className="flex items-center gap-2">
              {activeRole === "ADMIN" ? (
                <button
                  type="button"
                  disabled={wardFull || isBusy}
                  onClick={() => {
                    setAdmitPreselectedRoom(null);
                    setAdmitModalOpen(true);
                  }}
                  title={
                    wardFull
                      ? "Disabled: All 74/74 rooms are occupied. Complete a discharge first."
                      : "Admit a new patient into a vacant room"
                  }
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-slate-900 bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 sm:w-auto sm:py-1.5"
                >
                  {wardFull ? (
                    <Lock className="h-3.5 w-3.5" />
                  ) : (
                    <UserPlus className="h-3.5 w-3.5" />
                  )}
                  {wardFull
                    ? "Admit Patient (74/74 Full)"
                    : `Admit Patient (${metrics.vacantRooms} Open)`}
                </button>
              ) : (
                <span className="text-[11px] leading-snug text-slate-500 sm:text-xs">
                  {activeRole === "NURSE"
                    ? "Nurse Guardrail: Log daily temperatures only · Duplicate same-day entries locked"
                    : "Doctor Guardrail: Temp-logged patients prioritized · Discharge requires 3/3 fever-free days"}
                </span>
              )}
            </div>
          </div>

          {/* Filter Pills (Swipeable single row on mobile, wrapping on tablet/desktop) */}
          <div className="mt-3 flex flex-nowrap items-center gap-1.5 overflow-x-auto border-t border-slate-100 pb-1 pt-3 sm:flex-wrap sm:overflow-visible sm:pb-0">
            {filterChips.map((chip) => {
              const selected = statusFilter === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => setStatusFilter(chip.key)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded border px-2.5 py-1.5 text-xs font-medium transition-colors sm:py-1 ${
                    selected
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span>{chip.label}</span>
                  <span
                    className={`rounded px-1 text-[10px] font-semibold tabular-nums ${
                      selected
                        ? "bg-white/20 text-white"
                        : chip.tone === "amber"
                        ? "bg-amber-50 text-amber-800"
                        : chip.tone === "red"
                        ? "bg-red-50 text-red-700"
                        : chip.tone === "emerald"
                        ? "bg-emerald-50 text-emerald-700"
                        : chip.tone === "blue"
                        ? "bg-blue-50 text-blue-700"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {chip.count}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Primary Ward Surface: 74-Room Grid or Clinical Worklist Table */}
        {viewMode === "GRID" ? (
          <WardFloorGrid
            rooms={data.rooms}
            activeRole={activeRole}
            statusFilter={statusFilter}
            searchQuery={searchQuery}
            selectedRoomNumber={selectedRoomNumber}
            onSelectRoom={(room) => {
              if (!room.patient && activeRole === "ADMIN") {
                setAdmitPreselectedRoom(room.roomNumber);
                setAdmitModalOpen(true);
              } else {
                setSelectedRoomNumber(room.roomNumber);
              }
            }}
          />
        ) : (
          <WardWorklistTable
            rooms={data.rooms}
            activeRole={activeRole}
            statusFilter={statusFilter}
            searchQuery={searchQuery}
            isBusy={isBusy}
            onSelectRoom={(room) => setSelectedRoomNumber(room.roomNumber)}
            onQuickLogTemp={handleLogTemp}
            onQuickDischarge={async (patientId) => {
              await handleCompleteDischarge(patientId);
            }}
            onOpenAdmitModal={(roomNum) => {
              setAdmitPreselectedRoom(roomNum ?? null);
              setAdmitModalOpen(true);
            }}
          />
        )}

        {/* Admin / Head Doctor Outcomes & Audit Log */}
        {activeRole === "ADMIN" && (
          <AdminInsightsPanel
            auditLogs={data.auditLogs}
            recentOutcomes={data.recentOutcomes}
          />
        )}
      </main>

      {/* Slide-Over Clinical Patient Drawer */}
      <PatientDrawer
        room={selectedRoom}
        currentSimDay={data.currentSimDay}
        activeRole={activeRole}
        isBusy={isBusy}
        onClose={() => setSelectedRoomNumber(null)}
        onSignOutToSwitch={handleSignOut}
        onLogTemp={handleLogTemp}
        onRecordVisit={handleRecordVisit}
        onCompleteDischarge={handleCompleteDischarge}
        onOpenAdmitModal={(roomNum) => {
          setAdmitPreselectedRoom(roomNum);
          setAdmitModalOpen(true);
        }}
      />

      {/* Admin Admit Patient Modal */}
      <AdmitPatientModal
        isOpen={admitModalOpen}
        preselectedRoom={admitPreselectedRoom}
        vacantRooms={vacantRooms}
        isBusy={isBusy}
        onClose={() => setAdmitModalOpen(false)}
        onSubmit={handleAdmitPatient}
      />
    </div>
  );
}
