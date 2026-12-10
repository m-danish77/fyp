import type { ChartTimeframe, IndexPreview, StockPreview } from "@/types/market";

export const INITIAL_VIRTUAL_CASH_PKR = 1_000_000;

export const FALLBACK_INDICES: IndexPreview[] = [
  {
    name: "KSE-100 (SIM)",
    value: 114285.4,
    change: 642.15,
    changePercent: 0.57,
    isSimulated: true,
  },
  {
    name: "KSE-30 (SIM)",
    value: 35840.25,
    change: -118.6,
    changePercent: -0.33,
    isSimulated: true,
  },
];

export const FALLBACK_STOCKS: StockPreview[] = [
  {
    symbol: "OGDC",
    name: "Oil & Gas Development Co. Ltd.",
    sector: "Oil & Gas Exploration",
    price: 238.4,
    previousClose: 234.1,
    open: 235.0,
    high: 240.25,
    low: 233.8,
    volume: 4821500,
    isSimulated: true,
  },
  {
    symbol: "PPL",
    name: "Pakistan Petroleum Ltd.",
    sector: "Oil & Gas Exploration",
    price: 186.75,
    previousClose: 184.2,
    open: 184.5,
    high: 188.1,
    low: 183.4,
    volume: 3910400,
    isSimulated: true,
  },
  {
    symbol: "HBL",
    name: "Habib Bank Limited",
    sector: "Commercial Banks",
    price: 168.9,
    previousClose: 170.5,
    open: 170.2,
    high: 171.0,
    low: 167.85,
    volume: 2140900,
    isSimulated: true,
  },
  {
    symbol: "MCB",
    name: "MCB Bank Limited",
    sector: "Commercial Banks",
    price: 274.5,
    previousClose: 271.0,
    open: 271.5,
    high: 275.8,
    low: 270.4,
    volume: 942100,
    isSimulated: true,
  },
  {
    symbol: "FFC",
    name: "Fauji Fertilizer Company Ltd.",
    sector: "Fertilizer",
    price: 362.15,
    previousClose: 356.8,
    open: 357.5,
    high: 364.0,
    low: 356.1,
    volume: 1685200,
    isSimulated: true,
  },
  {
    symbol: "LUCK",
    name: "Lucky Cement Limited",
    sector: "Cement",
    price: 1185.0,
    previousClose: 1192.5,
    open: 1190.0,
    high: 1196.0,
    low: 1179.5,
    volume: 512800,
    isSimulated: true,
  },
  {
    symbol: "HUBC",
    name: "The Hub Power Company Ltd.",
    sector: "Power Generation",
    price: 142.3,
    previousClose: 139.9,
    open: 140.1,
    high: 143.5,
    low: 139.6,
    volume: 3294600,
    isSimulated: true,
  },
];

/**
 * Generates deterministic simulated chart points anchored between previousClose and current price
 * so Step 1 chart previews stay consistent across server/client renders.
 */
export function buildSimulatedSeries(
  stock: StockPreview,
  timeframe: ChartTimeframe
): number[] {
  const counts: Record<ChartTimeframe, number> = {
    "1D": 16,
    "1W": 20,
    "1M": 24,
  };
  const count = counts[timeframe];
  const spread = Math.max(stock.high - stock.low, stock.price * 0.015);
  const baseStart =
    timeframe === "1D"
      ? stock.previousClose
      : stock.previousClose * (timeframe === "1W" ? 0.985 : 0.96);

  const seedOffset = stock.symbol
    .split("")
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

  return Array.from({ length: count }, (_, idx) => {
    if (idx === count - 1) return stock.price;
    const progress = idx / (count - 1);
    const linear = baseStart + (stock.price - baseStart) * progress;
    const wave =
      Math.sin((idx + seedOffset * 0.3) * 0.85) * spread * 0.25 +
      Math.cos((idx + seedOffset) * 0.45) * spread * 0.12;
    return Number((linear + wave * (1 - progress * 0.6)).toFixed(2));
  });
}

export function formatPKR(value: number): string {
  return `Rs. ${value.toLocaleString("en-PK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
