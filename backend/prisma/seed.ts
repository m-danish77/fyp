import bcrypt from "bcryptjs";
import {
  PriceTimeframe,
  Prisma,
  PrismaClient,
  TransactionType,
  UserRole,
} from "@prisma/client";

const prisma = new PrismaClient();

const DEFAULT_ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? "admin@psxsim.test";
const DEFAULT_ADMIN_PASSWORD =
  process.env.SEED_ADMIN_PASSWORD ?? "Admin@123456";

interface SeedStockInput {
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

const SEED_STOCKS: SeedStockInput[] = [
  {
    symbol: "OGDC",
    name: "Oil & Gas Development Co. Ltd.",
    sector: "Oil & Gas Exploration",
    currentPrice: 238.4,
    previousClose: 234.1,
    openPrice: 235.0,
    highPrice: 240.25,
    lowPrice: 233.8,
    volume: 4821500n,
  },
  {
    symbol: "PPL",
    name: "Pakistan Petroleum Ltd.",
    sector: "Oil & Gas Exploration",
    currentPrice: 186.75,
    previousClose: 184.2,
    openPrice: 184.5,
    highPrice: 188.1,
    lowPrice: 183.4,
    volume: 3910400n,
  },
  {
    symbol: "HBL",
    name: "Habib Bank Limited",
    sector: "Commercial Banks",
    currentPrice: 168.9,
    previousClose: 170.5,
    openPrice: 170.2,
    highPrice: 171.0,
    lowPrice: 167.85,
    volume: 2140900n,
  },
  {
    symbol: "MCB",
    name: "MCB Bank Limited",
    sector: "Commercial Banks",
    currentPrice: 274.5,
    previousClose: 271.0,
    openPrice: 271.5,
    highPrice: 275.8,
    lowPrice: 270.4,
    volume: 942100n,
  },
  {
    symbol: "FFC",
    name: "Fauji Fertilizer Company Ltd.",
    sector: "Fertilizer",
    currentPrice: 362.15,
    previousClose: 356.8,
    openPrice: 357.5,
    highPrice: 364.0,
    lowPrice: 356.1,
    volume: 1685200n,
  },
  {
    symbol: "LUCK",
    name: "Lucky Cement Limited",
    sector: "Cement",
    currentPrice: 1185.0,
    previousClose: 1192.5,
    openPrice: 1190.0,
    highPrice: 1196.0,
    lowPrice: 1179.5,
    volume: 512800n,
  },
  {
    symbol: "HUBC",
    name: "The Hub Power Company Ltd.",
    sector: "Power Generation",
    currentPrice: 142.3,
    previousClose: 139.9,
    openPrice: 140.1,
    highPrice: 143.5,
    lowPrice: 139.6,
    volume: 3294600n,
  },
  {
    symbol: "ENGRO",
    name: "Engro Corporation Limited",
    sector: "Fertilizer",
    currentPrice: 412.8,
    previousClose: 408.5,
    openPrice: 409.0,
    highPrice: 415.2,
    lowPrice: 407.9,
    volume: 1120300n,
  },
  {
    symbol: "SYS",
    name: "Systems Limited",
    sector: "Technology & Communication",
    currentPrice: 548.25,
    previousClose: 541.0,
    openPrice: 542.5,
    highPrice: 551.0,
    lowPrice: 540.2,
    volume: 785400n,
  },
  {
    symbol: "TRG",
    name: "TRG Pakistan Limited",
    sector: "Technology & Communication",
    currentPrice: 64.9,
    previousClose: 66.15,
    openPrice: 66.0,
    highPrice: 66.8,
    lowPrice: 64.2,
    volume: 6432100n,
  },
];

interface CompactSeedStock {
  symbol: string;
  name: string;
  sector: string;
  price: number;
  volume: number;
}

function roundSeedPrice(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Expands a compact stock row into full OHLC data. The derived values are
 * deterministic per symbol, so the seeded candles stay realistic without
 * repeating six nearly identical fields for every company.
 */
function expandSeedStock(input: CompactSeedStock): SeedStockInput {
  const seed = input.symbol
    .split("")
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const driftPct = ((seed % 31) - 15) / 1000; // -1.5% to +1.5%
  const previousClose = roundSeedPrice(input.price / (1 + driftPct));
  const openPrice = roundSeedPrice(
    previousClose * (1 + ((seed % 7) - 3) / 1000)
  );
  const highPrice = roundSeedPrice(
    Math.max(input.price, openPrice) * (1 + 0.004 + (seed % 5) / 1000)
  );
  const lowPrice = roundSeedPrice(
    Math.min(input.price, openPrice) * (1 - 0.004 - (seed % 4) / 1000)
  );

  return {
    symbol: input.symbol,
    name: input.name,
    sector: input.sector,
    currentPrice: input.price,
    previousClose,
    openPrice,
    highPrice,
    lowPrice,
    volume: BigInt(input.volume),
  };
}

/**
 * 70 additional PSX-inspired equities, bringing the seeded universe to 80.
 * Prices are simulated but kept in realistic PKR ranges per sector.
 */
const ADDITIONAL_SEED_STOCKS: SeedStockInput[] = (
  [
    // Commercial Banks
    { symbol: "UBL", name: "United Bank Limited", sector: "Commercial Banks", price: 352.0, volume: 1_900_000 },
    { symbol: "MEBL", name: "Meezan Bank Limited", sector: "Commercial Banks", price: 268.5, volume: 2_400_000 },
    { symbol: "BAHL", name: "Bank AL Habib Limited", sector: "Commercial Banks", price: 118.4, volume: 1_100_000 },
    { symbol: "ABL", name: "Allied Bank Limited", sector: "Commercial Banks", price: 142.6, volume: 850_000 },
    { symbol: "AKBL", name: "Askari Bank Limited", sector: "Commercial Banks", price: 58.9, volume: 1_350_000 },
    { symbol: "BOP", name: "The Bank of Punjab", sector: "Commercial Banks", price: 12.8, volume: 3_800_000 },
    { symbol: "NBP", name: "National Bank of Pakistan", sector: "Commercial Banks", price: 42.5, volume: 2_900_000 },
    { symbol: "FABL", name: "Faysal Bank Limited", sector: "Commercial Banks", price: 66.7, volume: 780_000 },
    { symbol: "BAFL", name: "Bank Alfalah Limited", sector: "Commercial Banks", price: 82.4, volume: 1_250_000 },
    // Oil & Gas
    { symbol: "POL", name: "Pakistan Oilfields Limited", sector: "Oil & Gas Exploration", price: 720.5, volume: 310_000 },
    { symbol: "MARI", name: "Mari Petroleum Company Limited", sector: "Oil & Gas Exploration", price: 3150.0, volume: 180_000 },
    { symbol: "PSO", name: "Pakistan State Oil Company Limited", sector: "Oil & Gas Marketing", price: 382.5, volume: 2_100_000 },
    { symbol: "APL", name: "Attock Petroleum Limited", sector: "Oil & Gas Marketing", price: 612.0, volume: 220_000 },
    { symbol: "ATRL", name: "Attock Refinery Limited", sector: "Refinery", price: 335.0, volume: 480_000 },
    { symbol: "NRL", name: "National Refinery Limited", sector: "Refinery", price: 285.6, volume: 260_000 },
    { symbol: "SNGP", name: "Sui Northern Gas Pipelines Limited", sector: "Gas Distribution", price: 78.4, volume: 1_600_000 },
    { symbol: "SSGC", name: "Sui Southern Gas Company Limited", sector: "Gas Distribution", price: 42.2, volume: 1_250_000 },
    // Power
    { symbol: "KEL", name: "K-Electric Limited", sector: "Power Generation", price: 4.65, volume: 15_000_000 },
    { symbol: "KAPCO", name: "Kot Addu Power Company Limited", sector: "Power Generation", price: 42.8, volume: 2_400_000 },
    { symbol: "NCPL", name: "Nishat Chunian Power Limited", sector: "Power Generation", price: 26.4, volume: 1_350_000 },
    // Cement
    { symbol: "DGKC", name: "D.G. Khan Cement Company Limited", sector: "Cement", price: 112.4, volume: 1_650_000 },
    { symbol: "FCCL", name: "Fauji Cement Company Limited", sector: "Cement", price: 38.7, volume: 4_200_000 },
    { symbol: "MLCF", name: "Maple Leaf Cement Factory Limited", sector: "Cement", price: 56.3, volume: 2_700_000 },
    { symbol: "CHCC", name: "Cherat Cement Company Limited", sector: "Cement", price: 192.5, volume: 520_000 },
    { symbol: "PIOC", name: "Pioneer Cement Limited", sector: "Cement", price: 148.2, volume: 610_000 },
    { symbol: "POWER", name: "Power Cement Limited", sector: "Cement", price: 8.9, volume: 2_800_000 },
    // Fertilizer
    { symbol: "EFERT", name: "Engro Fertilizers Limited", sector: "Fertilizer", price: 218.4, volume: 2_300_000 },
    { symbol: "FATIMA", name: "Fatima Fertilizer Company Limited", sector: "Fertilizer", price: 62.5, volume: 3_100_000 },
    { symbol: "FFBL", name: "Fauji Fertilizer Bin Qasim Limited", sector: "Fertilizer", price: 53.8, volume: 2_600_000 },
    // Textile
    { symbol: "NML", name: "Nishat Mills Limited", sector: "Textile Composite", price: 88.5, volume: 1_050_000 },
    { symbol: "NCL", name: "Nishat Chunian Limited", sector: "Textile Composite", price: 42.6, volume: 850_000 },
    { symbol: "GATM", name: "Gul Ahmed Textile Mills Limited", sector: "Textile Composite", price: 34.8, volume: 720_000 },
    { symbol: "ILP", name: "Interloop Limited", sector: "Textile Composite", price: 68.4, volume: 1_900_000 },
    // Automobile
    { symbol: "INDU", name: "Indus Motor Company Limited", sector: "Automobile Assembler", price: 1850.0, volume: 210_000 },
    { symbol: "HCAR", name: "Honda Atlas Cars Pakistan Limited", sector: "Automobile Assembler", price: 320.5, volume: 380_000 },
    { symbol: "PSMC", name: "Pak Suzuki Motor Company Limited", sector: "Automobile Assembler", price: 125.4, volume: 540_000 },
    { symbol: "MTL", name: "Millat Tractors Limited", sector: "Automobile Assembler", price: 715.0, volume: 260_000 },
    { symbol: "ATLH", name: "Atlas Honda Limited", sector: "Automobile Assembler", price: 780.5, volume: 190_000 },
    // Technology & Communication
    { symbol: "PTC", name: "Pakistan Telecommunication Company Limited", sector: "Technology & Communication", price: 18.6, volume: 4_500_000 },
    { symbol: "AVN", name: "Avanceon Limited", sector: "Technology & Communication", price: 62.4, volume: 1_100_000 },
    { symbol: "NETSOL", name: "NetSol Technologies Limited", sector: "Technology & Communication", price: 118.7, volume: 640_000 },
    { symbol: "AIRLINK", name: "Air Link Communication Limited", sector: "Technology & Communication", price: 78.5, volume: 1_850_000 },
    { symbol: "TELE", name: "Telecard Limited", sector: "Technology & Communication", price: 12.4, volume: 1_300_000 },
    { symbol: "WTL", name: "WorldCall Telecom Limited", sector: "Technology & Communication", price: 1.42, volume: 9_500_000 },
    // Engineering
    { symbol: "PAEL", name: "Pak Elektron Limited", sector: "Engineering", price: 28.6, volume: 2_200_000 },
    { symbol: "SIEM", name: "Siemens Pakistan Engineering Company Limited", sector: "Engineering", price: 880.0, volume: 14_000 },
    // Pharmaceuticals
    { symbol: "SEARL", name: "The Searle Company Limited", sector: "Pharmaceuticals", price: 68.4, volume: 1_400_000 },
    { symbol: "GLAXO", name: "GlaxoSmithKline Pakistan Limited", sector: "Pharmaceuticals", price: 185.0, volume: 260_000 },
    { symbol: "AGP", name: "AGP Limited", sector: "Pharmaceuticals", price: 92.6, volume: 380_000 },
    { symbol: "HINOON", name: "Highnoon Laboratories Limited", sector: "Pharmaceuticals", price: 720.0, volume: 90_000 },
    { symbol: "ABOT", name: "Abbott Laboratories Pakistan Limited", sector: "Pharmaceuticals", price: 640.5, volume: 120_000 },
    { symbol: "FEROZ", name: "Ferozsons Laboratories Limited", sector: "Pharmaceuticals", price: 340.0, volume: 110_000 },
    // Food & Personal Care
    { symbol: "NESTLE", name: "Nestlé Pakistan Limited", sector: "Food & Personal Care", price: 7250.0, volume: 12_000 },
    { symbol: "UPFL", name: "Unilever Pakistan Foods Limited", sector: "Food & Personal Care", price: 21500.0, volume: 2_500 },
    { symbol: "FCEPL", name: "FrieslandCampina Engro Pakistan Limited", sector: "Food & Personal Care", price: 78.6, volume: 450_000 },
    { symbol: "COLG", name: "Colgate-Palmolive Pakistan Limited", sector: "Food & Personal Care", price: 1180.0, volume: 25_000 },
    // Tobacco
    { symbol: "PAKT", name: "Pakistan Tobacco Company Limited", sector: "Tobacco", price: 1250.0, volume: 18_000 },
    // Chemicals
    { symbol: "ICI", name: "ICI Pakistan Limited", sector: "Chemicals", price: 810.0, volume: 120_000 },
    { symbol: "EPCL", name: "Engro Polymer & Chemicals Limited", sector: "Chemicals", price: 48.5, volume: 1_900_000 },
    { symbol: "LOTCHEM", name: "Lotte Chemical Pakistan Limited", sector: "Chemicals", price: 22.8, volume: 2_800_000 },
    // Insurance
    { symbol: "AICL", name: "Adamjee Insurance Company Limited", sector: "Insurance", price: 48.6, volume: 620_000 },
    { symbol: "JLICL", name: "Jubilee Life Insurance Company Limited", sector: "Insurance", price: 132.6, volume: 90_000 },
    { symbol: "EFUG", name: "EFU General Insurance Limited", sector: "Insurance", price: 118.0, volume: 75_000 },
    // Investment Companies
    { symbol: "DAWH", name: "Dawood Hercules Corporation Limited", sector: "Investment Companies", price: 162.4, volume: 380_000 },
    { symbol: "PSX", name: "Pakistan Stock Exchange Limited", sector: "Investment Companies", price: 12.6, volume: 1_200_000 },
    // Glass & Ceramics
    { symbol: "GHGL", name: "Ghani Glass Limited", sector: "Glass & Ceramics", price: 42.5, volume: 750_000 },
    { symbol: "TGL", name: "Tariq Glass Industries Limited", sector: "Glass & Ceramics", price: 92.8, volume: 310_000 },
    // Paper & Board
    { symbol: "PKGP", name: "Packages Limited", sector: "Paper & Board", price: 540.0, volume: 85_000 },
    // Steel & Allied
    { symbol: "ASTL", name: "Amreli Steels Limited", sector: "Steel & Allied", price: 28.4, volume: 900_000 },
    { symbol: "ISL", name: "International Steels Limited", sector: "Steel & Allied", price: 62.6, volume: 620_000 },
  ] satisfies CompactSeedStock[]
).map(expandSeedStock);

const ALL_SEED_STOCKS: SeedStockInput[] = [
  ...SEED_STOCKS,
  ...ADDITIONAL_SEED_STOCKS,
];

/**
 * Generates 30 deterministic daily simulated OHLC candles anchored to the stock's currentPrice.
 */
function buildDailyCandles(stockId: string, stock: SeedStockInput) {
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
    const wave = Math.sin((i + symbolSeed * 0.2) * 0.75) * (stock.previousClose * 0.015);
    const close = Number((i === 1 ? stock.previousClose : target + wave).toFixed(2));
    const open = prevClose;
    const high = Number(
      (Math.max(open, close) * (1 + 0.008 + ((i + symbolSeed) % 3) * 0.003)).toFixed(2)
    );
    const low = Number(
      (Math.min(open, close) * (1 - 0.008 - ((i + symbolSeed) % 2) * 0.003)).toFixed(2)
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

async function main() {
  await prisma.marketSetting.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      isMarketOpen: true,
      mode: "SIMULATION",
    },
  });

  // Idempotently ensure a default academic demo ADMIN account exists.
  const normalizedAdminEmail = DEFAULT_ADMIN_EMAIL.trim().toLowerCase();
  const existingAdmin = await prisma.user.findUnique({
    where: { email: normalizedAdminEmail },
    select: { id: true },
  });

  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(DEFAULT_ADMIN_PASSWORD, 10);
    const startingBalance = new Prisma.Decimal("1000000.00");
    await prisma.$transaction(async (tx) => {
      const adminUser = await tx.user.create({
        data: {
          email: normalizedAdminEmail,
          passwordHash,
          fullName: "Platform Administrator",
          role: UserRole.ADMIN,
          isActive: true,
          isVerified: true,
        },
      });

      const account = await tx.account.create({
        data: {
          userId: adminUser.id,
          balance: startingBalance,
          currency: "PKR",
        },
      });

      await tx.transaction.create({
        data: {
          accountId: account.id,
          userId: adminUser.id,
          type: TransactionType.INITIAL_CREDIT,
          amount: startingBalance,
          balanceBefore: new Prisma.Decimal("0.00"),
          balanceAfter: startingBalance,
          description: "Starting virtual balance for seeded Admin account",
        },
      });
    });
  }

  // Only seed market prices and history for stocks that do not exist yet.
  // Re-running the seed (e.g. on every container start) must never overwrite
  // live simulated prices, volumes, or the current trading day's candles.
  const existingSymbols = new Set(
    (
      await prisma.stock.findMany({
        select: { symbol: true },
      })
    ).map((row) => row.symbol)
  );

  for (const item of ALL_SEED_STOCKS) {
    const stock = await prisma.stock.upsert({
      where: { symbol: item.symbol },
      update: {
        name: item.name,
        sector: item.sector,
        isSimulated: true,
      },
      create: {
        symbol: item.symbol,
        name: item.name,
        sector: item.sector,
        currentPrice: item.currentPrice,
        previousClose: item.previousClose,
        openPrice: item.openPrice,
        highPrice: item.highPrice,
        lowPrice: item.lowPrice,
        volume: item.volume,
        isActive: true,
        isSimulated: true,
      },
    });

    if (!existingSymbols.has(item.symbol)) {
      const candles = buildDailyCandles(stock.id, item);
      await prisma.priceHistory.createMany({
        data: candles,
        skipDuplicates: true,
      });
    }
  }

  const totalStocks = await prisma.stock.count();
  const totalCandles = await prisma.priceHistory.count();
  console.log(
    `[Seed Complete] Stocks: ${totalStocks}, PriceHistory candles: ${totalCandles}`
  );
}

main()
  .catch((err) => {
    console.error("[Seed Error]", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
