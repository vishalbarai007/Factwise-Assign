"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Lock,
  Skull,
  Stethoscope,
  Thermometer,
  UserPlus,
  X,
} from "lucide-react";
import {
  CRITICAL_FEVER_F,
  FEVER_FREE_DAYS_REQUIRED,
  FEVER_THRESHOLD_F,
  formatClockTime,
  formatShortSimDate,
  isFeverTemp,
  validateTemperature,
  type DoctorDecision,
  type RoomViewDTO,
  type UserRole,
} from "@/lib/clinical";
import { TempSparkline } from "./TempSparkline";

interface PatientDrawerProps {
  room: RoomViewDTO | null;
  currentSimDay: number;
  activeRole: UserRole;
  isBusy: boolean;
  onClose: () => void;
  onSignOutToSwitch: () => void;
  onLogTemp: (
    patientId: number,
    tempF: number,
    notes?: string
  ) => Promise<boolean>;
  onRecordVisit: (
    patientId: number,
    treatmentNotes: string,
    decision: DoctorDecision
  ) => Promise<boolean>;
  onCompleteDischarge: (patientId: number) => Promise<boolean>;
  onOpenAdmitModal: (roomNumber: number) => void;
}

export function PatientDrawer({
  room,
  currentSimDay,
  activeRole,
  isBusy,
  onClose,
  onSignOutToSwitch,
  onLogTemp,
  onRecordVisit,
  onCompleteDischarge,
  onOpenAdmitModal,
}: PatientDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [tempInput, setTempInput] = useState("");
  const [tempNote, setTempNote] = useState("");
  const [treatmentNotes, setTreatmentNotes] = useState("");
  const [confirmDeceased, setConfirmDeceased] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // Sync native <dialog> open/close via showModal()
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (room) {
      if (!dialog.open) {
        dialog.showModal();
      }
      setTempInput("");
      setTempNote("");
      setTreatmentNotes(
        room.patient?.todayVisit?.treatmentNotes ??
          (room.patient?.eligibleForDischarge
            ? "Completed 3 consecutive fever-free days. Clinically stable and cleared for discharge."
            : room.patient?.hasFeverToday
            ? "Active fever noted. Continue antipyretics, oral/IV hydration, and daily monitoring."
            : "Afebrile today. Continue supportive quarantine protocol and monitor daily temperature.")
      );
      setConfirmDeceased(false);
      setLocalError(null);
    } else if (dialog.open) {
      dialog.close();
    }
  }, [room]);

  // Fallback click-outside dismissal where closedby="any" is unsupported (Safari)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ("closedBy" in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
    };

    dialog.addEventListener("pointerdown", onDown);
    dialog.addEventListener("pointerup", onUp);
    return () => {
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
    };
  }, []);

  const patient = room?.patient ?? null;
  const parsedTemp = Number.parseFloat(tempInput);
  const tempValidation =
    tempInput.trim().length > 0 ? validateTemperature(parsedTemp) : null;

  async function handleTempSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!patient) return;
    const check = validateTemperature(parsedTemp);
    if (!check.valid) {
      setLocalError(check.error ?? "Invalid temperature.");
      return;
    }
    setLocalError(null);
    const ok = await onLogTemp(patient.id, parsedTemp, tempNote);
    if (ok) {
      setTempInput("");
      setTempNote("");
    }
  }

  async function handleDoctorAction(decision: DoctorDecision) {
    if (!patient) return;
    const notes =
      treatmentNotes.trim() ||
      (decision === "APPROVED_DISCHARGE"
        ? "3 full consecutive fever-free days verified. Approved for Admin discharge."
        : decision === "MARKED_DECEASED"
        ? "Patient expired despite escalation of supportive therapy."
        : "Daily physician review completed.");

    setLocalError(null);
    const ok = await onRecordVisit(patient.id, notes, decision);
    if (ok && decision === "MARKED_DECEASED") {
      setConfirmDeceased(false);
      onClose();
    }
  }

  async function handleAdminDischarge() {
    if (!patient) return;
    const ok = await onCompleteDischarge(patient.id);
    if (ok) onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      className="drawer-dialog"
      aria-labelledby="drawer-patient-title"
      onClose={onClose}
      {...({ closedby: "any" } as Record<string, string>)}
    >
      {room && (
        <div className="flex h-full flex-col border-l border-slate-200 bg-white">
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-5 sm:py-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded border border-slate-300 bg-slate-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-800">
                  Room {String(room.roomNumber).padStart(2, "0")}
                </span>
                <span className="text-xs text-slate-500">{room.wing}</span>
                {patient?.status === "DISCHARGE_APPROVED" && (
                  <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                    Discharge Approved
                  </span>
                )}
              </div>
              <h1
                id="drawer-patient-title"
                className="mt-1.5 text-base font-semibold text-slate-900"
              >
                {patient ? patient.fullName : `Room ${room.roomNumber} — Vacant`}
              </h1>
              {patient ? (
                <p className="mt-0.5 text-xs tabular-nums text-slate-500">
                  {patient.mrn} &middot; {patient.age} yrs, {patient.sex} &middot;
                  Admitted {formatShortSimDate(patient.admittedDay)} ({patient.daysInFacility}{" "}
                  {patient.daysInFacility === 1 ? "day" : "days"} in ward)
                </p>
              ) : (
                <p className="mt-0.5 text-xs text-slate-500">
                  Sanitized and available for immediate admission
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Close patient drawer"
              className="rounded border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Scrollable Clinical Body */}
          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3.5 sm:space-y-5 sm:px-5 sm:py-4">
            {!patient ? (
              <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
                <p className="text-sm font-medium text-slate-800">
                  Room {String(room.roomNumber).padStart(2, "0")} is currently vacant.
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Only Admin / Head Doctor staff can admit a new patient into an open room.
                </p>
                {activeRole === "ADMIN" ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAdmitModal(room.roomNumber);
                    }}
                    className="mt-4 inline-flex items-center gap-1.5 rounded border border-slate-900 bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Admit Patient to Room {String(room.roomNumber).padStart(2, "0")}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onSignOutToSwitch}
                    className="mt-4 inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Sign Out &amp; Login as Admin to Admit
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* 3-Day Fever-Free Criterion Card */}
                <div
                  className={`rounded-md border p-3.5 ${
                    patient.eligibleForDischarge
                      ? "border-emerald-200 bg-emerald-50/70"
                      : patient.hasFeverToday
                      ? "border-red-200 bg-red-50/60"
                      : "border-slate-200 bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      3-Day Fever-Free Discharge Criterion (&lt;
                      {FEVER_THRESHOLD_F.toFixed(1)}°F)
                    </span>
                    <span
                      className={`text-xs font-bold tabular-nums ${
                        patient.eligibleForDischarge
                          ? "text-emerald-700"
                          : patient.hasFeverToday
                          ? "text-red-700"
                          : "text-slate-700"
                      }`}
                    >
                      {Math.min(patient.consecutiveFeverFreeDays, 3)} /{" "}
                      {FEVER_FREE_DAYS_REQUIRED} Days
                    </span>
                  </div>

                  <div className="mt-2.5 grid grid-cols-3 gap-2">
                    {[currentSimDay - 2, currentSimDay - 1, currentSimDay].map(
                      (dayNum) => {
                        const reading = patient.temperatureHistory.find(
                          (t) => t.simDay === dayNum
                        );
                        const isToday = dayNum === currentSimDay;
                        const febrile = reading
                          ? isFeverTemp(reading.tempF)
                          : false;

                        return (
                          <div
                            key={dayNum}
                            className={`rounded border px-1.5 py-2 text-center sm:px-2.5 ${
                              !reading
                                ? "border-amber-200 bg-white"
                                : febrile
                                ? "border-red-200 bg-red-50"
                                : "border-emerald-200 bg-white"
                            }`}
                          >
                            <div className="text-[10px] font-medium uppercase text-slate-500 tabular-nums">
                              {formatShortSimDate(dayNum)}
                              {isToday && (
                                <span className="ml-1 text-slate-800">· Now</span>
                              )}
                            </div>
                            <div
                              className={`mt-0.5 text-sm font-semibold tabular-nums ${
                                !reading
                                  ? "text-amber-700"
                                  : febrile
                                  ? "text-red-600"
                                  : "text-emerald-700"
                              }`}
                            >
                              {reading ? `${reading.tempF.toFixed(1)}°F` : "Pending"}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {!reading
                                ? "Not measured"
                                : febrile
                                ? "Fever"
                                : "Normal"}
                            </div>
                          </div>
                        );
                      }
                    )}
                  </div>

                  <p className="mt-2 text-[11px] text-slate-600">
                    {patient.status === "DISCHARGE_APPROVED"
                      ? "Doctor has approved discharge. Ready for Admin desk sign-off."
                      : patient.eligibleForDischarge
                      ? "Patient meets the 3-day no-fever cure criterion and is ready for Doctor discharge approval."
                      : patient.hasFeverToday
                      ? "Active fever resets the consecutive fever-free counter to 0/3."
                      : !patient.todayTemp && patient.consecutiveFeverFreeDays === 2
                      ? "2 consecutive afebrile days complete — a normal reading today (<99.5°F) will qualify this patient for discharge."
                      : "Continue daily nurse temperature checks to build a 3-day afebrile streak."}
                  </p>
                </div>

                {/* Trend Sparkline */}
                <TempSparkline logs={patient.temperatureHistory} />

                {/* Local error feedback */}
                {localError && (
                  <div
                    role="alert"
                    className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                  >
                    {localError}
                  </div>
                )}

                {/* Role-Scoped Action Section */}
                <section className="rounded-md border border-slate-200 bg-white p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-800">
                      {activeRole === "NURSE"
                        ? "Nurse Action · Daily Temperature"
                        : activeRole === "DOCTOR"
                        ? "Doctor Action · Clinical Round & Decision"
                        : "Admin / Head Doctor Action · Discharge"}
                    </h2>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                      {activeRole} VIEW
                    </span>
                  </div>

                  {/* NURSE ACTION */}
                  {activeRole === "NURSE" && (
                    <div>
                      {patient.todayTemp ? (
                        <div className="rounded border border-slate-200 bg-slate-50 p-3">
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                              Logged at {formatClockTime(patient.todayTemp.recordedAt)}
                            </span>
                            <span
                              className={`text-sm font-bold tabular-nums ${
                                isFeverTemp(patient.todayTemp.tempF)
                                  ? "text-red-600"
                                  : "text-emerald-700"
                              }`}
                            >
                              {patient.todayTemp.tempF.toFixed(1)}°F
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-500">
                            Recorded by {patient.todayTemp.nurseName}. Duplicate
                            same-day readings are locked to prevent journal errors.
                          </p>
                          <button
                            type="button"
                            disabled
                            className="mt-3 inline-flex w-full cursor-not-allowed items-center justify-center gap-1.5 rounded border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-medium text-slate-500"
                          >
                            <Lock className="h-3.5 w-3.5" />
                            Log Temp Disabled — Already Recorded Today
                          </button>
                        </div>
                      ) : (
                        <form onSubmit={handleTempSubmit} className="space-y-3">
                          <div>
                            <label
                              htmlFor="drawer-temp-input"
                              className="block text-xs font-medium text-slate-700"
                            >
                              Today&apos;s Temperature (°F) — {formatShortSimDate(currentSimDay)}
                            </label>
                            <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                              <input
                                id="drawer-temp-input"
                                type="number"
                                inputMode="decimal"
                                step="0.1"
                                min="93.0"
                                max="108.0"
                                required
                                autoFocus
                                placeholder="e.g. 98.4"
                                value={tempInput}
                                onChange={(e) => setTempInput(e.target.value)}
                                className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm font-medium tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none"
                              />
                              <button
                                type="submit"
                                disabled={isBusy || !tempInput.trim()}
                                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded border border-slate-900 bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 sm:py-2"
                              >
                                <Thermometer className="h-3.5 w-3.5" />
                                Log Temp
                              </button>
                            </div>
                            {/* Quick clinical preset buttons */}
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] text-slate-500">
                                Quick fill:
                              </span>
                              {[
                                { label: "98.2° Normal", val: "98.2" },
                                { label: "98.6° Normal", val: "98.6" },
                                { label: "100.8° Fever", val: "100.8" },
                                { label: "103.2° Critical", val: "103.2" },
                              ].map((preset) => (
                                <button
                                  key={preset.val}
                                  type="button"
                                  onClick={() => setTempInput(preset.val)}
                                  className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-700 hover:border-slate-400 hover:bg-white"
                                >
                                  {preset.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {tempValidation?.error && (
                            <p className="text-xs font-medium text-red-600">
                              {tempValidation.error}
                            </p>
                          )}
                          {tempValidation?.warning && (
                            <div className="flex items-start gap-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
                              <span>
                                High-acuity alert (&ge;{CRITICAL_FEVER_F.toFixed(1)}°F):{" "}
                                {tempValidation.warning}
                              </span>
                            </div>
                          )}

                          <div>
                            <label
                              htmlFor="drawer-temp-note"
                              className="block text-xs font-medium text-slate-700"
                            >
                              Nursing Observation (optional)
                            </label>
                            <input
                              id="drawer-temp-note"
                              type="text"
                              placeholder="e.g. Resting comfortably, oral fluids tolerated"
                              value={tempNote}
                              onChange={(e) => setTempNote(e.target.value)}
                              className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                            />
                          </div>
                        </form>
                      )}
                    </div>
                  )}

                  {/* DOCTOR ACTION */}
                  {activeRole === "DOCTOR" && (
                    <div className="space-y-3">
                      {!patient.todayTemp ? (
                        <div className="rounded border border-amber-300 bg-amber-50 p-3.5">
                          <div className="flex items-start gap-2.5">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                            <div>
                              <p className="text-xs font-semibold text-amber-900">
                                Today&apos;s temperature not yet recorded by Nurse.
                              </p>
                              <p className="mt-1 text-[11px] text-amber-800">
                                To prevent wasted doctor rounds, routine visits and
                                discharge sign-offs are locked until a Nurse logs{" "}
                                {formatShortSimDate(currentSimDay)}&apos;s temperature reading.
                              </p>
                              <button
                                type="button"
                                onClick={onSignOutToSwitch}
                                className="mt-2.5 inline-flex items-center gap-1.5 rounded border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                              >
                                <Thermometer className="h-3 w-3" />
                                Switch Account (Login as Nurse)
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div>
                            <label
                              htmlFor="drawer-treatment-notes"
                              className="block text-xs font-medium text-slate-700"
                            >
                              Physician Treatment Notes ({formatShortSimDate(currentSimDay)})
                            </label>
                            <textarea
                              id="drawer-treatment-notes"
                              rows={3}
                              value={treatmentNotes}
                              onChange={(e) => setTreatmentNotes(e.target.value)}
                              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                            />
                          </div>

                          <div className="grid gap-2 sm:grid-cols-2">
                            <button
                              type="button"
                              disabled={
                                isBusy || patient.status === "DISCHARGE_APPROVED"
                              }
                              onClick={() => handleDoctorAction("CONTINUE_CARE")}
                              className="inline-flex items-center justify-center gap-1.5 rounded border border-slate-900 bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              <Stethoscope className="h-3.5 w-3.5" />
                              {patient.todayVisit
                                ? "Update Today's Visit"
                                : "Complete Doctor Visit"}
                            </button>

                            <button
                              type="button"
                              disabled={
                                isBusy ||
                                !patient.eligibleForDischarge ||
                                patient.status === "DISCHARGE_APPROVED"
                              }
                              onClick={() =>
                                handleDoctorAction("APPROVED_DISCHARGE")
                              }
                              title={
                                patient.eligibleForDischarge
                                  ? "Notify Admin desk to discharge cured patient"
                                  : `Locked: requires 3 consecutive fever-free days (${patient.consecutiveFeverFreeDays}/3)`
                              }
                              className="inline-flex items-center justify-center gap-1.5 rounded border border-emerald-700 bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
                            >
                              <ClipboardCheck className="h-3.5 w-3.5" />
                              {patient.status === "DISCHARGE_APPROVED"
                                ? "Discharge Approved"
                                : "Approve Discharge"}
                            </button>
                          </div>

                          {!patient.eligibleForDischarge && (
                            <p className="text-[11px] text-slate-500">
                              <Lock className="mr-1 inline h-3 w-3" />
                              Approve Discharge unlocks automatically at 3/3
                              consecutive fever-free days (currently{" "}
                              <span className="font-semibold tabular-nums">
                                {patient.consecutiveFeverFreeDays}/3
                              </span>
                              ).
                            </p>
                          )}
                        </>
                      )}

                      {/* Clinical Mortality Outcome (Emergency / End-of-Care) */}
                      <div className="border-t border-slate-200 pt-3">
                        {!confirmDeceased ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeceased(true)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 hover:text-red-800"
                          >
                            <Skull className="h-3.5 w-3.5" />
                            Record Mortality Outcome (Mark Deceased)
                          </button>
                        ) : (
                          <div className="rounded border border-red-200 bg-red-50 p-3">
                            <p className="text-xs font-semibold text-red-900">
                              Confirm Mortality Outcome for {patient.fullName}?
                            </p>
                            <p className="mt-1 text-[11px] text-red-800">
                              This immediately vacates Room{" "}
                              {String(room.roomNumber).padStart(2, "0")} and
                              updates the facility Mortality Rate against the 15%
                              benchmark.
                            </p>
                            <div className="mt-2.5 flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmDeceased(false)}
                                className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  handleDoctorAction("MARKED_DECEASED")
                                }
                                className="rounded border border-red-700 bg-red-600 px-3 py-1 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                              >
                                Confirm Deceased
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* ADMIN / HEAD DOCTOR ACTION */}
                  {activeRole === "ADMIN" && (
                    <div className="space-y-3">
                      {patient.status === "DISCHARGE_APPROVED" ? (
                        <div className="rounded border border-emerald-200 bg-emerald-50 p-3.5">
                          <p className="text-xs font-semibold text-emerald-900">
                            Doctor Clearance Confirmed (
                            {formatShortSimDate(
                              patient.dischargeApprovedDay ?? currentSimDay
                            )}
                            )
                          </p>
                          <p className="mt-1 text-[11px] text-emerald-800">
                            Completing discharge updates the facility Success Rate
                            and releases Room{" "}
                            {String(room.roomNumber).padStart(2, "0")} for a new
                            patient admission.
                          </p>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={handleAdminDischarge}
                            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded border border-emerald-700 bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Complete Discharge &amp; Vacate Room{" "}
                            {String(room.roomNumber).padStart(2, "0")}
                          </button>
                        </div>
                      ) : (
                        <div className="rounded border border-slate-200 bg-slate-50 p-3.5">
                          <p className="text-xs font-medium text-slate-800">
                            Not yet cleared for discharge by Physician.
                          </p>
                          <p className="mt-1 text-[11px] text-slate-500">
                            Admin staff can only complete discharge after a Doctor
                            verifies 3 consecutive fever-free days and clicks{" "}
                            <span className="font-medium text-slate-700">
                              Approve Discharge
                            </span>
                            .
                          </p>
                          <button
                            type="button"
                            disabled
                            className="mt-3 inline-flex w-full cursor-not-allowed items-center justify-center gap-1.5 rounded border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-medium text-slate-400"
                          >
                            <Lock className="h-3.5 w-3.5" />
                            Complete Discharge (Requires Doctor Approval)
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* Historical Logs */}
                <div className="grid gap-4">
                  <section>
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Temperature Log ({patient.temperatureHistory.length})
                    </h3>
                    <div className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white">
                      {patient.temperatureHistory.length === 0 ? (
                        <p className="px-3 py-3 text-xs text-slate-500">
                          No temperature readings logged yet.
                        </p>
                      ) : (
                        [...patient.temperatureHistory]
                          .reverse()
                          .map((log) => (
                            <div
                              key={log.id}
                              className="flex items-start justify-between gap-3 px-3 py-2 text-xs"
                            >
                              <div>
                                <div className="font-medium text-slate-900">
                                  {formatShortSimDate(log.simDay)} &middot; {log.nurseName}
                                </div>
                                {log.notes && (
                                  <p className="mt-0.5 text-[11px] text-slate-500">
                                    {log.notes}
                                  </p>
                                )}
                              </div>
                              <div className="text-right tabular-nums">
                                <span
                                  className={`font-semibold ${
                                    isFeverTemp(log.tempF)
                                      ? "text-red-600"
                                      : "text-emerald-700"
                                  }`}
                                >
                                  {log.tempF.toFixed(1)}°F
                                </span>
                                <div className="text-[10px] text-slate-400">
                                  <Clock className="mr-0.5 inline h-2.5 w-2.5" />
                                  {formatClockTime(log.recordedAt)}
                                </div>
                              </div>
                            </div>
                          ))
                      )}
                    </div>
                  </section>

                  <section>
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Physician Visits &amp; Treatment Notes (
                      {patient.visitHistory.length})
                    </h3>
                    <div className="divide-y divide-slate-100 rounded-md border border-slate-200 bg-white">
                      {patient.visitHistory.length === 0 ? (
                        <p className="px-3 py-3 text-xs text-slate-500">
                          No physician visits recorded yet.
                        </p>
                      ) : (
                        patient.visitHistory.map((visit) => (
                          <div key={visit.id} className="px-3 py-2.5 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900">
                                {formatShortSimDate(visit.simDay)} &middot; {visit.doctorName}
                              </span>
                              <span className="text-[10px] tabular-nums text-slate-400">
                                {formatClockTime(visit.visitedAt)}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                              {visit.treatmentNotes}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </section>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
