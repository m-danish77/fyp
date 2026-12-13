"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatPKR } from "@/data/mockDashboard";
import { ChartTimeframe, PriceCandle } from "@/types/market";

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
const MA_COLOR = "var(--chart-ma)";
const REFERENCE_COLOR = "var(--chart-reference)";

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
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

function formatAxisPrice(value: number) {
  return value.toLocaleString("en-PK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatVolume(value: number) {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return value.toFixed(0);
}

/**
 * Interactive SVG candlestick chart for PostgreSQL OHLC candles.
 *
 * The chart includes a price pane with candlesticks and a moving average, a
 * volume pane, price/time axes, a previous-close reference line and a
 * crosshair with an OHLC read-out. Numeric preview series are still supported
 * and fall back to an area line when no OHLC candles are available.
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
  const observerRef = useRef<ResizeObserver | null>(null);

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

  const hasCandles = Boolean(candles && candles.length > 0);
  const normalizedCandles: PriceCandle[] = hasCandles
    ? (candles as PriceCandle[])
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
      <div
        ref={attachContainerRef}
        className="flex h-56 w-full items-center justify-center rounded-lg border border-slate-200 bg-slate-50/70 text-xs text-slate-500 sm:h-64"
      >
        Loading simulated {timeframe} price history for {symbol}...
      </div>
    );
  }

  if (normalizedCandles.length === 0) {
    return (
      <div
        ref={attachContainerRef}
        className="flex h-56 w-full items-center justify-center rounded-lg border border-slate-200 bg-slate-50/70 text-xs text-slate-500 sm:h-64"
      >
        No simulated price history available for {symbol}.
      </div>
    );
  }

  const isLineMode = !hasCandles && (points?.length ?? 0) > 0;
  const showVolume =
    !isLineMode && normalizedCandles.some((candle) => candle.volume > 0);

  // Chart geometry. The viewBox width follows the rendered container so the
  // drawing stays legible on small screens; the height drops a little there too.
  const compact = chartWidth < 520;
  const width = chartWidth;
  const height = showVolume ? (compact ? 300 : 380) : compact ? 250 : 320;
  const marginTop = compact ? 14 : 18;
  const marginRight = compact ? 66 : 78;
  const marginBottom = compact ? 26 : 28;
  const marginLeft = compact ? 8 : 14;
  const volumeHeight = compact ? 42 : 56;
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

  const lows = normalizedCandles.map((candle) => candle.low);
  const highs = normalizedCandles.map((candle) => candle.high);
  const observedMin = Math.min(...lows);
  const observedMax = Math.max(...highs);

  const scaleMin = Math.min(
    observedMin,
    referencePrice ?? Number.POSITIVE_INFINITY
  );
  const scaleMax = Math.max(
    observedMax,
    referencePrice ?? Number.NEGATIVE_INFINITY
  );
  const rawRange = scaleMax - scaleMin || Math.max(scaleMax * 0.01, 1);
  const paddedMin = scaleMin - rawRange * 0.08;
  const paddedMax = scaleMax + rawRange * 0.08;

  const yPrice = (value: number) =>
    priceBottom -
    ((value - paddedMin) / (paddedMax - paddedMin)) * priceHeight;

  const slotWidth = plotWidth / normalizedCandles.length;
  const xAt = (index: number) => plotLeft + slotWidth * (index + 0.5);
  const bodyWidth = Math.max(2, Math.min(11, slotWidth * 0.62));

  const lastCandle = normalizedCandles[normalizedCandles.length - 1];
  const firstCandle = normalizedCandles[0];
  const seriesIsPositive = lastCandle.close >= firstCandle.close;

  const activeIdx =
    hoverIndex === null
      ? normalizedCandles.length - 1
      : clamp(hoverIndex, 0, normalizedCandles.length - 1);
  const activeCandle = normalizedCandles[activeIdx];
  const activeX = xAt(activeIdx);
  const activeY = yPrice(activeCandle.close);
  const activeIsPositive = activeCandle.close >= activeCandle.open;
  const activeColor = activeIsPositive ? UP_COLOR : DOWN_COLOR;
  const activeChange = activeCandle.close - activeCandle.open;
  const activeChangePercent =
    activeCandle.open !== 0 ? (activeChange / activeCandle.open) * 100 : 0;

  const maPeriod =
    normalizedCandles.length >= 20 ? 10 : normalizedCandles.length >= 8 ? 5 : 3;
  const maPath = (() => {
    if (isLineMode || normalizedCandles.length < maPeriod) return "";
    const points: { x: number; y: number }[] = [];
    let rollingSum = 0;

    normalizedCandles.forEach((candle, index) => {
      rollingSum += candle.close;
      if (index >= maPeriod) {
        rollingSum -= normalizedCandles[index - maPeriod].close;
      }
      if (index >= maPeriod - 1) {
        points.push({
          x: xAt(index),
          y: yPrice(rollingSum / maPeriod),
        });
      }
    });

    return points
      .map(
        (point, index) =>
          `${index === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.y.toFixed(
            2
          )}`
      )
      .join(" ");
  })();

  const lineCoords = normalizedCandles.map((candle, index) => ({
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
  const areaPath = !isLineMode
    ? ""
    : `${linePath} L ${lineCoords[lineCoords.length - 1].x.toFixed(2)} ${(
        priceBottom
      ).toFixed(2)} L ${lineCoords[0].x.toFixed(2)} ${priceBottom.toFixed(
        2
      )} Z`;
  const areaColor = seriesIsPositive ? UP_COLOR : DOWN_COLOR;
  const gradientId = `chart-area-${symbol}-${timeframe}`;

  const priceTicks = Array.from(
    { length: 5 },
    (_, index) => paddedMin + ((paddedMax - paddedMin) * index) / 4
  );

  const xTickIndexes = Array.from(
    new Set(
      (compact ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((ratio) =>
        Math.round((normalizedCandles.length - 1) * ratio)
      )
    )
  );

  const maxVolume = Math.max(
    ...normalizedCandles.map((candle) => candle.volume),
    1
  );
  const referenceY =
    referencePrice !== undefined ? yPrice(referencePrice) : null;
  const referenceVisible =
    referenceY !== null &&
    referenceY >= priceTop - 0.5 &&
    referenceY <= priceBottom + 0.5;

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relativeX = ((event.clientX - rect.left) / rect.width) * width;
    const index = Math.floor((relativeX - plotLeft) / slotWidth);
    setHoverIndex(clamp(index, 0, normalizedCandles.length - 1));
  };

  return (
    <div
      ref={attachContainerRef}
      className="w-full rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 sm:p-3"
    >
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-slate-700">
            Simulated Price Trend ({symbol} • {timeframe})
          </span>
          <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 shadow-2xs">
            {isLineMode ? "Line" : "Candles"}
          </span>
        </div>
        <span className="font-mono">
          Range: {formatPKR(observedMin)} – {formatPKR(observedMax)}
        </span>
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
        {!isLineMode && (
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
        {maPath && (
          <span className="flex items-center gap-1.5">
            <span
              className="inline-block h-0.5 w-4"
              style={{ backgroundColor: MA_COLOR }}
            />
            Moving average ({maPeriod})
          </span>
        )}
        {referenceVisible && (
          <span className="flex items-center gap-1.5">
            <span
              className="inline-block w-4 border-t border-dashed"
              style={{ borderColor: REFERENCE_COLOR }}
            />
            Previous close
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block w-full cursor-crosshair select-none"
        style={{ touchAction: "pan-y" }}
        role="img"
        aria-label={`Simulated price chart for ${symbol}`}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setHoverIndex(null)}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={areaColor} stopOpacity="0.24" />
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
                    : index === normalizedCandles.length - 1
                    ? "end"
                    : "middle"
                }
                className="fill-slate-400 text-[9px]"
              >
                {formatCandleLabel(
                  normalizedCandles[index].recordedAt,
                  timeframe
                )}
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
            {/* Keep the reference label in the axis gutter so it never sits on
                top of candles or the previous-close line itself. */}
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
              Prev {formatAxisPrice(referencePrice ?? 0)}
            </text>
          </g>
        )}

        {isLineMode ? (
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
          normalizedCandles.map((candle, index) => {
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

        {maPath && (
          <path
            d={maPath}
            fill="none"
            stroke={MA_COLOR}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="5 3"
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
            {normalizedCandles.map((candle, index) => {
              const barHeight =
                (candle.volume / maxVolume) * (volumeHeight - 8);
              const color = candle.close >= candle.open ? UP_COLOR : DOWN_COLOR;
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
              VOL {formatVolume(maxVolume)}
            </text>
          </g>
        )}

        {/* Crosshair and highlighted price */}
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

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-200/70 pt-2 font-mono text-[11px] text-slate-600">
        <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
          {hoverIndex !== null ? "Hovering" : "Latest"}
        </span>
        <span className="font-sans text-slate-500">
          {formatCandleLabel(activeCandle.recordedAt, timeframe)}
        </span>
        {!isLineMode && (
          <>
            <span>
              O <span className="font-semibold">{activeCandle.open.toFixed(2)}</span>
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
            style={{ color: activeIsPositive ? UP_COLOR : DOWN_COLOR }}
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
              Vol {formatVolume(activeCandle.volume)}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
