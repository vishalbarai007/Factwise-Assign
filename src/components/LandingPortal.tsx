"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BedDouble,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  Stethoscope,
  Thermometer,
  UserCheck,
} from "lucide-react";
import type { DummyCredential, StaffSession } from "@/lib/auth";
import type { UserRole, WardMetricsDTO } from "@/lib/clinical";

interface LandingPortalProps {
  currentSimDay: number;
  simDateLabel: string;
  storageMode: "neon-postgres" | "sandbox-memory";
  metrics: WardMetricsDTO;
  existingSession: StaffSession | null;
  demoCredentials: DummyCredential[];
}

const ROLE_OPTIONS: Array<{
  role: UserRole;
  label: string;
  shortDesc: string;
  icon: typeof Thermometer;
}> = [
  {
    role: "NURSE",
    label: "Nurse",
    shortDesc: "Daily temp logs",
    icon: Thermometer,
  },
  {
    role: "DOCTOR",
    label: "Doctor",
    shortDesc: "Rounds & approvals",
    icon: Stethoscope,
  },
  {
    role: "ADMIN",
    label: "Admin / Head MD",
    shortDesc: "Beds & benchmarks",
    icon: ShieldCheck,
  },
];

export function LandingPortal({
  currentSimDay,
  simDateLabel,
  storageMode,
  metrics,
  existingSession,
  demoCredentials,
}: LandingPortalProps) {
  const [role, setRole] = useState<UserRole>("NURSE");
  const [name, setName] = useState("");
  const [staffId, setStaffId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function fillDemoCredential(cred: DummyCredential) {
    setRole(cred.role);
    setName(cred.name);
    setStaffId(cred.staffId);
    setPassword(cred.password);
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          staffId,
          password,
          role,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Sign in failed. Please check your credentials.");
        setSubmitting(false);
        return;
      }

      // Full document navigation guarantees the new HTTP-only session cookie
      // and dashboard stylesheet load cleanly without RSC soft-nav cache races.
      window.location.assign("/dashboard");
    } catch {
      setError("Network error while signing in. Please try again.");
      setSubmitting(false);
    }
  }

  const selectedRoleLabel =
    ROLE_OPTIONS.find((r) => r.role === role)?.label ?? "Staff";

  return (
    <div className="min-h-screen bg-canvas text-slate-900">
      {/* Top Clinical Navigation Bar */}
      <header className="border-t-[3px] border-b border-t-brand-600 border-b-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2.5 px-4 py-3 sm:px-6 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-brand-700 bg-brand-600 text-xs font-bold tracking-tight text-white">
              QW
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold tracking-tight text-slate-900">
                Quarantine Ward OS
              </p>
              <p className="truncate text-[11px] tabular-nums text-slate-500">
                74-Bed Isolation Center &middot; {simDateLabel} (Day{" "}
                {currentSimDay})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 md:inline-flex">
              {storageMode === "neon-postgres"
                ? "Connected: Neon PostgreSQL"
                : "Local Sandbox"}
            </span>
            {existingSession && (
              <Link
                href="/dashboard"
                className="inline-flex max-w-[220px] items-center gap-1.5 rounded border border-slate-900 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 sm:max-w-none"
              >
                <span className="truncate">Continue as {existingSession.name}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-6 sm:gap-8 sm:px-6 sm:py-10 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Clinical Overview + Live Ward Snapshot + Demo Credentials */}
        <div className="order-2 space-y-5 sm:space-y-6 lg:order-1 lg:col-span-7">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded border border-brand-100 bg-brand-50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-brand-700">
              <Lock className="h-3 w-3 text-brand-600" />
              Role-Based Clinical Operations Portal
            </span>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
              Coordinated Fever Tracking &amp; 74-Room Discharge Operations
            </h1>
            <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-slate-600">
              Built to replace paper ward journals across nursing, physician,
              and administrative teams. Track daily temperatures without
              duplication, prioritize doctor rounds, enforce the 3-day
              fever-free cure rule, and monitor real-time mortality against the
              15% clinical benchmark.
            </p>
          </div>

          {/* Live Facility Snapshot (Connected to Neon Postgres) */}
          <section
            aria-label="Live ward status snapshot"
            className="grid gap-3 sm:grid-cols-3"
          >
            <div className="rounded-md border border-slate-200 bg-white p-3.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span>Ward Occupancy</span>
                <BedDouble className="h-3.5 w-3.5 text-slate-400" />
              </div>
              <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">
                {metrics.occupiedRooms}
                <span className="text-xs font-normal text-slate-400">
                  /{metrics.totalRooms} rooms
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {metrics.vacantRooms === 0
                  ? "At full ward capacity"
                  : `${metrics.vacantRooms} rooms open`}
              </p>
            </div>

            <div className="rounded-md border border-slate-200 bg-white p-3.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span>Today&apos;s Date</span>
                <Thermometer className="h-3.5 w-3.5 text-slate-400" />
              </div>
              <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">
                {simDateLabel}
              </p>
              <p className="mt-0.5 text-[11px] tabular-nums text-amber-700">
                {metrics.needsTempCount} rooms awaiting temp
              </p>
            </div>

            <div className="rounded-md border border-slate-200 bg-white p-3.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span>Mortality Benchmark</span>
                <Activity className="h-3.5 w-3.5 text-slate-400" />
              </div>
              <p
                className={`mt-1 text-lg font-semibold tabular-nums ${
                  metrics.isMortalityAboveBenchmark
                    ? "text-red-600"
                    : "text-emerald-700"
                }`}
              >
                {metrics.mortalityRatePct.toFixed(1)}%
              </p>
              <p className="mt-0.5 text-[11px] tabular-nums text-slate-500">
                Ceiling &le; 15.0% &middot; Cure {metrics.successRatePct.toFixed(1)}%
              </p>
            </div>
          </section>

          {/* Demo Staff Credentials Table (1-click autofill for evaluators) */}
          <section
            aria-label="Demo staff credentials"
            className="rounded-md border border-slate-200 bg-white"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-slate-500" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-800">
                  Demo Staff Logins (All Clinical Roles)
                </h2>
              </div>
              <span className="text-[11px] text-slate-500">
                Click &ldquo;Use Account&rdquo; to auto-fill sign-in form
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {demoCredentials.map((cred) => {
                const isSelected =
                  staffId.toUpperCase() === cred.staffId && role === cred.role;
                return (
                  <div
                    key={cred.staffId}
                    className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs transition-colors ${
                      isSelected ? "bg-slate-50" : "bg-white"
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">
                          {cred.roleLabel}
                        </span>
                        <span className="text-slate-400">&middot;</span>
                        <span className="text-slate-700">{cred.name}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums text-slate-600">
                        <span>
                          ID:{" "}
                          <strong className="font-semibold text-slate-900">
                            {cred.staffId}
                          </strong>
                        </span>
                        <span>
                          Password:{" "}
                          <strong className="font-semibold text-slate-900">
                            {cred.password}
                          </strong>
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {cred.scopeSummary}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => fillDemoCredential(cred)}
                      className={`shrink-0 rounded border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        isSelected
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                          : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                      }`}
                    >
                      {isSelected ? (
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          Filled
                        </span>
                      ) : (
                        "Use Account"
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right Column: Role-Based Sign-In Form (Shown first on mobile for immediate login) */}
        <section
          aria-labelledby="signin-heading"
          className="order-1 rounded-md border border-slate-200 bg-white p-4 sm:p-6 lg:order-2 lg:col-span-5"
        >
          <div className="-mx-4 -mt-4 mb-1 rounded-t-md border-b border-slate-200 bg-surface-muted px-4 pb-4 pt-4 sm:-mx-6 sm:-mt-6 sm:px-6 sm:pt-5">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-brand-600" />
              <h2
                id="signin-heading"
                className="text-base font-semibold text-slate-900"
              >
                Staff Portal Sign In
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Enter your name, staff ID, password, and assigned clinical role to
              open your workspace.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {error && (
              <div
                role="alert"
                className="rounded border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700"
              >
                {error}
              </div>
            )}

            {/* Role Selection */}
            <fieldset>
              <legend className="block text-xs font-medium text-slate-700">
                Clinical Role
              </legend>
              <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {ROLE_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = role === opt.role;
                  return (
                    <button
                      key={opt.role}
                      type="button"
                      onClick={() => {
                        setRole(opt.role);
                        setError(null);
                      }}
                      aria-pressed={active}
                      className={`flex items-center gap-2.5 rounded border p-2.5 text-left transition-colors sm:flex-col sm:items-start sm:gap-0 ${
                        active
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? "text-white" : "text-slate-500"
                        }`}
                      />
                      <div className="sm:mt-1.5">
                        <span className="block text-xs font-semibold">
                          {opt.label}
                        </span>
                        <span
                          className={`block text-[10px] sm:mt-0.5 ${
                            active ? "text-slate-300" : "text-slate-500"
                          }`}
                        >
                          {opt.shortDesc}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Staff Name */}
            <div>
              <label
                htmlFor="login-name"
                className="block text-xs font-medium text-slate-700"
              >
                Full Name
              </label>
              <input
                id="login-name"
                name="name"
                type="text"
                required
                autoComplete="name"
                placeholder="e.g. Nurse Riya Kapoor"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              />
            </div>

            {/* Staff ID */}
            <div>
              <label
                htmlFor="login-staff-id"
                className="block text-xs font-medium text-slate-700"
              >
                Staff ID
              </label>
              <input
                id="login-staff-id"
                name="staffId"
                type="text"
                required
                autoComplete="username"
                placeholder="e.g. NRS-101, DOC-201, ADM-301"
                value={staffId}
                onChange={(e) => setStaffId(e.target.value)}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 font-mono text-sm uppercase tabular-nums text-slate-900 placeholder:font-sans placeholder:normal-case placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              />
            </div>

            {/* Password */}
            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-medium text-slate-700"
              >
                Password
              </label>
              <div className="relative mt-1">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  placeholder="Enter staff password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded border border-slate-300 bg-white py-2 pl-3 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded border border-brand-700 bg-brand-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting
                ? "Verifying Credentials..."
                : `Sign In to ${selectedRoleLabel} Dashboard`}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>

            <p className="text-center text-[11px] text-slate-500">
              Basic role authentication &middot; Your dashboard view and
              clinical permissions are enforced by your signed-in role.
            </p>
          </form>
        </section>
      </main>
    </div>
  );
}
