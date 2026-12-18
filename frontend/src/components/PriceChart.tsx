"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  getAxisLabel,
  getCandleIntervalLabel,
  getTooltipLabel,
} from "@/lib/chart";
import { ChartTimeframe, ChartType, PriceCandle } from "@/types/market";

interface PriceChartProps {
  symbol: string;
  candles?: PriceCandle[];
  points?: number[];
  timeframe?: ChartTimeframe;
  loading?: boolean;
  /** Optional dashed reference line, usually the previous session close. */
  referencePrice?: number;
}

const UP_COLOR = "var(--chart-up)";
const DOWN_COLOR = "var(--chart-down)";
const MA_FAST_COLOR = "var(--chart-ma)";
const MA_SLOW_COLOR = "var(--chart-ma-slow)";
const REFERENCE_COLOR = "var(--chart-reference)";

const MIN_VISIBLE_CANDLES = 12;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function formatAxisPrice(value: number) {
  return value.toLocaleString("en-PK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatChartVolume(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0";
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return value.toFixed(0);
}

function getSeriesPointLabel(index: number) {
  return `Point ${index + 1}`;
}

/** Simple moving average with `null` until the first full window. */
function buildSma(values: number[], period: number): (number | null)[] {
  const result: (number | null)[] = [];
  let rollingSum = 0;

  values.forEach((value, index) => {
    rollingSum += value;
    if (index >= period) {
      rollingSum -= values[index - period];
    }
    result.push(index >= period - 1 ? rollingSum / period : null);
  });

  return result;
}

/**
 * Interactive SVG candlestick chart.
 *
 * Price pane: candles or an area line, two optional moving averages, a
 * previous-close reference line, a right-hand price axis, crosshair with a
 * floating OHLC tooltip and a last/hover price badge.
 * Volume pane: per-candle bars with a maximum-volume label.
 * Controls: candle/line toggle, MA10/MA20 toggles, zoom in/out/reset, drag to
 * pan, double-click to reset, and arrow-key crosshair navigation.
 */
export function PriceChart({
  symbol,
  candles,
  points,
  timeframe = "1D",
  loading = false,
  referencePrice,
}: PriceChartProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [chartWidth, setChartWidth] = useState(760);
  const [chartType, setChartType] = useState<ChartType>("candles");
  const [showMa10, setShowMa10] = useState(true);
  const [showMa20, setShowMa20] = useState(false);
  const [windowSize, setWindowSize] = useState<number | null>(null);
  const [endIndex, setEndIndex] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const chartId = useId();
  const chartIdToken = chartId.replace(/[^a-zA-Z0-9_-]/g, "");
  const gradientId = `chart-area-${chartIdToken}-${symbol.replace(
    /[^a-zA-Z0-9]/g,
    ""
  )}-${timeframe.replace(/[^a-zA-Z0-9]/g, "")}`;
  const descriptionId = `chart-description-${chartIdToken}`;
  const observerRef = useRef<ResizeObserver | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startEnd: number;
    moved: boolean;
  } | null>(null);

  // The SVG uses a viewBox for crisp, resolution-independent rendering. Match
  // the viewBox width to the rendered container so axis labels stay legible on
  // phones instead of being scaled down with a desktop-sized drawing.
  const attachContainerRef = useCallback((node: HTMLDivElement | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    if (!node) return;

    const observer = new ResizeObserver((entries) => {
      const measured = entries[0]?.contentRect.width ?? 0;
      if (measured > 0) {
        setChartWidth(Math.round(clamp(measured, 280, 960)));
      }
    });
    observer.observe(node);
    observerRef.current = observer;
  }, []);

  useEffect(() => () => observerRef.current?.disconnect(), []);

  const normalizedCandles = useMemo<PriceCandle[]>(() => {
    if (candles && candles.length > 0) return candles;
    return (points ?? []).map((close, index) => ({
      open: close,
      high: close,
      low: close,
      close,
      volume: 0,
      timeframe,
      // Points have no real timestamps; keep a valid ISO value for shared
      // helpers while point-mode labels below use their series position.
      recordedAt: new Date(index * 60_000).toISOString(),
    }));
  }, [candles, points, timeframe]);

  const hasCandles = Boolean(candles && candles.length > 0);
  const isLineMode = !hasCandles && (points?.length ?? 0) > 0;
  const effectiveChartType: ChartType = isLineMode ? "line" : chartType;
  const total = normalizedCandles.length;

  const maFast = useMemo(
    () =>
      buildSma(
        normalizedCandles.map((candle) => candle.close),
        10
      ),
    [normalizedCandles]
  );
  const maSlow = useMemo(
    () =>
      buildSma(
        normalizedCandles.map((candle) => candle.close),
        20
      ),
    [normalizedCandles]
  );

  // A new symbol or timeframe resets zoom/pan so the first view shows the
  // full series; live ticks extending the same series preserve the user's view.
  const seriesKey = `${symbol}:${timeframe}`;
  const seriesKeyRef = useRef(seriesKey);
  useEffect(() => {
    if (seriesKeyRef.current === seriesKey) return;
    seriesKeyRef.current = seriesKey;
    setWindowSize(null);
    setEndIndex(null);
    setHoverIndex(null);
  }, [seriesKey]);

  const effectiveWindow = clamp(windowSize ?? total, 1, Math.max(total, 1));
  const effectiveEnd = clamp(endIndex ?? total, effectiveWindow, Math.max(total, 1));
  const startIndex = Math.max(0, effectiveEnd - effectiveWindow);
  const visible = normalizedCandles.slice(startIndex, effectiveEnd);
  const visibleCount = visible.length;

  const minWindow = Math.min(MIN_VISIBLE_CANDLES, total);
  const canZoomIn = visibleCount > minWindow;
  const canZoomOut = visibleCount < total;
  const isAdjusted = visibleCount < total || effectiveEnd < total;

  if (loading && total === 0) {
    return (
      <div
        ref={attachContainerRef}
        role="status"
        aria-live="polite"
        aria-busy="true"
        className="w-full rounded-lg border border-slate-200 bg-slate-50/70 p-3"
      >
        <div className="animate-pulse space-y-2.5" aria-hidden="true">
          <div className="h-3 w-48 rounded bg-slate-200/70" />
          <div className="h-52 w-full rounded bg-slate-200/50 sm:h-64" />
          <div className="flex gap-2">
            <div className="h-3 w-20 rounded bg-slate-200/70" />
            <div className="h-3 w-14 rounded bg-slate-200/60" />
            <div className="h-3 w-16 rounded bg-slate-200/60" />
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Loading {timeframe} price history for {symbol}…
        </p>
      </div>
    );
  }

  if (total === 0 || visibleCount === 0) {
    return (
      <div
        ref={attachContainerRef}
        className="flex h-56 w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-4 text-center text-xs text-slate-500 sm:h-64"
      >
        <span className="font-medium text-slate-600">
          No price history for {symbol}
        </span>
        <span>Pick another timeframe or try again in a moment.</span>
      </div>
    );
  }

  const showVolume = !isLineMode && visible.some((candle) => candle.volume > 0);

  // Chart geometry. The viewBox width follows the rendered container so the
  // drawing stays legible on small screens; the height drops a little there too.
  const compact = chartWidth < 520;
  const width = chartWidth;
  const height = showVolume ? (compact ? 300 : 390) : compact ? 250 : 330;
  const marginTop = compact ? 14 : 18;
  const marginRight = compact ? 66 : 78;
  const marginBottom = compact ? 26 : 28;
  const marginLeft = compact ? 8 : 14;
  const volumeHeight = compact ? 42 : 58;
  const volumeGap = compact ? 10 : 16;

  const priceTop = marginTop;
  const priceBottom =
    height - marginBottom - (showVolume ? volumeHeight + volumeGap : 0);
  const volumeTop = priceBottom + volumeGap;
  const volumeBottom = height - marginBottom;
  const plotLeft = marginLeft;
  const plotRight = width - marginRight;
  const plotWidth = plotRight - plotLeft;
  const priceHeight = priceBottom - priceTop;

  const lows = visible.map((candle) => candle.low);
  const highs = visible.map((candle) => candle.high);
  const observedMin = Math.min(...lows);
  const observedMax = Math.max(...highs);

  const safeReferencePrice =
    referencePrice !== undefined &&
    Number.isFinite(referencePrice) &&
    referencePrice > 0
      ? referencePrice
      : undefined;

  const scaleMin = Math.min(
    observedMin,
    safeReferencePrice ?? Number.POSITIVE_INFINITY
  );
  const scaleMax = Math.max(
    observedMax,
    safeReferencePrice ?? Number.NEGATIVE_INFINITY
  );
  const rawRange = scaleMax - scaleMin || Math.max(scaleMax * 0.01, 1);
  const paddedMin = scaleMin - rawRange * 0.08;
  const paddedMax = scaleMax + rawRange * 0.08;

  const yPrice = (value: number) =>
    priceBottom -
    ((value - paddedMin) / (paddedMax - paddedMin)) * priceHeight;

  const slotWidth = plotWidth / visibleCount;
  const xAt = (index: number) => plotLeft + slotWidth * (index + 0.5);
  const bodyWidth = Math.max(1.5, Math.min(12, slotWidth * 0.64));

  const firstCandle = visible[0];
  const lastCandle = visible[visibleCount - 1];
  const periodChange = lastCandle.close - firstCandle.open;
  const periodChangePercent =
    firstCandle.open !== 0 ? (periodChange / firstCandle.open) * 100 : 0;
  const periodVolume = visible.reduce((acc, candle) => acc + candle.volume, 0);
  const seriesIsPositive = periodChange >= 0;
  const areaColor = seriesIsPositive ? UP_COLOR : DOWN_COLOR;

  const activeLocal =
    hoverIndex === null
      ? visibleCount - 1
      : clamp(hoverIndex, 0, visibleCount - 1);
  const activeCandle = visible[activeLocal];
  const activeSeriesIndex = startIndex + activeLocal;
  const activeLabel = isLineMode
    ? getSeriesPointLabel(activeSeriesIndex)
    : getTooltipLabel(activeCandle.recordedAt, timeframe);
  const activeX = xAt(activeLocal);
  const activeY = yPrice(activeCandle.close);
  const activeIsPositive = activeCandle.close >= activeCandle.open;
  const activeColor = activeIsPositive ? UP_COLOR : DOWN_COLOR;
  const activeChange = activeCandle.close - activeCandle.open;
  const activeChangePercent =
    activeCandle.open !== 0 ? (activeChange / activeCandle.open) * 100 : 0;

  const buildMaPath = (values: (number | null)[]) => {
    const parts: string[] = [];
    visible.forEach((_, index) => {
      const value = values[startIndex + index];
      if (value === null || value === undefined) return;
      parts.push(
        `${parts.length === 0 ? "M" : "L"} ${xAt(index).toFixed(2)} ${yPrice(
          value
        ).toFixed(2)}`
      );
    });
    return parts.join(" ");
  };

  const fastMaPath = showMa10 && !isLineMode ? buildMaPath(maFast) : "";
  const slowMaPath = showMa20 && !isLineMode ? buildMaPath(maSlow) : "";

  const lineCoords = visible.map((candle, index) => ({
    x: xAt(index),
    y: yPrice(candle.close),
  }));
  const linePath = lineCoords
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.y.toFixed(
          2
        )}`
    )
    .join(" ");
  const areaPath =
    effectiveChartType === "line"
      ? `${linePath} L ${lineCoords[lineCoords.length - 1].x.toFixed(2)} ${(
          priceBottom
        ).toFixed(2)} L ${lineCoords[0].x.toFixed(2)} ${priceBottom.toFixed(
          2
        )} Z`
      : "";

  const priceTicks = Array.from(
    { length: 5 },
    (_, index) => paddedMin + ((paddedMax - paddedMin) * index) / 4
  );

  const xTickIndexes = Array.from(
    new Set(
      (compact ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((ratio) =>
        Math.round((visibleCount - 1) * ratio)
      )
    )
  );

  const maxVolume = Math.max(...visible.map((candle) => candle.volume), 1);
  const referenceY =
    safeReferencePrice !== undefined ? yPrice(safeReferencePrice) : null;
  const referenceVisible =
    referenceY !== null &&
    referenceY >= priceTop - 0.5 &&
    referenceY <= priceBottom + 0.5;

  const zoomBy = (factor: number) => {
    const next = clamp(
      Math.round(visibleCount * factor),
      minWindow,
      total
    );
    setWindowSize(next);
    setEndIndex((current) => clamp(current ?? total, next, total));
    setHoverIndex(null);
  };

  const resetView = () => {
    setWindowSize(null);
    setEndIndex(null);
    setHoverIndex(null);
  };

  const handlePointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startEnd: effectiveEnd,
      moved: false,
    };
    setIsDragging(true);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is unavailable in a few embedded browsers.
    }
  };

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relativeX = ((event.clientX - rect.left) / rect.width) * width;

    const drag = dragRef.current;
    if (drag) {
      const deltaX = event.clientX - drag.startX;
      if (Math.abs(deltaX) > 3) drag.moved = true;
      if (drag.moved) {
        const deltaCandles = Math.round(
          (deltaX / rect.width) * (width / slotWidth)
        );
        setEndIndex(
          clamp(drag.startEnd - deltaCandles, visibleCount, total)
        );
        setHoverIndex(null);
      }
      return;
    }

    const index = Math.floor((relativeX - plotLeft) / slotWidth);
    setHoverIndex(clamp(index, 0, visibleCount - 1));
  };

  const endDrag = (event: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    setIsDragging(false);
    if (drag && event.currentTarget.hasPointerCapture(drag.pointerId)) {
      try {
        event.currentTarget.releasePointerCapture(drag.pointerId);
      } catch {
        // Ignore browsers that drop the capture during unmount.
      }
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<SVGSVGElement>) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      setHoverIndex((current) => {
        const base = current ?? visibleCount - 1;
        return clamp(
          base + (event.key === "ArrowRight" ? 1 : -1),
          0,
          visibleCount - 1
        );
      });
    } else if (event.key === "Escape") {
      setHoverIndex(null);
    }
  };

  const tooltipOnRight = activeX > width * 0.58;

  return (
    <div
      ref={attachContainerRef}
      className="w-full rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 sm:p-3"
      aria-busy={loading || undefined}
    >
      <p id={descriptionId} className="sr-only">
        {loading
          ? `Loading ${timeframe} price history for ${symbol}.`
          : `Interactive ${getCandleIntervalLabel(timeframe)} price chart for ${symbol}. Use left and right arrow keys to move the crosshair and double-click to reset zoom.`}
      </p>
      {loading && (
        <span role="status" className="sr-only">
          Loading {timeframe} price history for {symbol}…
        </span>
      )}
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-sm font-bold text-slate-900">{symbol}</span>
            <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 shadow-2xs">
              {isLineMode
                ? "Line"
                : effectiveChartType === "line"
                ? "Area"
                : "Candles"}
            </span>
            <span className="text-[10px] font-medium text-slate-500">
              {getCandleIntervalLabel(timeframe)} · {visibleCount} of {total}
            </span>
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-slate-500">
            Range {formatAxisPrice(observedMin)} –{" "}
            {formatAxisPrice(observedMax)}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div
            role="group"
            aria-label="Chart style"
            className="inline-flex rounded-md border border-slate-200 bg-white p-0.5"
          >
            {(
              [
                ["candles", "Candles"],
                ["line", "Area"],
              ] as const
            ).map(([type, label]) => (
              <button
                key={type}
                type="button"
                disabled={isLineMode}
                aria-pressed={effectiveChartType === type}
                onClick={() => setChartType(type)}
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors disabled:opacity-40 ${
                  effectiveChartType === type
                    ? "bg-slate-100 text-slate-900"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {!isLineMode && (
            <div
              role="group"
              aria-label="Moving averages"
              className="inline-flex rounded-md border border-slate-200 bg-white p-0.5"
            >
              <button
                type="button"
                aria-pressed={showMa10}
                onClick={() => setShowMa10((value) => !value)}
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                  showMa10
                    ? "bg-slate-100 text-slate-900"
                    : "text-slate-400 hover:text-slate-700"
                }`}
                style={showMa10 ? { color: MA_FAST_COLOR } : undefined}
              >
                MA10
              </button>
              <button
                type="button"
                aria-pressed={showMa20}
                onClick={() => setShowMa20((value) => !value)}
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                  showMa20
                    ? "bg-slate-100 text-slate-900"
                    : "text-slate-400 hover:text-slate-700"
                }`}
                style={showMa20 ? { color: MA_SLOW_COLOR } : undefined}
              >
                MA20
              </button>
            </div>
          )}

          <div
            role="group"
            aria-label="Zoom"
            className="inline-flex items-center rounded-md border border-slate-200 bg-white p-0.5"
          >
            <button
              type="button"
              aria-label="Zoom in"
              disabled={!canZoomIn}
              onClick={() => zoomBy(0.65)}
              className="inline-flex h-5 w-6 items-center justify-center rounded text-xs font-bold text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-40"
            >
              +
            </button>
            <button
              type="button"
              aria-label="Zoom out"
              disabled={!canZoomOut}
              onClick={() => zoomBy(1.55)}
              className="inline-flex h-5 w-6 items-center justify-center rounded text-xs font-bold text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-40"
            >
              −
            </button>
            <button
              type="button"
              aria-label="Reset chart zoom"
              disabled={!isAdjusted}
              onClick={resetView}
              className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40"
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500">
        {effectiveChartType === "candles" && (
          <>
            <span className="flex items-center gap-1.5">
              <span
                className="inline-block h-2 w-2 rounded-sm"
                style={{ backgroundColor: UP_COLOR }}
              />
              Bullish
            </span>
            <span className="flex items-center gap-1.5">
              <span
                className="inline-block h-2 w-2 rounded-sm"
                style={{ backgroundColor: DOWN_COLOR }}
              />
              Bearish
            </span>
          </>
        )}
        {fastMaPath && (
          <span className="flex items-center gap-1.5">
            <span
              className="inline-block h-0.5 w-4"
              style={{ backgroundColor: MA_FAST_COLOR }}
            />
            MA10
          </span>
        )}
        {slowMaPath && (
          <span className="flex items-center gap-1.5">
            <span
              className="inline-block h-0.5 w-4"
              style={{ backgroundColor: MA_SLOW_COLOR }}
            />
            MA20
          </span>
        )}
        {referenceVisible && (
          <span className="flex items-center gap-1.5">
            <span
              className="inline-block w-4 border-t border-dashed"
              style={{ borderColor: REFERENCE_COLOR }}
            />
            Prev close
          </span>
        )}
        <span
          className={`ml-auto font-mono font-semibold ${
            seriesIsPositive ? "text-emerald-600" : "text-rose-600"
          }`}
        >
          {seriesIsPositive ? "+" : ""}
          {periodChange.toFixed(2)} ({seriesIsPositive ? "+" : ""}
          {periodChangePercent.toFixed(2)}%)
        </span>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className={`block w-full select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
            isDragging ? "cursor-grabbing" : "cursor-crosshair"
          }`}
          style={{ touchAction: "pan-y" }}
          role="img"
          tabIndex={0}
          aria-label={`${getCandleIntervalLabel(timeframe)} price chart for ${symbol}, ${visibleCount} ${isLineMode ? "points" : "candles"}`}
          aria-describedby={descriptionId}
          aria-busy={loading || undefined}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onPointerLeave={() => {
            if (!dragRef.current) setHoverIndex(null);
          }}
          onDoubleClick={resetView}
          onKeyDown={handleKeyDown}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={areaColor} stopOpacity="0.26" />
              <stop offset="100%" stopColor={areaColor} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Price grid and right-hand price axis */}
          {priceTicks.map((value) => {
            const y = yPrice(value);
            return (
              <g key={`price-${value}`}>
                <line
                  x1={plotLeft}
                  y1={y}
                  x2={plotRight}
                  y2={y}
                  stroke="var(--chart-grid)"
                  strokeWidth="1"
                />
                <text
                  x={plotRight + 8}
                  y={y}
                  dominantBaseline="middle"
                  className="fill-slate-400 text-[9px]"
                >
                  {formatAxisPrice(value)}
                </text>
              </g>
            );
          })}

          {/* Time grid and bottom axis */}
          {xTickIndexes.map((index) => {
            const x = xAt(index);
            return (
              <g key={`time-${index}`}>
                <line
                  x1={x}
                  y1={priceTop}
                  x2={x}
                  y2={showVolume ? volumeBottom : priceBottom}
                  stroke="var(--chart-grid)"
                  strokeWidth="1"
                  strokeDasharray="3 5"
                />
                <text
                  x={x}
                  y={height - 8}
                  textAnchor={
                    index === 0
                      ? "start"
                      : index === visibleCount - 1
                      ? "end"
                      : "middle"
                  }
                  className="fill-slate-400 text-[9px]"
                >
                  {isLineMode
                    ? getSeriesPointLabel(startIndex + index)
                    : getAxisLabel(visible[index].recordedAt, timeframe)}
                </text>
              </g>
            );
          })}

          {referenceVisible && referenceY !== null && (
            <g>
              <line
                x1={plotLeft}
                y1={referenceY}
                x2={plotRight}
                y2={referenceY}
                stroke={REFERENCE_COLOR}
                strokeWidth="1"
                strokeDasharray="6 4"
              />
              {/* Keep the reference label in the axis gutter so it never sits
                  on top of candles or the previous-close line itself. */}
              <rect
                x={plotRight + 2}
                y={referenceY - 6.5}
                width={compact ? 58 : 68}
                height={13}
                rx="3"
                fill="var(--chart-grid)"
              />
              <text
                x={plotRight + 5}
                y={referenceY}
                dominantBaseline="middle"
                className="fill-slate-500 text-[8px]"
              >
                Prev {formatAxisPrice(safeReferencePrice ?? 0)}
              </text>
            </g>
          )}

          {effectiveChartType === "line" ? (
            <>
              <path d={areaPath} fill={`url(#${gradientId})`} />
              <path
                d={linePath}
                fill="none"
                stroke={areaColor}
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          ) : (
            visible.map((candle, index) => {
              const x = xAt(index);
              const isUp = candle.close >= candle.open;
              const color = isUp ? UP_COLOR : DOWN_COLOR;
              const yHigh = yPrice(candle.high);
              const yLow = yPrice(candle.low);
              const yOpen = yPrice(candle.open);
              const yClose = yPrice(candle.close);
              const bodyTop = Math.min(yOpen, yClose);
              const bodyHeight = Math.max(1.5, Math.abs(yClose - yOpen));

              return (
                <g key={`candle-${candle.recordedAt}-${index}`}>
                  <line
                    x1={x}
                    y1={yHigh}
                    x2={x}
                    y2={yLow}
                    stroke={color}
                    strokeWidth="1.2"
                  />
                  <rect
                    x={x - bodyWidth / 2}
                    y={bodyTop}
                    width={bodyWidth}
                    height={bodyHeight}
                    rx="0.5"
                    fill={color}
                  />
                </g>
              );
            })
          )}

          {fastMaPath && (
            <path
              d={fastMaPath}
              fill="none"
              stroke={MA_FAST_COLOR}
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {slowMaPath && (
            <path
              d={slowMaPath}
              fill="none"
              stroke={MA_SLOW_COLOR}
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="4 3"
            />
          )}

          {/* Volume pane */}
          {showVolume && (
            <g>
              <line
                x1={plotLeft}
                y1={volumeBottom}
                x2={plotRight}
                y2={volumeBottom}
                stroke="var(--chart-grid)"
                strokeWidth="1"
              />
              {visible.map((candle, index) => {
                const barHeight =
                  (candle.volume / maxVolume) * (volumeHeight - 8);
                const color =
                  candle.close >= candle.open ? UP_COLOR : DOWN_COLOR;
                return (
                  <rect
                    key={`volume-${candle.recordedAt}-${index}`}
                    x={xAt(index) - bodyWidth / 2}
                    y={volumeBottom - Math.max(barHeight, 1)}
                    width={bodyWidth}
                    height={Math.max(barHeight, 1)}
                    fill={color}
                    opacity="0.38"
                  />
                );
              })}
              <text
                x={plotRight + 8}
                y={volumeTop + 8}
                className="fill-slate-400 text-[9px]"
              >
                VOL {formatChartVolume(maxVolume)}
              </text>
            </g>
          )}

          {/* Crosshair */}
          {hoverIndex !== null && (
            <g>
              <line
                x1={activeX}
                y1={priceTop}
                x2={activeX}
                y2={showVolume ? volumeBottom : priceBottom}
                stroke="var(--chart-crosshair)"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <line
                x1={plotLeft}
                y1={activeY}
                x2={plotRight}
                y2={activeY}
                stroke="var(--chart-crosshair)"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            </g>
          )}

          <circle
            cx={activeX}
            cy={activeY}
            r={hoverIndex !== null ? 4 : 3}
            fill={activeColor}
            stroke="var(--chart-point-border)"
            strokeWidth="2"
          />

          <g>
            <rect
              x={plotRight + 3}
              y={activeY - 8.5}
              width={compact ? 56 : 70}
              height={17}
              rx="3"
              fill={activeColor}
            />
            <text
              x={plotRight + 3 + (compact ? 28 : 35)}
              y={activeY + 0.5}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="white"
              className={
                compact
                  ? "text-[9px] font-semibold"
                  : "text-[10px] font-semibold"
              }
            >
              {activeCandle.close.toFixed(2)}
            </text>
          </g>
        </svg>

        {hoverIndex !== null && (
          <div
            className="pointer-events-none absolute z-10 w-40 rounded-lg border border-slate-200 bg-white/95 p-2 text-[10px] shadow-lg backdrop-blur"
            style={{
              left: tooltipOnRight
                ? undefined
                : `${clamp((activeX / width) * 100, 1, 58)}%`,
              right: tooltipOnRight
                ? `${clamp((1 - activeX / width) * 100, 1, 58)}%`
                : undefined,
              top: `${clamp((activeY / height) * 100, 4, 66)}%`,
            }}
          >
            <div className="mb-1 font-sans font-semibold text-slate-600">
              {activeLabel}
            </div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-0.5 font-mono">
              <div className="flex justify-between gap-1">
                <dt className="text-slate-400">O</dt>
                <dd className="text-slate-700">
                  {activeCandle.open.toFixed(2)}
                </dd>
              </div>
              <div className="flex justify-between gap-1">
                <dt className="text-slate-400">H</dt>
                <dd className="text-emerald-600">
                  {activeCandle.high.toFixed(2)}
                </dd>
              </div>
              <div className="flex justify-between gap-1">
                <dt className="text-slate-400">L</dt>
                <dd className="text-rose-600">
                  {activeCandle.low.toFixed(2)}
                </dd>
              </div>
              <div className="flex justify-between gap-1">
                <dt className="text-slate-400">C</dt>
                <dd
                  className="font-semibold"
                  style={{ color: activeColor }}
                >
                  {activeCandle.close.toFixed(2)}
                </dd>
              </div>
            </dl>
            <div className="mt-1 flex items-center justify-between gap-2 border-t border-slate-100 pt-1 font-mono">
              <span
                className={
                  activeChange >= 0 ? "text-emerald-600" : "text-rose-600"
                }
              >
                {activeChange >= 0 ? "+" : ""}
                {activeChange.toFixed(2)} ({activeChange >= 0 ? "+" : ""}
                {activeChangePercent.toFixed(2)}%)
              </span>
              <span className="text-slate-500">
                {formatChartVolume(activeCandle.volume)}
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-200/70 pt-2 font-mono text-[11px] text-slate-600">
        <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
          {hoverIndex !== null ? "Crosshair" : "Latest"}
        </span>
        <span className="font-sans text-slate-500">{activeLabel}</span>
        {!isLineMode && (
          <>
            <span>
              O{" "}
              <span className="font-semibold">
                {activeCandle.open.toFixed(2)}
              </span>
            </span>
            <span>
              H{" "}
              <span className="font-semibold text-emerald-700">
                {activeCandle.high.toFixed(2)}
              </span>
            </span>
            <span>
              L{" "}
              <span className="font-semibold text-rose-700">
                {activeCandle.low.toFixed(2)}
              </span>
            </span>
          </>
        )}
        <span>
          C{" "}
          <span
            className="font-semibold"
            style={{ color: activeColor }}
          >
            {activeCandle.close.toFixed(2)}
          </span>
        </span>
        {!isLineMode && (
          <>
            <span
              className={
                activeChange >= 0 ? "text-emerald-600" : "text-rose-600"
              }
            >
              {activeChange >= 0 ? "+" : ""}
              {activeChange.toFixed(2)} ({activeChange >= 0 ? "+" : ""}
              {activeChangePercent.toFixed(2)}%)
            </span>
            <span className="text-slate-500">
              Vol {formatChartVolume(activeCandle.volume)}
            </span>
          </>
        )}
        {showVolume && (
          <span className="text-slate-400">
            Period vol {formatChartVolume(periodVolume)}
          </span>
        )}
      </div>
    </div>
  );
}
