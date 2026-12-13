import bcrypt from "bcryptjs";
import {
  Prisma,
  PrismaClient,
  TransactionType,
  UserRole,
} from "@prisma/client";
import {
  buildDailyCandles,
  expandStockEntry,
  STOCK_CATALOG,
} from "../src/data/stockCatalog";

const prisma = new PrismaClient();

const DEFAULT_ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? "admin@psxsim.test";
const DEFAULT_ADMIN_PASSWORD =
  process.env.SEED_ADMIN_PASSWORD ?? "Admin@123456";

const ALL_SEED_STOCKS = STOCK_CATALOG.map(expandStockEntry);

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
