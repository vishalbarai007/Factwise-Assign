"use client";

import { useEffect, useRef, useState } from "react";
import { UserPlus, X } from "lucide-react";
import type { RoomViewDTO } from "@/lib/clinical";

interface AdmitPatientModalProps {
  isOpen: boolean;
  preselectedRoom: number | null;
  vacantRooms: RoomViewDTO[];
  isBusy: boolean;
  onClose: () => void;
  onSubmit: (data: {
    fullName: string;
    age: number;
    sex: string;
    roomNumber: number;
  }) => Promise<boolean>;
}

export function AdmitPatientModal({
  isOpen,
  preselectedRoom,
  vacantRooms,
  isBusy,
  onClose,
  onSubmit,
}: AdmitPatientModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [fullName, setFullName] = useState("");
  const [age, setAge] = useState("42");
  const [sex, setSex] = useState("M");
  const [roomNumber, setRoomNumber] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) dialog.showModal();
      setFullName("");
      setAge("42");
      setSex("M");
      const defaultRoom =
        preselectedRoom ?? vacantRooms[0]?.roomNumber ?? "";
      setRoomNumber(String(defaultRoom));
      setError(null);
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen, preselectedRoom, vacantRooms]);

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = fullName.trim();
    const parsedAge = Number.parseInt(age, 10);
    const parsedRoom = Number.parseInt(roomNumber, 10);

    if (trimmed.length < 2) {
      setError("Enter the patient's full name.");
      return;
    }
    if (!Number.isInteger(parsedAge) || parsedAge < 1 || parsedAge > 115) {
      setError("Enter a valid age between 1 and 115.");
      return;
    }
    if (!Number.isInteger(parsedRoom)) {
      setError("Select an available room.");
      return;
    }

    setError(null);
    const ok = await onSubmit({
      fullName: trimmed,
      age: parsedAge,
      sex,
      roomNumber: parsedRoom,
    });
    if (ok) {
      onClose();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="center-dialog"
      aria-labelledby="admit-modal-title"
      onClose={onClose}
      {...({ closedby: "any" } as Record<string, string>)}
    >
      <div className="max-h-[90dvh] overflow-y-auto rounded-md border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-5">
          <h1
            id="admit-modal-title"
            className="text-sm font-semibold text-slate-900"
          >
            Admit New Patient
          </h1>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close admit modal"
            className="rounded border border-slate-200 p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="space-y-4 px-4 py-4 sm:px-5">
          {error && (
            <div
              role="alert"
              className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="admit-name"
              className="block text-xs font-medium text-slate-700"
            >
              Patient Full Name
            </label>
            <input
              id="admit-name"
              type="text"
              required
              autoFocus
              placeholder="e.g. Drishti Kulkarni"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="admit-age"
                className="block text-xs font-medium text-slate-700"
              >
                Age (Years)
              </label>
              <input
                id="admit-age"
                type="number"
                inputMode="numeric"
                min="1"
                max="115"
                required
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="admit-sex"
                className="block text-xs font-medium text-slate-700"
              >
                Sex
              </label>
              <select
                id="admit-sex"
                value={sex}
                onChange={(e) => setSex(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                <option value="M">Male (M)</option>
                <option value="F">Female (F)</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="admit-room"
              className="block text-xs font-medium text-slate-700"
            >
              Assign Quarantine Room ({vacantRooms.length} Vacant)
            </label>
            <select
              id="admit-room"
              value={roomNumber}
              onChange={(e) => setRoomNumber(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              {vacantRooms.map((r) => (
                <option key={r.roomNumber} value={r.roomNumber}>
                  Room {String(r.roomNumber).padStart(2, "0")} — {r.wing}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-500">
              Upon admission, this room is immediately queued in the Nurse
              worklist as &ldquo;Needs Temp&rdquo;.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="rounded border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isBusy || vacantRooms.length === 0}
              className="inline-flex items-center gap-1.5 rounded border border-slate-900 bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Confirm Admission
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
