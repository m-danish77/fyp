import { Router } from "express";
import { z } from "zod";
import {
  HISTORY_RANGES,
  HistoryRange,
  marketDataService,
} from "../services/marketData";
import { getStockOrderBook } from "../services/orderService";
import { asyncHandler } from "../utils/asyncHandler";

const listStocksQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  sector: z.string().trim().max(80).optional(),
});

const historyQuerySchema = z.object({
  range: z
    .enum(HISTORY_RANGES as [HistoryRange, ...HistoryRange[]])
    .default("1M"),
});

export const stockRouter = Router();

stockRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const query = listStocksQuerySchema.parse(req.query);
    const [stocks, sectors] = await Promise.all([
      marketDataService.listStocks(query),
      marketDataService.listSectors(),
    ]);

    res.json({
      isSimulated: true,
      sectors,
      stocks,
    });
  })
);

stockRouter.get(
  "/:symbol",
  asyncHandler(async (req, res) => {
    const symbol = String(req.params.symbol ?? "");
    const stock = await marketDataService.getStockBySymbol(symbol);
    res.json({
      isSimulated: true,
      stock,
    });
  })
);

stockRouter.get(
  "/:symbol/order-book",
  asyncHandler(async (req, res) => {
    const symbol = String(req.params.symbol ?? "");
    const book = await getStockOrderBook(symbol);
    res.json(book);
  })
);

stockRouter.get(
  "/:symbol/history",
  asyncHandler(async (req, res) => {
    const symbol = String(req.params.symbol ?? "");
    const { range } = historyQuerySchema.parse(req.query);
    const history = await marketDataService.getStockHistory(
      symbol,
      range as HistoryRange
    );
    res.json(history);
  })
);
