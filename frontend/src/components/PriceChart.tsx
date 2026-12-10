"use client";

import { useState } from "react";
import { formatPKR } from "@/data/mockDashboard";
import { ChartTimeframe, PriceCandle } from "@/types/market";

interface PriceChartProps {
  symbol: string;
  candles?: PriceCandle[];
  points?: number[];
  isPositive: boolean;
  timeframe?: ChartTimeframe;
  loading?: boolean;
}

function formatCandleLabel(iso: string, timeframe?: ChartTimeframe) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  if (timeframe === "1D") {
    return date.toLocaleTimeString("en-PK", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return date.toLocaleDateString("en-PK", {
    month: "short",
    day: "numeric",
  });
}

/**
 * Interactive SVG area chart supporting PostgreSQL OHLC candles with hover inspection
 * as well as simple numeric preview series.
 */
export function PriceChart({
  symbol,
  candles,
  points,
  isPositive,
  timeframe = "1D",
  loading = false,
}: PriceChartProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const normalizedCandles: PriceCandle[] =
    candles && candles.length > 0
      ? candles
      : (points ?? []).map((close, idx) => ({
          open: close,
          high: close,
          low: close,
          close,
          volume: 0,
          timeframe,
          recordedAt: String(idx),
        }));

  if (loading && normalizedCandles.length === 0) {
    return (
      <div className="flex h-64 w-full items-center justify-center rounded-lg border border-slate-200 bg-slate-50/70 text-xs text-slate-500">
        Loading simulated {timeframe} price history for {symbol}...
      </div>
    );
  }

  if (normalizedCandles.length === 0) {
    return (
      <div className="flex h-64 w-full items-center justify-center rounded-lg border border-slate-200 bg-slate-50/70 text-xs text-slate-500">
        No simulated price history available for {symbol}.
      </div>
    );
  }

  const width = 640;
  const height = 220;
  const padX = 12;
  const padY = 18;

  const closes = normalizedCandles.map((c) => c.close);
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  const range = max - min || 1;

  const coords = closes.map((price, index) => {
    const x =
      padX +
      (index / Math.max(closes.length - 1, 1)) * (width - padX * 2);
    const y =
      height - padY - ((price - min) / range) * (height - padY * 2);
    return { x, y };
  });

  const linePath = coords
    .map(
      (pt, idx) =>
        `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`
    )
    .join(" ");

  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(
    height - padY
  ).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(height - padY).toFixed(1)} Z`;

  const strokeColor = isPositive ? "#10b981" : "#ef4444";
  const gradientId = `chart-grad-${symbol}-${timeframe}`;

  const activeIdx =
    hoverIndex !== null && hoverIndex < normalizedCandles.length
      ? hoverIndex
      : normalizedCandles.length - 1;
  const activeCandle = normalizedCandles[activeIdx];
  const activeCoord = coords[activeIdx];
  const hasRealCandles = Boolean(candles && candles.length > 0);

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const clamped = Math.max(padX, Math.min(width - padX, relX));
    const ratio = (clamped - padX) / Math.max(width - padX * 2, 1);
    const idx = Math.round(ratio * Math.max(coords.length - 1, 0));
    setHoverIndex(idx);
  };

  return (
    <div className="w-full rounded-lg border border-slate-200 bg-slate-50/70 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-slate-700">
            Simulated Price Trend ({symbol} • {timeframe})
          </span>
          {hasRealCandles && activeCandle && (
            <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700 shadow-2xs">
              {formatCandleLabel(activeCandle.recordedAt, timeframe)} •{" "}
              <span className="font-semibold">
                {formatPKR(activeCandle.close)}
              </span>
              {activeCandle.open !== activeCandle.close && (
                <span className="ml-1.5 text-slate-400">
                  O:{activeCandle.open.toFixed(2)} H:
                  {activeCandle.high.toFixed(2)} L:
                  {activeCandle.low.toFixed(2)}
                </span>
              )}
            </span>
          )}
        </div>
        <span className="font-mono">
          Range: {formatPKR(min)} – {formatPKR(max)}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-52 w-full cursor-crosshair overflow-visible"
        role="img"
        aria-label={`Simulated price chart for ${symbol}`}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIndex(null)}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.24" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {[0.25, 0.5, 0.75].map((ratio) => {
          const y = padY + ratio * (height - padY * 2);
          return (
            <line
              key={ratio}
              x1={padX}
              y1={y}
              x2={width - padX}
              y2={y}
              stroke="var(--chart-grid)"
              strokeDasharray="4 4"
              strokeWidth="1"
            />
          );
        })}

        <path d={areaPath} fill={`url(#${gradientId})`} />
        <path
          d={linePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {hoverIndex !== null && activeCoord && (
          <line
            x1={activeCoord.x}
            y1={padY}
            x2={activeCoord.x}
            y2={height - padY}
            stroke="var(--chart-crosshair)"
            strokeDasharray="3 3"
            strokeWidth="1"
          />
        )}

        {activeCoord && (
          <circle
            cx={activeCoord.x}
            cy={activeCoord.y}
            r="4.5"
            fill={strokeColor}
            stroke="var(--chart-point-border)"
            strokeWidth="2"
          />
        )}
      </svg>

      {hasRealCandles && (
        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
          <span>
            {formatCandleLabel(normalizedCandles[0].recordedAt, timeframe)}
          </span>
          <span>Hover chart to inspect OHLC points</span>
          <span>
            {formatCandleLabel(
              normalizedCandles[normalizedCandles.length - 1].recordedAt,
              timeframe
            )}
          </span>
        </div>
      )}
    </div>
  );
}
