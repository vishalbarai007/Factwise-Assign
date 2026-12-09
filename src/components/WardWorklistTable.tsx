"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Stethoscope,
  Thermometer,
  UserPlus,
} from "lucide-react";
import {
  formatClockTime,
  isFeverTemp,
  type RoomViewDTO,
  type UserRole,
} from "@/lib/clinical";
import type { RoomFilterKey } from "./WardFloorGrid";

interface WardWorklistTableProps {
  rooms: RoomViewDTO[];
  activeRole: UserRole;
  statusFilter: RoomFilterKey;
  searchQuery: string;
  isBusy: boolean;
  onSelectRoom: (room: RoomViewDTO) => void;
  onQuickLogTemp: (patientId: number, tempF: number) => Promise<boolean>;
  onQuickDischarge: (patientId: number) => Promise<void>;
  onOpenAdmitModal: (roomNumber?: number) => void;
}

function getRolePriorityScore(room: RoomViewDTO, role: UserRole): number {
  const p = room.patient;
  if (role === "NURSE") {
    if (room.dailyStatus === "NEEDS_TEMP") {
      // Prioritize patients at 2/3 fever-free days so they hit discharge eligibility fast
      return p && p.consecutiveFeverFreeDays === 2 ? 0 : 1;
    }
    if (room.dailyStatus === "READY_FOR_DOCTOR") return 2;
    if (room.dailyStatus === "VISITED_TODAY") return 3;
    if (room.dailyStatus === "READY_FOR_DISCHARGE") return 4;
    return 5;
  }

  if (role === "DOCTOR") {
    if (room.dailyStatus === "READY_FOR_DOCTOR") {
      // Highest priority: critical fever >=103 or 3/3 discharge eligible
      if (p && p.todayTemp && p.todayTemp.tempF >= 103.0) return 0;
      if (p?.eligibleForDischarge) return 1;
      if (p?.hasFeverToday) return 2;
      return 3;
    }
    if (room.dailyStatus === "NEEDS_TEMP") return 4;
    if (room.dailyStatus === "VISITED_TODAY") {
      return p?.eligibleForDischarge ? 3.5 : 5;
    }
    if (room.dailyStatus === "READY_FOR_DISCHARGE") return 6;
    return 7;
  }

  // ADMIN / HEAD DOCTOR
  if (room.dailyStatus === "READY_FOR_DISCHARGE") return 0;
  if (room.dailyStatus === "VACANT") return 1;
  if (room.dailyStatus === "READY_FOR_DOCTOR") return 2;
  if (room.dailyStatus === "NEEDS_TEMP") return 3;
  return 4;
}

export function WardWorklistTable({
  rooms,
  activeRole,
  statusFilter,
  searchQuery,
  isBusy,
  onSelectRoom,
  onQuickLogTemp,
  onQuickDischarge,
  onOpenAdmitModal,
}: WardWorklistTableProps) {
  const [quickTemps, setQuickTemps] = useState<Record<number, string>>({});
  const [savingPatientId, setSavingPatientId] = useState<number | null>(null);

  const rows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rooms
      .filter((room) => {
        if (statusFilter === "ACTIVE_FEVER") {
          if (!room.patient?.hasFeverToday) return false;
        } else if (statusFilter === "ELIGIBLE_3_DAYS") {
          if (!room.patient?.eligibleForDischarge) return false;
        } else if (statusFilter !== "ALL") {
          if (room.dailyStatus !== statusFilter) return false;
        } else if (activeRole !== "ADMIN" && !room.patient) {
          // Nurses & Doctors focus on occupied rooms unless explicitly filtering Vacant
          return false;
        }

        if (!q) return true;
        if (
          `room ${room.roomNumber}`.includes(q) ||
          String(room.roomNumber).includes(q)
        ) {
          return true;
        }
        if (room.patient) {
          return (
            room.patient.fullName.toLowerCase().includes(q) ||
            room.patient.mrn.toLowerCase().includes(q)
          );
        }
        return false;
      })
      .sort((a, b) => {
        const diff =
          getRolePriorityScore(a, activeRole) -
          getRolePriorityScore(b, activeRole);
        if (diff !== 0) return diff;
        return a.roomNumber - b.roomNumber;
      });
  }, [rooms, activeRole, statusFilter, searchQuery]);

  async function handleQuickTempSubmit(
    e: React.FormEvent,
    patientId: number
  ) {
    e.preventDefault();
    const raw = quickTemps[patientId];
    const parsed = Number.parseFloat(raw ?? "");
    if (!Number.isFinite(parsed)) return;

    setSavingPatientId(patientId);
    const ok = await onQuickLogTemp(patientId, parsed);
    setSavingPatientId(null);
    if (ok) {
      setQuickTemps((prev) => {
        const next = { ...prev };
        delete next[patientId];
        return next;
      });
    }
  }

  return (
    <section
      aria-label="Clinical worklist table"
      className="rounded-md border border-slate-200 bg-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-800">
            {activeRole === "NURSE"
              ? "Nursing Temperature Worklist"
              : activeRole === "DOCTOR"
              ? "Physician Rounds Queue (Temp-Logged Prioritized)"
              : "Admin Bed & Discharge Queue"}
          </h3>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700">
            {rows.length}
          </span>
        </div>
        {activeRole === "NURSE" && (
          <span className="text-[11px] text-slate-500">
            Tip: Enter temperature inline and press Enter for fast ward rounds
          </span>
        )}
      </div>

      {/* Mobile Card List (< 768px — zero horizontal scroll, touch-friendly controls) */}
      <div className="divide-y divide-slate-200 md:hidden">
        {rows.length === 0 ? (
          <div className="px-4 py-10 text-center text-xs text-slate-500">
            No rooms match the current filter.
          </div>
        ) : (
          rows.map((room) => {
            const p = room.patient;
            return (
              <div key={room.roomNumber} className="space-y-2.5 p-3.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectRoom(room)}
                    className="min-w-0 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold tabular-nums text-slate-900">
                        Rm {String(room.roomNumber).padStart(2, "0")}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {room.wing}
                      </span>
                    </div>
                    {p ? (
                      <>
                        <div className="mt-0.5 font-medium text-slate-900">
                          {p.fullName}
                        </div>
                        <div className="text-[11px] tabular-nums text-slate-500">
                          {p.mrn} &middot; {p.age}
                          {p.sex} &middot; Day {p.daysInFacility}
                        </div>
                      </>
                    ) : (
                      <div className="mt-0.5 text-slate-400">Vacant Bed</div>
                    )}
                  </button>
                  <div className="shrink-0">
                    <StatusBadge room={room} />
                  </div>
                </div>

                {p && (
                  <div className="grid grid-cols-3 gap-2 rounded border border-slate-100 bg-slate-50/80 p-2">
                    <div>
                      <div className="text-[10px] uppercase text-slate-400">
                        Temp
                      </div>
                      <div className="mt-0.5 tabular-nums font-semibold">
                        {p.todayTemp ? (
                          <span
                            className={
                              isFeverTemp(p.todayTemp.tempF)
                                ? "text-red-600"
                                : "text-slate-900"
                            }
                          >
                            {p.todayTemp.tempF.toFixed(1)}°F
                          </span>
                        ) : (
                          <span className="text-amber-700">Pending</span>
                        )}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] uppercase text-slate-400">
                        Streak
                      </div>
                      <div
                        className={`mt-0.5 tabular-nums font-semibold ${
                          p.eligibleForDischarge
                            ? "text-emerald-700"
                            : "text-slate-700"
                        }`}
                      >
                        {Math.min(p.consecutiveFeverFreeDays, 3)}/3
                        {p.eligibleForDischarge ? " OK" : " d"}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] uppercase text-slate-400">
                        Doctor
                      </div>
                      <div className="mt-0.5 font-medium">
                        {p.todayVisit ? (
                          <span className="text-slate-800">Visited</span>
                        ) : p.todayTemp ? (
                          <span className="text-blue-700">Ready</span>
                        ) : (
                          <span className="text-amber-700">Wait</span>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-end">
                  {renderRoleAction({
                    room,
                    activeRole,
                    quickTempValue: p ? quickTemps[p.id] ?? "" : "",
                    isSaving: p ? savingPatientId === p.id : false,
                    isBusy,
                    fullWidth: true,
                    onQuickTempChange: (val) => {
                      if (!p) return;
                      setQuickTemps((prev) => ({ ...prev, [p.id]: val }));
                    },
                    onQuickTempSubmit: (e) => {
                      if (!p) return;
                      void handleQuickTempSubmit(e, p.id);
                    },
                    onSelectRoom: () => onSelectRoom(room),
                    onQuickDischarge: () => {
                      if (!p) return;
                      void onQuickDischarge(p.id);
                    },
                    onOpenAdmitModal: () => onOpenAdmitModal(room.roomNumber),
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Tablet & Desktop Dense Semantic Table (>= 768px) */}
      <div
        tabIndex={0}
        role="region"
        aria-label="Ward patient worklist"
        className="clinical-table-wrapper hidden md:block"
      >
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                Room
              </th>
              <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                Patient
              </th>
              <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                Daily Status
              </th>
              <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                Today&apos;s Temp
              </th>
              <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                Fever-Free Streak
              </th>
              <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                Doctor Round
              </th>
              <th
                scope="col"
                className="border-b border-slate-200 px-3 py-2.5 text-right"
              >
                Role Action
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-4 py-10 text-center text-xs text-slate-500"
                >
                  No rooms match the current filter.
                </td>
              </tr>
            ) : (
              rows.map((room) => {
                const p = room.patient;
                return (
                  <tr
                    key={room.roomNumber}
                    className="transition-colors hover:bg-slate-50/80"
                  >
                    <th
                      scope="row"
                      className="whitespace-nowrap px-3 py-2.5 font-semibold tabular-nums text-slate-900"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectRoom(room)}
                        className="inline-flex items-center gap-1.5 text-left hover:underline"
                      >
                        <span>Rm {String(room.roomNumber).padStart(2, "0")}</span>
                        <span className="text-[10px] font-normal text-slate-400">
                          {room.wing}
                        </span>
                      </button>
                    </th>

                    <td className="px-3 py-2.5">
                      {p ? (
                        <button
                          type="button"
                          onClick={() => onSelectRoom(room)}
                          className="text-left hover:underline"
                        >
                          <div className="font-medium text-slate-900">
                            {p.fullName}
                          </div>
                          <div className="text-[11px] tabular-nums text-slate-500">
                            {p.mrn} &middot; {p.age}
                            {p.sex} &middot; Day {p.daysInFacility} of stay
                          </div>
                        </button>
                      ) : (
                        <span className="text-slate-400">Vacant Bed</span>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-3 py-2.5">
                      <StatusBadge room={room} />
                    </td>

                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                      {!p ? (
                        <span className="text-slate-400">—</span>
                      ) : p.todayTemp ? (
                        <div>
                          <span
                            className={`font-semibold ${
                              isFeverTemp(p.todayTemp.tempF)
                                ? "text-red-600"
                                : "text-slate-900"
                            }`}
                          >
                            {p.todayTemp.tempF.toFixed(1)}°F
                          </span>
                          <div className="text-[10px] text-slate-400">
                            {formatClockTime(p.todayTemp.recordedAt)}
                          </div>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700">
                          <Clock className="h-3 w-3" />
                          Not logged
                        </span>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-3 py-2.5">
                      {!p ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <div className="flex items-center gap-2">
                          <div className="flex w-14 gap-1">
                            {[1, 2, 3].map((step) => (
                              <span
                                key={step}
                                className={`h-1.5 flex-1 rounded-xs ${
                                  p.consecutiveFeverFreeDays >= step
                                    ? "bg-emerald-600"
                                    : "bg-slate-200"
                                }`}
                              />
                            ))}
                          </div>
                          <span
                            className={`text-[11px] font-semibold tabular-nums ${
                              p.eligibleForDischarge
                                ? "text-emerald-700"
                                : "text-slate-600"
                            }`}
                          >
                            {Math.min(p.consecutiveFeverFreeDays, 3)}/3
                            {p.eligibleForDischarge ? " Eligible" : " days"}
                          </span>
                        </div>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-3 py-2.5">
                      {!p ? (
                        <span className="text-slate-400">—</span>
                      ) : p.todayVisit ? (
                        <div className="text-slate-700">
                          <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                            <Check className="h-3 w-3 text-emerald-600" />
                            Visited
                          </span>
                          <div className="text-[10px] tabular-nums text-slate-400">
                            {formatClockTime(p.todayVisit.visitedAt)}
                          </div>
                        </div>
                      ) : p.todayTemp ? (
                        <span className="font-medium text-blue-700">
                          Ready for visit
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700">
                          <AlertTriangle className="h-3 w-3" />
                          Wait for Nurse
                        </span>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      {renderRoleAction({
                        room,
                        activeRole,
                        quickTempValue: p ? quickTemps[p.id] ?? "" : "",
                        isSaving: p ? savingPatientId === p.id : false,
                        isBusy,
                        onQuickTempChange: (val) => {
                          if (!p) return;
                          setQuickTemps((prev) => ({ ...prev, [p.id]: val }));
                        },
                        onQuickTempSubmit: (e) => {
                          if (!p) return;
                          void handleQuickTempSubmit(e, p.id);
                        },
                        onSelectRoom: () => onSelectRoom(room),
                        onQuickDischarge: () => {
                          if (!p) return;
                          void onQuickDischarge(p.id);
                        },
                        onOpenAdmitModal: () =>
                          onOpenAdmitModal(room.roomNumber),
                      })}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function StatusBadge({ room }: { room: RoomViewDTO }) {
  const p = room.patient;
  switch (room.dailyStatus) {
    case "VACANT":
      return (
        <span className="inline-flex items-center rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">
          Vacant
        </span>
      );
    case "READY_FOR_DISCHARGE":
      return (
        <span className="inline-flex items-center rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
          Ready for Discharge
        </span>
      );
    case "NEEDS_TEMP":
      return (
        <span className="inline-flex items-center rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
          Needs Temp
        </span>
      );
    case "READY_FOR_DOCTOR":
      return (
        <span
          className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold ${
            p?.hasFeverToday
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-blue-200 bg-blue-50 text-blue-700"
          }`}
        >
          {p?.hasFeverToday ? "Fever · Ready for MD" : "Ready for Doctor"}
        </span>
      );
    case "VISITED_TODAY":
      return (
        <span className="inline-flex items-center rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
          Visited Today
        </span>
      );
  }
}

function renderRoleAction(opts: {
  room: RoomViewDTO;
  activeRole: UserRole;
  quickTempValue: string;
  isSaving: boolean;
  isBusy: boolean;
  fullWidth?: boolean;
  onQuickTempChange: (v: string) => void;
  onQuickTempSubmit: (e: React.FormEvent) => void;
  onSelectRoom: () => void;
  onQuickDischarge: () => void;
  onOpenAdmitModal: () => void;
}) {
  const { room, activeRole, isBusy, fullWidth } = opts;
  const p = room.patient;

  if (!p) {
    if (activeRole === "ADMIN") {
      return (
        <button
          type="button"
          onClick={opts.onOpenAdmitModal}
          className={`inline-flex items-center justify-center gap-1 rounded border border-slate-900 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800 sm:py-1 ${
            fullWidth ? "w-full" : ""
          }`}
        >
          <UserPlus className="h-3 w-3" />
          Admit Here
        </button>
      );
    }
    return <span className="text-[11px] text-slate-400">No patient</span>;
  }

  if (activeRole === "NURSE") {
    if (p.todayTemp) {
      return (
        <button
          type="button"
          disabled
          className={`inline-flex cursor-not-allowed items-center justify-center gap-1 rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium tabular-nums text-slate-500 sm:py-1 ${
            fullWidth ? "w-full" : ""
          }`}
        >
          <CheckCircle2 className="h-3 w-3 text-emerald-600" />
          Logged at {formatClockTime(p.todayTemp.recordedAt)}
        </button>
      );
    }

    return (
      <form
        onSubmit={opts.onQuickTempSubmit}
        className={`inline-flex items-center justify-end gap-1.5 ${
          fullWidth ? "w-full" : ""
        }`}
      >
        <input
          type="number"
          inputMode="decimal"
          step="0.1"
          min="93.0"
          max="108.0"
          placeholder="98.4°F"
          aria-label={`Log temperature in Fahrenheit for Room ${room.roomNumber}`}
          value={opts.quickTempValue}
          onChange={(e) => opts.onQuickTempChange(e.target.value)}
          className={`${
            fullWidth ? "flex-1 py-1.5" : "w-18 py-1"
          } rounded border border-slate-300 bg-white px-2 text-right text-xs tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none`}
        />
        <button
          type="submit"
          disabled={opts.isSaving || isBusy || !opts.quickTempValue}
          className={`inline-flex shrink-0 items-center justify-center gap-1 rounded border border-slate-900 bg-slate-900 px-3 text-[11px] font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 ${
            fullWidth ? "py-1.5" : "py-1"
          }`}
        >
          <Thermometer className="h-3 w-3" />
          {opts.isSaving ? "Saving" : "Log Temp"}
        </button>
      </form>
    );
  }

  if (activeRole === "DOCTOR") {
    return (
      <button
        type="button"
        onClick={opts.onSelectRoom}
        className={`inline-flex items-center justify-center gap-1 rounded border px-2.5 text-[11px] font-medium ${
          fullWidth ? "w-full py-1.5" : "py-1"
        } ${
          p.status === "DISCHARGE_APPROVED"
            ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
            : p.todayTemp && !p.todayVisit
            ? "border-slate-900 bg-slate-900 text-white hover:bg-slate-800"
            : !p.todayTemp
            ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
        }`}
      >
        <Stethoscope className="h-3 w-3" />
        {p.status === "DISCHARGE_APPROVED"
          ? "Approved"
          : p.todayTemp && !p.todayVisit
          ? "Review & Visit"
          : !p.todayTemp
          ? "No Temp Yet"
          : "View Chart"}
      </button>
    );
  }

  // ADMIN / HEAD DOCTOR
  if (p.status === "DISCHARGE_APPROVED") {
    return (
      <button
        type="button"
        disabled={isBusy}
        onClick={opts.onQuickDischarge}
        className={`inline-flex items-center justify-center gap-1 rounded border border-emerald-700 bg-emerald-600 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 ${
          fullWidth ? "w-full py-1.5" : "py-1"
        }`}
      >
        <CheckCircle2 className="h-3 w-3" />
        Complete Discharge
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={opts.onSelectRoom}
      className={`inline-flex items-center justify-center gap-1 rounded border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 ${
        fullWidth ? "w-full py-1.5" : "py-1"
      }`}
    >
      Inspect
    </button>
  );
}
