import { SAMPLE_INDICES } from "../../data/sampleStocks";
import type { MarketIndexQuote, MarketQuote } from "./types";

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function buildSimulatedIndices(
  quotes: MarketQuote[]
): MarketIndexQuote[] {
  if (quotes.length === 0) {
    return SAMPLE_INDICES;
  }

  const avgPct =
    quotes.reduce((acc, q) => acc + q.changePercent, 0) / quotes.length;

  return SAMPLE_INDICES.map((baseIdx, idx) => {
    const baseClose = baseIdx.value - baseIdx.change;
    const multiplier = idx === 0 ? 1 : 1.08;
    const pct = round2(avgPct * multiplier);
    const value = round2(baseClose * (1 + pct / 100));
    const change = round2(value - baseClose);
    return {
      name: baseIdx.name,
      value,
      change,
      changePercent: pct,
      isSimulated: true,
    };
  });
}
