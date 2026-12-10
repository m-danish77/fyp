import { IndexPreview, MarketQuote } from "@/types/market";
import { BuyingPowerSummary, OrderRecord, TradeRecord } from "@/types/order";
import { PortfolioHolding, PortfolioSummary } from "@/types/portfolio";

export type WsConnectionState = "connecting" | "connected" | "disconnected";

export interface WsOrderEventPayload {
  order: OrderRecord;
  trade?: TradeRecord | null;
  buyingPower?: BuyingPowerSummary;
  timestamp: string;
}

export interface WsPortfolioEventPayload {
  summary: PortfolioSummary;
  holdings: PortfolioHolding[];
  timestamp: string;
}

export type ServerWsMessage =
  | {
      type: "market:snapshot" | "market:ticks";
      marketStatus: "SIMULATED_OPEN" | "SIMULATED_CLOSED";
      indices: IndexPreview[];
      quotes: MarketQuote[];
      timestamp: string;
    }
  | ({
      type: "order:updated";
      userId: string;
    } & WsOrderEventPayload)
  | ({
      type: "portfolio:updated";
      userId: string;
    } & WsPortfolioEventPayload)
  | {
      type: "auth:ok";
      userId: string;
    }
  | {
      type: "auth:cleared" | "auth:error" | "pong" | "subscribed" | "error";
      message?: string;
    };
