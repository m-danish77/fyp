import { NextFunction, Request, Response, Router } from "express";
import { z } from "zod";
import { HistoryRange, marketDataService } from "../services/marketData";
import { getStockOrderBook } from "../services/orderService";

const listStocksQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  sector: z.string().trim().max(80).optional(),
});

const historyQuerySchema = z.object({
  range: z.enum(["1D", "1W", "1M"]).default("1M"),
});

export const stockRouter = Router();

stockRouter.get("/", async (req: Request, res: Response, next: NextFunction) => {
  try {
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
  } catch (error) {
    next(error);
  }
});

stockRouter.get(
  "/:symbol",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const symbol = String(req.params.symbol ?? "");
      const stock = await marketDataService.getStockBySymbol(symbol);
      res.json({
        isSimulated: true,
        stock,
      });
    } catch (error) {
      next(error);
    }
  }
);

stockRouter.get(
  "/:symbol/order-book",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const symbol = String(req.params.symbol ?? "");
      const book = await getStockOrderBook(symbol);
      res.json(book);
    } catch (error) {
      next(error);
    }
  }
);

stockRouter.get(
  "/:symbol/history",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const symbol = String(req.params.symbol ?? "");
      const { range } = historyQuerySchema.parse(req.query);
      const history = await marketDataService.getStockHistory(
        symbol,
        range as HistoryRange
      );
      res.json(history);
    } catch (error) {
      next(error);
    }
  }
);
