export interface PreviewStock {
  symbol: string;
  name: string;
  sector: string;
  price: number;
  previousClose: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  isSimulated: true;
}

export interface PreviewIndex {
  name: string;
  value: number;
  change: number;
  changePercent: number;
  isSimulated: true;
}

/**
 * Simulated PSX-inspired market preview data used in Step 1 before
 * PostgreSQL seeding (Step 2) and the live simulation engine (Step 9).
 */
export const SAMPLE_INDICES: PreviewIndex[] = [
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

export const SAMPLE_STOCKS: PreviewStock[] = [
  {
    symbol: "OGDC",
    name: "Oil & Gas Development Co. Ltd.",
    sector: "Oil & Gas Exploration",
    price: 290.69,
    previousClose: 293.33,
    open: 293.92,
    high: 295.1,
    low: 289.24,
    volume: 4821500,
    isSimulated: true,
  },
  {
    symbol: "PPL",
    name: "Pakistan Petroleum Ltd.",
    sector: "Oil & Gas Exploration",
    price: 207.13,
    previousClose: 206.3,
    open: 206.71,
    high: 208.17,
    low: 205.88,
    volume: 3910400,
    isSimulated: true,
  },
  {
    symbol: "HBL",
    name: "Habib Bank Limited",
    sector: "Commercial Banks",
    price: 287.41,
    previousClose: 283.72,
    open: 284.0,
    high: 289.71,
    low: 282.3,
    volume: 2140900,
    isSimulated: true,
  },
  {
    symbol: "MCB",
    name: "MCB Bank Limited",
    sector: "Commercial Banks",
    price: 385.91,
    previousClose: 382.47,
    open: 381.32,
    high: 387.45,
    low: 379.03,
    volume: 942100,
    isSimulated: true,
  },
  {
    symbol: "FFC",
    name: "Fauji Fertilizer Company Ltd.",
    sector: "Fertilizer",
    price: 576.35,
    previousClose: 572.91,
    open: 573.48,
    high: 579.81,
    low: 569.47,
    volume: 1685200,
    isSimulated: true,
  },
  {
    symbol: "LUCK",
    name: "Lucky Cement Limited",
    sector: "Cement",
    price: 418.93,
    previousClose: 415.19,
    open: 414.77,
    high: 421.86,
    low: 411.87,
    volume: 512800,
    isSimulated: true,
  },
  {
    symbol: "HUBC",
    name: "The Hub Power Company Ltd.",
    sector: "Power Generation",
    price: 210.97,
    previousClose: 211.82,
    open: 211.82,
    high: 212.67,
    low: 209.7,
    volume: 3294600,
    isSimulated: true,
  },
];
