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
