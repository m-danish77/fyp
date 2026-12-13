import "dotenv/config";
import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PriceTimeframe, Prisma, PrismaClient } from "@prisma/client";
import {
  buildDailyCandles,
  expandStockEntry,
  STOCK_CATALOG,
} from "../src/data/stockCatalog";

/**
 * One-off market data refresh.
 *
 * Applies the prices in `src/data/stockCatalog.ts` to an existing database:
 * - updates prices/names/sectors for known symbols,
 * - inserts new symbols with their initial daily history,
 * - re-syncs today's D1/M15 candles so charts agree with the quote,
 * - deactivates symbols that are no longer in the catalog.
 *
 * Dry-run by default. Pass `--apply` to write. A JSON backup of the current
 * stock rows is written before any change.
 */
const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");

const M15_MS = 15 * 60 * 1000;

// Start of the current 15-minute bucket, in UTC, as a plain timestamp. The
// bounds are derived in SQL so no timezone conversion can shift the boundary
// (a bound JS Date would be compared as timestamptz against a timestamp column).
const CURRENT_BUCKET_SQL = `
  date_trunc('hour', now() AT TIME ZONE 'UTC')
  + (floor(extract(minute from now() AT TIME ZONE 'UTC') / 15)
    * interval '15 minutes')
`;

/**
 * Drops intraday slices recorded earlier today. Those candles are written by
 * the live simulator against the old price scale (and can mix scales within a
 * single candle), so rebasing them would produce spikes. The current bucket is
 * re-upserted from the catalog instead, and the day chart falls back to the
 * synthetic model until enough clean buckets exist.
 */
const DELETE_STALE_INTRADAY_SQL = `
  DELETE FROM price_history
  WHERE timeframe::text = 'M15'
    AND recorded_at >= (now() AT TIME ZONE 'UTC')::date
    AND recorded_at < ${CURRENT_BUCKET_SQL}
`;

/**
 * Scales every D1/M15 candle older than the current session by the ratio
 * between the catalog previous close and the last recorded daily close.
 */
const REBASE_HISTORY_SQL = `
  UPDATE price_history ph
  SET open = ROUND(ph.open * (s.previous_close / l.close), 2),
      high = ROUND(ph.high * (s.previous_close / l.close), 2),
      low = ROUND(ph.low * (s.previous_close / l.close), 2),
      close = ROUND(ph.close * (s.previous_close / l.close), 2)
  FROM (
    SELECT DISTINCT ON (q.stock_id) q.stock_id, q.close
    FROM price_history q
    WHERE q.timeframe::text = 'D1'
      AND q.recorded_at < (now() AT TIME ZONE 'UTC')::date
    ORDER BY q.stock_id, q.recorded_at DESC
  ) l
  JOIN stocks s ON s.id = l.stock_id
  WHERE ph.stock_id = l.stock_id
    AND l.close > 0
    AND (
      (ph.timeframe::text = 'D1'
        AND ph.recorded_at < (now() AT TIME ZONE 'UTC')::date)
      OR
      (ph.timeframe::text = 'M15'
        AND ph.recorded_at < ${CURRENT_BUCKET_SQL})
    )
`;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * The production market simulator writes the same stock rows every tick, so a
 * refresh can hit Postgres deadlocks (40P01). Those are transient: retry the
 * batch with a short backoff instead of failing the whole run.
 */
function isTransientWriteError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes("40P01") ||
    message.includes("deadlock detected") ||
    message.includes("could not serialize") ||
    message.includes("deadlock") ||
    message.includes("write conflict")
  );
}

async function runBatch(
  batch: Array<() => Prisma.PrismaPromise<unknown>>
): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await prisma.$transaction(batch.map((operation) => operation()));
      return;
    } catch (error) {
      if (attempt >= 8 || !isTransientWriteError(error)) throw error;
      console.warn(
        `[Refresh] transient write conflict (attempt ${attempt}); retrying...`
      );
      await sleep(300 * attempt);
    }
  }
}

async function withRetry<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (attempt >= 8 || !isTransientWriteError(error)) throw error;
      console.warn(
        `[Refresh] transient write conflict (attempt ${attempt}); retrying...`
      );
      await sleep(300 * attempt);
    }
  }
}

function dayBucket(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
}

function m15Bucket(date: Date): Date {
  return new Date(Math.floor(date.getTime() / M15_MS) * M15_MS);
}

async function main() {
  const existing = await prisma.stock.findMany({ orderBy: { symbol: "asc" } });
  const bySymbol = new Map(existing.map((stock) => [stock.symbol, stock]));
  const catalogSymbols = new Set(STOCK_CATALOG.map((entry) => entry.symbol));

  const backupDir =
    process.env.PRICE_REFRESH_BACKUP_DIR ??
    path.join(os.tmpdir(), "opencode");
  await mkdir(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = path.join(backupDir, `psx-stock-backup-${stamp}.json`);
  await writeFile(
    backupPath,
    JSON.stringify(
      existing,
      (_key, value) => (typeof value === "bigint" ? value.toString() : value),
      2
    )
  );

  const missing = STOCK_CATALOG.filter((entry) => !bySymbol.has(entry.symbol));
  const updates = STOCK_CATALOG.filter((entry) => bySymbol.has(entry.symbol));
  const deactivate = existing.filter(
    (stock) => stock.isActive && !catalogSymbols.has(stock.symbol)
  );

  console.log(
    `[Refresh] catalog=${STOCK_CATALOG.length} update=${updates.length} create=${missing.length} deactivate=${deactivate.length}`
  );
  console.log(`[Refresh] backup: ${backupPath}`);
  if (missing.length) {
    console.log(`[Refresh] new symbols: ${missing.map((e) => e.symbol).join(", ")}`);
  }
  if (deactivate.length) {
    console.log(
      `[Refresh] will deactivate: ${deactivate.map((s) => s.symbol).join(", ")}`
    );
  }

  if (!APPLY) {
    const sample = STOCK_CATALOG.slice(0, 5).map((entry) => ({
      symbol: entry.symbol,
      price: entry.price,
      previous: bySymbol.get(entry.symbol)
        ? Number(bySymbol.get(entry.symbol)!.currentPrice)
        : null,
    }));
    console.log("[Refresh] dry run. Sample:", sample);
    console.log("[Refresh] re-run with --apply to write changes.");
    return;
  }

  const now = new Date();
  const d1 = dayBucket(now);
  const m15 = m15Bucket(now);

  // 1) Insert symbols that do not exist yet, with 30 days of daily history.
  for (const entry of missing) {
    const item = expandStockEntry(entry);
    const stock = await withRetry(() =>
      prisma.stock.upsert({
        where: { symbol: item.symbol },
        update: {},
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
      })
    );
    await withRetry(() =>
      prisma.priceHistory.createMany({
        data: buildDailyCandles(stock.id, item),
        skipDuplicates: true,
      })
    );
    console.log(`[Refresh] created ${item.symbol}`);
  }

  // 2) Update existing rows and re-sync today's candles in batched writes.
  const operations: Array<() => Prisma.PrismaPromise<unknown>> = [];
  for (const entry of updates) {
    const item = expandStockEntry(entry);
    const current = bySymbol.get(entry.symbol)!;
    const todayVolume = current.volume > 0n ? current.volume : item.volume;

    operations.push(
      () =>
        prisma.stock.update({
          where: { symbol: item.symbol },
          data: {
            name: item.name,
            sector: item.sector,
            currentPrice: item.currentPrice,
            previousClose: item.previousClose,
            openPrice: item.openPrice,
            highPrice: item.highPrice,
            lowPrice: item.lowPrice,
            isActive: true,
            isSimulated: true,
          },
        }),
      () =>
        prisma.priceHistory.upsert({
          where: {
            stockId_timeframe_recordedAt: {
              stockId: current.id,
              timeframe: PriceTimeframe.D1,
              recordedAt: d1,
            },
          },
          update: {
            open: item.openPrice,
            high: item.highPrice,
            low: item.lowPrice,
            close: item.currentPrice,
          },
          create: {
            stockId: current.id,
            timeframe: PriceTimeframe.D1,
            open: item.openPrice,
            high: item.highPrice,
            low: item.lowPrice,
            close: item.currentPrice,
            volume: todayVolume,
            recordedAt: d1,
          },
        }),
      () =>
        prisma.priceHistory.upsert({
          where: {
            stockId_timeframe_recordedAt: {
              stockId: current.id,
              timeframe: PriceTimeframe.M15,
              recordedAt: m15,
            },
          },
          update: {
            close: item.currentPrice,
            high: item.currentPrice,
            low: item.currentPrice,
          },
          create: {
            stockId: current.id,
            timeframe: PriceTimeframe.M15,
            open: item.currentPrice,
            high: item.currentPrice,
            low: item.currentPrice,
            close: item.currentPrice,
            volume: BigInt(Math.max(1, Math.round(entry.volume / 24))),
            recordedAt: m15,
          },
        })
    );
  }

  const BATCH_SIZE = 12;
  for (let index = 0; index < operations.length; index += BATCH_SIZE) {
    await runBatch(operations.slice(index, index + BATCH_SIZE));
    // Yield briefly so the live simulator can take its turn between batches.
    await sleep(120);
  }
  console.log(`[Refresh] updated ${updates.length} symbols`);

  // 2b) Remove intraday slices left at the old price scale, then rebase the
  // older daily/intraday history onto the new previous close so the 1M/1W
  // charts do not show a price-level jump. Both operations are set-based and
  // idempotent: once the history is in line the rebase factor is 1.
  const deletedIntraday = await withRetry(() =>
    prisma.$executeRawUnsafe(DELETE_STALE_INTRADAY_SQL)
  );
  console.log(`[Refresh] removed ${deletedIntraday} stale intraday candles`);

  const rebasedRows = await withRetry(() =>
    prisma.$executeRawUnsafe(REBASE_HISTORY_SQL)
  );
  console.log(`[Refresh] rebased ${rebasedRows} history candles`);

  // 3) Retire symbols that dropped out of today's catalog.
  if (deactivate.length) {
    await withRetry(() =>
      prisma.stock.updateMany({
        where: { symbol: { in: deactivate.map((stock) => stock.symbol) } },
        data: { isActive: false },
      })
    );
    console.log(
      `[Refresh] deactivated ${deactivate.map((stock) => stock.symbol).join(", ")}`
    );
  }

  const [activeCount, totalCount, check] = await Promise.all([
    prisma.stock.count({ where: { isActive: true } }),
    prisma.stock.count(),
    prisma.stock.findMany({
      where: { symbol: { in: ["OGDC", "ENGROH", "LCI", "PKGS", "PKGP"] } },
      select: { symbol: true, name: true, currentPrice: true, isActive: true },
      orderBy: { symbol: "asc" },
    }),
  ]);
  console.log(
    `[Refresh Complete] active=${activeCount} total=${totalCount}`
  );
  console.table(
    check.map((row) => ({
      symbol: row.symbol,
      name: row.name,
      price: Number(row.currentPrice),
      active: row.isActive,
    }))
  );
}

main()
  .catch((error) => {
    console.error("[Refresh Error]", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
