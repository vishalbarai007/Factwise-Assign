"use client";

import { useMemo } from "react";
import {
  type RoomDailyStatus,
  type RoomViewDTO,
  type UserRole,
  type WingName,
} from "@/lib/clinical";

export type RoomFilterKey =
  | "ALL"
  | RoomDailyStatus
  | "ACTIVE_FEVER"
  | "ELIGIBLE_3_DAYS";

interface WardFloorGridProps {
  rooms: RoomViewDTO[];
  activeRole: UserRole;
  statusFilter: RoomFilterKey;
  searchQuery: string;
  selectedRoomNumber: number | null;
  onSelectRoom: (room: RoomViewDTO) => void;
}

const WINGS: Array<{ name: WingName; range: string }> = [
  { name: "Ward A", range: "Rooms 01–25" },
  { name: "Ward B", range: "Rooms 26–50" },
  { name: "Ward C", range: "Rooms 51–74" },
];

function getRoomStyle(room: RoomViewDTO): {
  card: string;
  bar: string;
  label: string;
} {
  switch (room.dailyStatus) {
    case "VACANT":
      return {
        card: "border-dashed border-slate-300 bg-slate-50/80 hover:border-slate-400 hover:bg-white",
        bar: "bg-slate-300",
        label: "Vacant",
      };
    case "READY_FOR_DISCHARGE":
      return {
        card: "border-emerald-300 bg-emerald-50/70 hover:border-emerald-500 hover:bg-emerald-50",
        bar: "bg-emerald-600",
        label: "Discharge Ready",
      };
    case "NEEDS_TEMP":
      return {
        card: "border-amber-300 bg-amber-50/60 hover:border-amber-500 hover:bg-amber-50",
        bar: "bg-amber-500",
        label: "Needs Temp",
      };
    case "READY_FOR_DOCTOR":
      return {
        card: room.patient?.hasFeverToday
          ? "border-red-300 bg-red-50/40 hover:border-red-500 hover:bg-red-50/70"
          : "border-blue-200 bg-blue-50/50 hover:border-blue-400 hover:bg-blue-50",
        bar: room.patient?.hasFeverToday ? "bg-red-600" : "bg-blue-600",
        label: "Ready for Doctor",
      };
    case "VISITED_TODAY":
      return {
        card: "border-slate-200 bg-white hover:border-slate-400",
        bar: room.patient?.hasFeverToday ? "bg-red-500" : "bg-slate-400",
        label: "Visited Today",
      };
  }
}

function matchesFilter(
  room: RoomViewDTO,
  filter: RoomFilterKey,
  searchQuery: string
): boolean {
  if (filter === "ACTIVE_FEVER") {
    if (!room.patient?.hasFeverToday) return false;
  } else if (filter === "ELIGIBLE_3_DAYS") {
    if (!room.patient?.eligibleForDischarge) return false;
  } else if (filter !== "ALL") {
    if (room.dailyStatus !== filter) return false;
  }

  const q = searchQuery.trim().toLowerCase();
  if (!q) return true;
  if (`room ${room.roomNumber}`.includes(q) || String(room.roomNumber).includes(q)) {
    return true;
  }
  if (room.patient) {
    return (
      room.patient.fullName.toLowerCase().includes(q) ||
      room.patient.mrn.toLowerCase().includes(q)
    );
  }
  return false;
}

function isPrimaryForRole(room: RoomViewDTO, role: UserRole): boolean {
  if (role === "NURSE") return room.dailyStatus === "NEEDS_TEMP";
  if (role === "DOCTOR") return room.dailyStatus === "READY_FOR_DOCTOR";
  return (
    room.dailyStatus === "READY_FOR_DISCHARGE" || room.dailyStatus === "VACANT"
  );
}

export function WardFloorGrid({
  rooms,
  activeRole,
  statusFilter,
  searchQuery,
  selectedRoomNumber,
  onSelectRoom,
}: WardFloorGridProps) {
  const roomsByWing = useMemo(() => {
    const map = new Map<WingName, RoomViewDTO[]>();
    for (const w of WINGS) map.set(w.name, []);
    for (const r of rooms) {
      map.get(r.wing)?.push(r);
    }
    return map;
  }, [rooms]);

  return (
    <div className="space-y-4">
      {/* Compact Clinical Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="font-semibold text-slate-800">Floor Map Status:</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" />
            Needs Temp
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" />
            Ready for Doctor
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-red-600" />
            Fever &ge;99.5°F
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-slate-400" />
            Visited Today
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" />
            Ready for Discharge
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs border border-dashed border-slate-400 bg-slate-100" />
            Vacant
          </span>
        </div>
        <span className="text-[11px] text-slate-500">
          Click any room to open clinical drawer
        </span>
      </div>

      {/* 3 Wings -> 74 Rooms */}
      <div className="space-y-4">
        {WINGS.map((wing) => {
          const wingRooms = roomsByWing.get(wing.name) ?? [];
          const occupied = wingRooms.filter((r) => r.patient !== null).length;

          return (
            <section
              key={wing.name}
              aria-label={`${wing.name} floor grid`}
              className="rounded-md border border-slate-200 bg-white p-3 sm:p-4"
            >
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-baseline gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-800">
                    {wing.name}
                  </h3>
                  <span className="text-xs text-slate-400">{wing.range}</span>
                </div>
                <span className="text-xs font-medium tabular-nums text-slate-500">
                  {occupied}/{wingRooms.length} Occupied
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 min-[420px]:grid-cols-4 sm:grid-cols-5 md:grid-cols-8 lg:grid-cols-10 xl:grid-cols-13">
                {wingRooms.map((room) => {
                  const style = getRoomStyle(room);
                  const visible = matchesFilter(room, statusFilter, searchQuery);
                  const isSelected = selectedRoomNumber === room.roomNumber;
                  const roleRelevant = isPrimaryForRole(room, activeRole);
                  const p = room.patient;

                  const tempText = p
                    ? p.todayTemp
                      ? `${p.todayTemp.tempF.toFixed(1)}°`
                      : "Pending"
                    : "Open";

                  return (
                    <button
                      key={room.roomNumber}
                      type="button"
                      onClick={() => onSelectRoom(room)}
                      title={
                        p
                          ? `Room ${room.roomNumber} • ${p.fullName} • ${style.label} • Streak ${p.consecutiveFeverFreeDays}/3`
                          : `Room ${room.roomNumber} • Vacant`
                      }
                      className={`group relative flex flex-col justify-between rounded border px-2 py-1.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
                        style.card
                      } ${
                        isSelected
                          ? "ring-2 ring-slate-900 ring-offset-1"
                          : ""
                      } ${
                        !visible
                          ? "opacity-20"
                          : statusFilter === "ALL" &&
                            !searchQuery.trim() &&
                            !roleRelevant
                          ? "opacity-75 hover:opacity-100"
                          : "opacity-100"
                      }`}
                    >
                      {/* Top accent bar */}
                      <span
                        className={`mb-1 block h-1 w-full rounded-xs ${style.bar}`}
                      />

                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-semibold tabular-nums text-slate-900">
                          {String(room.roomNumber).padStart(2, "0")}
                        </span>
                        {p?.eligibleForDischarge &&
                          p.status !== "DISCHARGE_APPROVED" && (
                            <span
                              className="rounded-xs bg-emerald-600 px-1 py-px text-[9px] font-bold tabular-nums text-white"
                              title="3/3 fever-free days — eligible for Doctor discharge approval"
                            >
                              3/3
                            </span>
                          )}
                        {p?.status === "DISCHARGE_APPROVED" && (
                          <span
                            className="rounded-xs bg-emerald-700 px-1 py-px text-[9px] font-bold text-white"
                            title="Approved by Doctor — ready for Admin discharge"
                          >
                            OK
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex items-center justify-between gap-1">
                        <span
                          className={`truncate text-[11px] font-medium tabular-nums ${
                            !p
                              ? "text-slate-400"
                              : p.hasFeverToday
                              ? "font-semibold text-red-700"
                              : p.todayTemp
                              ? "text-slate-700"
                              : "text-amber-700"
                          }`}
                        >
                          {tempText}
                        </span>
                      </div>

                      {/* 3-day fever-free micro-pips */}
                      {p && (
                        <div
                          className="mt-1 flex items-center gap-0.5"
                          aria-label={`${p.consecutiveFeverFreeDays} of 3 fever-free days`}
                        >
                          {[1, 2, 3].map((step) => (
                            <span
                              key={step}
                              className={`h-1 flex-1 rounded-xs ${
                                p.consecutiveFeverFreeDays >= step
                                  ? "bg-emerald-500"
                                  : "bg-slate-200"
                              }`}
                            />
                          ))}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
