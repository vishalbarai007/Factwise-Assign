"use client";

import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import {
  MORTALITY_BENCHMARK_PCT,
  SUCCESS_BENCHMARK_PCT,
  type WardMetricsDTO,
} from "@/lib/clinical";

interface MortalityBannerProps {
  metrics: WardMetricsDTO;
  showBenchmarkCard: boolean;
}

export function MortalityBanner({
  metrics,
  showBenchmarkCard,
}: MortalityBannerProps) {
  const {
    mortalityRatePct,
    successRatePct,
    deceasedTotal,
    dischargedTotal,
    completedOutcomes,
    isMortalityAboveBenchmark,
  } = metrics;

  const mortalityBarWidth = Math.min(100, (mortalityRatePct / 30) * 100);
  const redLineMarkerLeft = (MORTALITY_BENCHMARK_PCT / 30) * 100; // 50% position represents 15% on a 0-30% clinical scale

  return (
    <div className="space-y-3">
      {/* Live Red-Line Clinical Alert Banner whenever mortality > 15% */}
      {isMortalityAboveBenchmark && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-300 bg-red-50 px-4 py-3 text-red-900"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div>
              <p className="text-sm font-semibold text-red-900">
                Clinical Red-Line Alert: Facility Mortality Exceeds {MORTALITY_BENCHMARK_PCT}% Benchmark
              </p>
              <p className="mt-0.5 text-xs text-red-800">
                Current mortality rate is{" "}
                <span className="font-semibold tabular-nums">
                  {mortalityRatePct.toFixed(1)}%
                </span>{" "}
                ({deceasedTotal} deceased / {completedOutcomes} completed outcomes) —{" "}
                <span className="font-semibold tabular-nums">
                  +{(mortalityRatePct - MORTALITY_BENCHMARK_PCT).toFixed(1)}%
                </span>{" "}
                above expected virus baseline. Success rate has dropped to{" "}
                <span className="font-semibold tabular-nums">
                  {successRatePct.toFixed(1)}%
                </span>{" "}
                (target &ge;{SUCCESS_BENCHMARK_PCT}%). Escalate treatment protocol review with Head Doctor immediately.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center rounded border border-red-300 bg-white px-2.5 py-1 text-xs font-semibold tabular-nums text-red-700">
            MORTALITY {mortalityRatePct.toFixed(1)}% &gt; 15.0%
          </span>
        </div>
      )}

      {/* Detailed Benchmark Progress Card (Admin / Head Doctor view) */}
      {showBenchmarkCard && (
        <section
          aria-label="Treatment quality benchmarks"
          className="rounded-md border border-slate-200 bg-white p-3.5 sm:p-4"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Clinical Outcome Quality vs. Facility Benchmarks
              </h2>
              <p className="text-xs text-slate-500">
                Measured across{" "}
                <span className="font-medium tabular-nums text-slate-700">
                  {completedOutcomes}
                </span>{" "}
                completed patient outcomes ({dischargedTotal} cured &amp; discharged,{" "}
                {deceasedTotal} deceased)
              </p>
            </div>
            {isMortalityAboveBenchmark ? (
              <span className="inline-flex items-center gap-1.5 rounded border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">
                <AlertTriangle className="h-3.5 w-3.5" />
                Action Required — Above 15% Ceiling
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Within Clinical Target
              </span>
            )}
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            {/* Mortality Rate vs 15% Ceiling */}
            <div>
              <div className="mb-1.5 flex items-baseline justify-between">
                <span className="text-xs font-medium text-slate-700">
                  Mortality Rate (Ceiling &le; {MORTALITY_BENCHMARK_PCT.toFixed(0)}%)
                </span>
                <span
                  className={`text-sm font-semibold tabular-nums ${
                    isMortalityAboveBenchmark ? "text-red-600" : "text-slate-900"
                  }`}
                >
                  {mortalityRatePct.toFixed(1)}%{" "}
                  <span className="text-xs font-normal text-slate-500">
                    ({deceasedTotal}/{completedOutcomes})
                  </span>
                </span>
              </div>
              <div className="relative h-2.5 w-full overflow-hidden rounded-sm bg-slate-100">
                <div
                  className={`h-full transition-all duration-300 ${
                    isMortalityAboveBenchmark ? "bg-red-600" : "bg-slate-700"
                  }`}
                  style={{ width: `${mortalityBarWidth}%` }}
                />
                {/* 15% benchmark line on 0-30% scale */}
                <div
                  className="absolute inset-y-0 w-0.5 bg-red-600"
                  style={{ left: `${redLineMarkerLeft}%` }}
                  title="15% Mortality Red-Line Benchmark"
                />
              </div>
              <div className="mt-1 flex justify-between text-[11px] tabular-nums text-slate-400">
                <span>0%</span>
                <span className="font-medium text-red-600">15% Red-Line</span>
                <span>30%</span>
              </div>
            </div>

            {/* Treatment Success Rate vs 85% Target */}
            <div>
              <div className="mb-1.5 flex items-baseline justify-between">
                <span className="text-xs font-medium text-slate-700">
                  Treatment Success Rate (Benchmark &ge; {SUCCESS_BENCHMARK_PCT.toFixed(0)}%)
                </span>
                <span
                  className={`text-sm font-semibold tabular-nums ${
                    successRatePct >= SUCCESS_BENCHMARK_PCT
                      ? "text-emerald-700"
                      : "text-red-600"
                  }`}
                >
                  {successRatePct.toFixed(1)}%{" "}
                  <span className="text-xs font-normal text-slate-500">
                    ({dischargedTotal}/{completedOutcomes})
                  </span>
                </span>
              </div>
              <div className="relative h-2.5 w-full overflow-hidden rounded-sm bg-slate-100">
                <div
                  className={`h-full transition-all duration-300 ${
                    successRatePct >= SUCCESS_BENCHMARK_PCT
                      ? "bg-emerald-600"
                      : "bg-red-600"
                  }`}
                  style={{ width: `${Math.min(100, successRatePct)}%` }}
                />
                {/* 85% benchmark line */}
                <div
                  className="absolute inset-y-0 w-0.5 bg-slate-900"
                  style={{ left: `${SUCCESS_BENCHMARK_PCT}%` }}
                  title="85% Success Rate Benchmark"
                />
              </div>
              <div className="mt-1 flex justify-between text-[11px] tabular-nums text-slate-400">
                <span>0%</span>
                <span className="font-medium text-slate-600">85% Target</span>
                <span>100%</span>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
