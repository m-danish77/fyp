"use client";

import { CHART_TIMEFRAMES, TIMEFRAME_LABELS } from "@/lib/chart";
import type { ChartTimeframe } from "@/types/market";

interface TimeframeSelectorProps {
  value: ChartTimeframe;
  onChange: (timeframe: ChartTimeframe) => void;
  className?: string;
}

/**
 * Scrollable segmented control with every supported chart window. Keeping the
 * list in one component means the dashboard and stock detail never drift apart.
 */
export function TimeframeSelector({
  value,
  onChange,
  className = "",
}: TimeframeSelectorProps) {
  return (
    <div
      role="group"
      aria-label="Chart timeframe"
      className={`no-scrollbar inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-0.5 ${className}`}
    >
      {CHART_TIMEFRAMES.map((timeframe) => {
        const active = timeframe === value;
        return (
          <button
            key={timeframe}
            type="button"
            aria-pressed={active}
            title={TIMEFRAME_LABELS[timeframe]}
            onClick={() => onChange(timeframe)}
            className={`shrink-0 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
              active
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            {timeframe}
          </button>
        );
      })}
    </div>
  );
}
