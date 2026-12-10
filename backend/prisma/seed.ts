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

  for (const item of SEED_STOCKS) {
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
