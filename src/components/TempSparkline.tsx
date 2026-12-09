"use client";

import {
  FEVER_THRESHOLD_F,
  formatShortSimDate,
  isFeverTemp,
  type TemperatureLogDTO,
} from "@/lib/clinical";

interface TempSparklineProps {
  logs: TemperatureLogDTO[];
  height?: number;
}

export function TempSparkline({ logs, height = 96 }: TempSparklineProps) {
  if (logs.length === 0) {
    return (
      <div className="flex h-24 items-center justify-center rounded border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
        No temperature readings recorded yet
      </div>
    );
  }

  const recent = logs.slice(-7);
  const width = 420;
  const padX = 28;
  const padY = 18;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const minTemp = Math.min(97.2, ...recent.map((l) => l.tempF - 0.4));
  const maxTemp = Math.max(101.2, ...recent.map((l) => l.tempF + 0.5));
  const range = Math.max(1, maxTemp - minTemp);

  const toX = (idx: number) =>
    recent.length === 1
      ? width / 2
      : padX + (idx / (recent.length - 1)) * innerW;

  const toY = (t: number) => padY + ((maxTemp - t) / range) * innerH;
  const thresholdY = toY(FEVER_THRESHOLD_F);

  const points = recent.map((l, idx) => `${toX(idx)},${toY(l.tempF)}`).join(" ");

  return (
    <div className="rounded border border-slate-200 bg-white p-3">
      <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-slate-500">
        <span>Temperature Trend (Last {recent.length} {recent.length === 1 ? "Day" : "Days"})</span>
        <span className="tabular-nums text-red-600">
          Fever Threshold: {FEVER_THRESHOLD_F.toFixed(1)}°F
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        role="img"
        aria-label="Patient temperature history trend chart"
      >
        {/* Fever threshold dashed guide */}
        <line
          x1={padX - 6}
          x2={width - padX + 6}
          y1={thresholdY}
          y2={thresholdY}
          stroke="#DC2626"
          strokeWidth="1"
          strokeDasharray="4 3"
          opacity="0.65"
        />

        {/* Connecting polyline */}
        {recent.length > 1 && (
          <polyline
            fill="none"
            stroke="#64748B"
            strokeWidth="1.75"
            points={points}
          />
        )}

        {/* Data points & labels */}
        {recent.map((l, idx) => {
          const x = toX(idx);
          const y = toY(l.tempF);
          const febrile = isFeverTemp(l.tempF);
          return (
            <g key={l.id}>
              <circle
                cx={x}
                cy={y}
                r={4}
                fill={febrile ? "#DC2626" : "#059669"}
                stroke="#F6FAFB"
                strokeWidth="1.5"
              />
              <text
                x={x}
                y={y - 8}
                textAnchor="middle"
                fontSize="10"
                fontWeight="600"
                fill={febrile ? "#B91C1C" : "#047857"}
                className="tabular-nums"
              >
                {l.tempF.toFixed(1)}°
              </text>
              <text
                x={x}
                y={height - 2}
                textAnchor="middle"
                fontSize="9.5"
                fill="#64748B"
                className="tabular-nums"
              >
                {formatShortSimDate(l.simDay)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
