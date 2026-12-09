"use client";

import { Activity, ClipboardList } from "lucide-react";
import {
  formatClockTime,
  formatShortSimDate,
  type WardDashboardPayload,
} from "@/lib/clinical";

interface AdminInsightsPanelProps {
  auditLogs: WardDashboardPayload["auditLogs"];
  recentOutcomes: WardDashboardPayload["recentOutcomes"];
}

export function AdminInsightsPanel({
  auditLogs,
  recentOutcomes,
}: AdminInsightsPanelProps) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* Recent Discharged / Deceased Outcomes */}
      <section className="rounded-md border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-slate-500" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-800">
              Completed Patient Outcomes
            </h3>
          </div>
          <span className="text-[11px] tabular-nums text-slate-500">
            Latest {recentOutcomes.length} records
          </span>
        </div>
        <div className="max-h-72 overflow-auto divide-y divide-slate-100">
          {recentOutcomes.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-3 px-4 py-2 text-xs"
            >
              <div>
                <div className="font-medium text-slate-900">
                  {item.fullName}{" "}
                  <span className="font-normal tabular-nums text-slate-400">
                    ({item.mrn})
                  </span>
                </div>
                <div className="text-[11px] tabular-nums text-slate-500">
                  {item.age}
                  {item.sex} &middot; {formatShortSimDate(item.admittedDay)} &rarr;{" "}
                  {formatShortSimDate(item.outcomeDay)} ({item.lengthOfStay}d stay)
                </div>
              </div>
              <span
                className={`inline-flex shrink-0 items-center rounded border px-2 py-0.5 text-[11px] font-semibold ${
                  item.status === "DISCHARGED"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-red-200 bg-red-50 text-red-700"
                }`}
              >
                {item.status === "DISCHARGED" ? "Cured / Discharged" : "Deceased"}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Live Ward Audit Log */}
      <section className="rounded-md border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-slate-500" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-800">
              Ward Operations Audit Feed
            </h3>
          </div>
          <span className="text-[11px] text-slate-500">Real-time trace</span>
        </div>
        <div className="max-h-72 overflow-auto divide-y divide-slate-100">
          {auditLogs.map((log) => (
            <div key={log.id} className="px-4 py-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                      log.actorRole === "NURSE"
                        ? "bg-amber-50 text-amber-800 border border-amber-200"
                        : log.actorRole === "DOCTOR"
                        ? "bg-blue-50 text-blue-800 border border-blue-200"
                        : log.actorRole === "ADMIN"
                        ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                        : "bg-slate-100 text-slate-700 border border-slate-200"
                    }`}
                  >
                    {log.actorRole}
                  </span>
                  <span className="font-medium text-slate-900">
                    {log.roomNumber !== null
                      ? `Rm ${String(log.roomNumber).padStart(2, "0")}`
                      : "Facility"}
                  </span>
                  {log.patientName && (
                    <span className="text-slate-500">· {log.patientName}</span>
                  )}
                </div>
                <span className="shrink-0 text-[10px] tabular-nums text-slate-400">
                  {formatShortSimDate(log.simDay)} · {formatClockTime(log.createdAt)}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-600">{log.details}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
