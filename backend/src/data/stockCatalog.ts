import { PriceTimeframe } from "@prisma/client";

/**
 * Shared PSX stock catalog.
 *
 * The seed and the price-refresh script both read this list, so the simulated
 * universe has a single source of truth. Prices track the latest PSX close and
 * the market simulator random-walks them between circuit breakers afterwards.
 */
export interface StockCatalogEntry {
  symbol: string;
  name: string;
  sector: string;
  price: number;
  volume: number;
}

export interface ExpandedStockEntry {
  symbol: string;
  name: string;
  sector: string;
  currentPrice: number;
  previousClose: number;
  openPrice: number;
  highPrice: number;
  lowPrice: number;
  volume: bigint;
}

export const STOCK_CATALOG: StockCatalogEntry[] = [
  { symbol: "OGDC", name: "Oil & Gas Development Co. Ltd.", sector: "Oil & Gas Exploration", price: 290.69, volume: 4_821_500 },
  { symbol: "PPL", name: "Pakistan Petroleum Ltd.", sector: "Oil & Gas Exploration", price: 207.13, volume: 3_910_400 },
  { symbol: "HBL", name: "Habib Bank Limited", sector: "Commercial Banks", price: 287.41, volume: 2_140_900 },
  { symbol: "MCB", name: "MCB Bank Limited", sector: "Commercial Banks", price: 385.91, volume: 942_100 },
  { symbol: "FFC", name: "Fauji Fertilizer Company Ltd.", sector: "Fertilizer", price: 576.35, volume: 1_685_200 },
  { symbol: "LUCK", name: "Lucky Cement Limited", sector: "Cement", price: 418.93, volume: 512_800 },
  { symbol: "HUBC", name: "The Hub Power Company Ltd.", sector: "Power Generation", price: 210.97, volume: 3_294_600 },
  { symbol: "ENGROH", name: "Engro Holdings Limited", sector: "Fertilizer", price: 302.58, volume: 1_120_300 },
  { symbol: "SYS", name: "Systems Limited", sector: "Technology & Communication", price: 117.86, volume: 785_400 },
  { symbol: "TRG", name: "TRG Pakistan Limited", sector: "Technology & Communication", price: 54.75, volume: 6_432_100 },
  { symbol: "UBL", name: "United Bank Limited", sector: "Commercial Banks", price: 294.99, volume: 1_900_000 },
  { symbol: "MEBL", name: "Meezan Bank Limited", sector: "Commercial Banks", price: 539.54, volume: 2_400_000 },
  { symbol: "BAHL", name: "Bank AL Habib Limited", sector: "Commercial Banks", price: 163.66, volume: 1_100_000 },
  { symbol: "ABL", name: "Allied Bank Limited", sector: "Commercial Banks", price: 170.11, volume: 850_000 },
  { symbol: "AKBL", name: "Askari Bank Limited", sector: "Commercial Banks", price: 111.51, volume: 1_350_000 },
  { symbol: "BOP", name: "The Bank of Punjab", sector: "Commercial Banks", price: 29.25, volume: 3_800_000 },
  { symbol: "NBP", name: "National Bank of Pakistan", sector: "Commercial Banks", price: 176.48, volume: 2_900_000 },
  { symbol: "FABL", name: "Faysal Bank Limited", sector: "Commercial Banks", price: 92.99, volume: 780_000 },
  { symbol: "BAFL", name: "Bank Alfalah Limited", sector: "Commercial Banks", price: 57.14, volume: 1_250_000 },
  { symbol: "POL", name: "Pakistan Oilfields Limited", sector: "Oil & Gas Exploration", price: 666.96, volume: 310_000 },
  { symbol: "MARI", name: "Mari Petroleum Company Limited", sector: "Oil & Gas Exploration", price: 693.8, volume: 180_000 },
  { symbol: "PSO", name: "Pakistan State Oil Company Limited", sector: "Oil & Gas Marketing", price: 353.17, volume: 2_100_000 },
  { symbol: "APL", name: "Attock Petroleum Limited", sector: "Oil & Gas Marketing", price: 564.39, volume: 220_000 },
  { symbol: "ATRL", name: "Attock Refinery Limited", sector: "Refinery", price: 874.34, volume: 480_000 },
  { symbol: "NRL", name: "National Refinery Limited", sector: "Refinery", price: 436.42, volume: 260_000 },
  { symbol: "SNGP", name: "Sui Northern Gas Pipelines Limited", sector: "Gas Distribution", price: 87.23, volume: 1_600_000 },
  { symbol: "SSGC", name: "Sui Southern Gas Company Limited", sector: "Gas Distribution", price: 22.95, volume: 1_250_000 },
  { symbol: "KEL", name: "K-Electric Limited", sector: "Power Generation", price: 5.83, volume: 15_000_000 },
  { symbol: "KAPCO", name: "Kot Addu Power Company Limited", sector: "Power Generation", price: 26.93, volume: 2_400_000 },
  { symbol: "NCPL", name: "Nishat Chunian Power Limited", sector: "Power Generation", price: 47.09, volume: 1_350_000 },
  { symbol: "PKGP", name: "Pakgen Power Limited", sector: "Power Generation", price: 31.56, volume: 250_000 },
  { symbol: "DGKC", name: "D.G. Khan Cement Company Limited", sector: "Cement", price: 202.69, volume: 1_650_000 },
  { symbol: "FCCL", name: "Fauji Cement Company Limited", sector: "Cement", price: 58.88, volume: 4_200_000 },
  { symbol: "MLCF", name: "Maple Leaf Cement Factory Limited", sector: "Cement", price: 103.68, volume: 2_700_000 },
  { symbol: "CHCC", name: "Cherat Cement Company Limited", sector: "Cement", price: 293.58, volume: 520_000 },
  { symbol: "PIOC", name: "Pioneer Cement Limited", sector: "Cement", price: 269.36, volume: 610_000 },
  { symbol: "POWER", name: "Power Cement Limited", sector: "Cement", price: 21.27, volume: 2_800_000 },
  { symbol: "EFERT", name: "Engro Fertilizers Limited", sector: "Fertilizer", price: 217.4, volume: 2_300_000 },
  { symbol: "FATIMA", name: "Fatima Fertilizer Company Limited", sector: "Fertilizer", price: 150, volume: 3_100_000 },
  { symbol: "NML", name: "Nishat Mills Limited", sector: "Textile Composite", price: 128.06, volume: 1_050_000 },
  { symbol: "NCL", name: "Nishat Chunian Limited", sector: "Textile Composite", price: 45.99, volume: 850_000 },
  { symbol: "GATM", name: "Gul Ahmed Textile Mills Limited", sector: "Textile Composite", price: 22.7, volume: 720_000 },
  { symbol: "ILP", name: "Interloop Limited", sector: "Textile Composite", price: 101.01, volume: 1_900_000 },
  { symbol: "INDU", name: "Indus Motor Company Limited", sector: "Automobile Assembler", price: 1829.2, volume: 210_000 },
  { symbol: "HCAR", name: "Honda Atlas Cars Pakistan Limited", sector: "Automobile Assembler", price: 195.18, volume: 380_000 },
  { symbol: "MTL", name: "Millat Tractors Limited", sector: "Automobile Assembler", price: 295.94, volume: 260_000 },
  { symbol: "ATLH", name: "Atlas Honda Limited", sector: "Automobile Assembler", price: 1625.61, volume: 190_000 },
  { symbol: "PTC", name: "Pakistan Telecommunication Company Limited", sector: "Technology & Communication", price: 43.29, volume: 4_500_000 },
  { symbol: "AVN", name: "Avanceon Limited", sector: "Technology & Communication", price: 24.99, volume: 1_100_000 },
  { symbol: "NETSOL", name: "NetSol Technologies Limited", sector: "Technology & Communication", price: 111.64, volume: 640_000 },
  { symbol: "AIRLINK", name: "Air Link Communication Limited", sector: "Technology & Communication", price: 108.98, volume: 1_850_000 },
  { symbol: "TELE", name: "Telecard Limited", sector: "Technology & Communication", price: 7, volume: 1_300_000 },
  { symbol: "WTL", name: "WorldCall Telecom Limited", sector: "Technology & Communication", price: 1.15, volume: 9_500_000 },
  { symbol: "PAEL", name: "Pak Elektron Limited", sector: "Engineering", price: 32.04, volume: 2_200_000 },
  { symbol: "SIEM", name: "Siemens Pakistan Engineering Company Limited", sector: "Engineering", price: 1558.1, volume: 14_000 },
  { symbol: "SEARL", name: "The Searle Company Limited", sector: "Pharmaceuticals", price: 77.58, volume: 1_400_000 },
  { symbol: "GLAXO", name: "GlaxoSmithKline Pakistan Limited", sector: "Pharmaceuticals", price: 332.22, volume: 260_000 },
  { symbol: "AGP", name: "AGP Limited", sector: "Pharmaceuticals", price: 151.65, volume: 380_000 },
  { symbol: "HINOON", name: "Highnoon Laboratories Limited", sector: "Pharmaceuticals", price: 968.78, volume: 90_000 },
  { symbol: "ABOT", name: "Abbott Laboratories Pakistan Limited", sector: "Pharmaceuticals", price: 1029.72, volume: 120_000 },
  { symbol: "FEROZ", name: "Ferozsons Laboratories Limited", sector: "Pharmaceuticals", price: 354.99, volume: 110_000 },
  { symbol: "NESTLE", name: "Nestlé Pakistan Limited", sector: "Food & Personal Care", price: 7080, volume: 12_000 },
  { symbol: "UPFL", name: "Unilever Pakistan Foods Limited", sector: "Food & Personal Care", price: 26278.35, volume: 2_500 },
  { symbol: "FCEPL", name: "FrieslandCampina Engro Pakistan Limited", sector: "Food & Personal Care", price: 157.33, volume: 450_000 },
  { symbol: "COLG", name: "Colgate-Palmolive Pakistan Limited", sector: "Food & Personal Care", price: 1270.51, volume: 25_000 },
  { symbol: "PAKT", name: "Pakistan Tobacco Company Limited", sector: "Tobacco", price: 1565, volume: 18_000 },
  { symbol: "LCI", name: "Lucky Core Industries Limited", sector: "Chemicals", price: 180.01, volume: 120_000 },
  { symbol: "EPCL", name: "Engro Polymer & Chemicals Limited", sector: "Chemicals", price: 33.02, volume: 1_900_000 },
  { symbol: "LOTCHEM", name: "Lotte Chemical Pakistan Limited", sector: "Chemicals", price: 25.21, volume: 2_800_000 },
  { symbol: "AICL", name: "Adamjee Insurance Company Limited", sector: "Insurance", price: 81.13, volume: 620_000 },
  { symbol: "JLICL", name: "Jubilee Life Insurance Company Limited", sector: "Insurance", price: 104.78, volume: 90_000 },
  { symbol: "EFUG", name: "EFU General Insurance Limited", sector: "Insurance", price: 121.69, volume: 75_000 },
  { symbol: "PSX", name: "Pakistan Stock Exchange Limited", sector: "Investment Companies", price: 42.02, volume: 1_200_000 },
  { symbol: "GHGL", name: "Ghani Glass Limited", sector: "Glass & Ceramics", price: 38.42, volume: 750_000 },
  { symbol: "TGL", name: "Tariq Glass Industries Limited", sector: "Glass & Ceramics", price: 190.83, volume: 310_000 },
  { symbol: "PKGS", name: "Packages Limited", sector: "Paper & Board", price: 629.71, volume: 85_000 },
  { symbol: "ASTL", name: "Amreli Steels Limited", sector: "Steel & Allied", price: 18.26, volume: 900_000 },
  { symbol: "ISL", name: "International Steels Limited", sector: "Steel & Allied", price: 81.52, volume: 620_000 },
];

function roundSeedPrice(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Expands a compact catalog row into full OHLC data. The derived values are
 * deterministic per symbol, so the seeded candles stay realistic without
 * repeating six nearly identical fields for every company.
 */
export function expandStockEntry(entry: StockCatalogEntry): ExpandedStockEntry {
  const seed = entry.symbol
    .split("")
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const driftPct = ((seed % 31) - 15) / 1000; // -1.5% to +1.5%
  const previousClose = roundSeedPrice(entry.price / (1 + driftPct));
  const openPrice = roundSeedPrice(
    previousClose * (1 + ((seed % 7) - 3) / 1000)
  );
  const highPrice = roundSeedPrice(
    Math.max(entry.price, openPrice) * (1 + 0.004 + (seed % 5) / 1000)
  );
  const lowPrice = roundSeedPrice(
    Math.min(entry.price, openPrice) * (1 - 0.004 - (seed % 4) / 1000)
  );

  return {
    symbol: entry.symbol,
    name: entry.name,
    sector: entry.sector,
    currentPrice: entry.price,
    previousClose,
    openPrice,
    highPrice,
    lowPrice,
    volume: BigInt(entry.volume),
  };
}

/**
 * Generates 30 deterministic daily simulated OHLC candles anchored to the
 * stock's currentPrice. Used when a symbol is first inserted.
 */
export function buildDailyCandles(
  stockId: string,
  stock: ExpandedStockEntry
) {
  const days = 30;
  const now = new Date();
  const baseDateUtc = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );
  const symbolSeed = stock.symbol
    .split("")
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

  let prevClose = Number((stock.previousClose * 0.93).toFixed(2));
  const candles = [];

  for (let i = days - 1; i >= 0; i--) {
    const recordedAt = new Date(baseDateUtc - i * 24 * 60 * 60 * 1000);
    const isToday = i === 0;

    if (isToday) {
      candles.push({
        stockId,
        timeframe: PriceTimeframe.D1,
        open: stock.openPrice,
        high: stock.highPrice,
        low: stock.lowPrice,
        close: stock.currentPrice,
        volume: stock.volume,
        recordedAt,
      });
      continue;
    }

    const progress = (days - 1 - i) / (days - 1);
    const target =
      stock.previousClose * 0.93 +
      (stock.previousClose - stock.previousClose * 0.93) * progress;
    const wave =
      Math.sin((i + symbolSeed * 0.2) * 0.75) * (stock.previousClose * 0.015);
    const close = Number(
      (i === 1 ? stock.previousClose : target + wave).toFixed(2)
    );
    const open = prevClose;
    const high = Number(
      (
        Math.max(open, close) *
        (1 + 0.008 + ((i + symbolSeed) % 3) * 0.003)
      ).toFixed(2)
    );
    const low = Number(
      (
        Math.min(open, close) *
        (1 - 0.008 - ((i + symbolSeed) % 2) * 0.003)
      ).toFixed(2)
    );
    const volFactor = 0.75 + ((i + symbolSeed) % 5) * 0.12;
    const volume = BigInt(Math.round(Number(stock.volume) * volFactor));

    candles.push({
      stockId,
      timeframe: PriceTimeframe.D1,
      open,
      high,
      low,
      close,
      volume,
      recordedAt,
    });

    prevClose = close;
  }

  return candles;
}
