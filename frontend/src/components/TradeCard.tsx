import Link from "next/link";
import { formatPKR } from "@/data/mockDashboard";
import { formatDateTimeShort } from "@/lib/format";
import { TradeRecord } from "@/types/order";

interface TradeCardProps {
  trade: TradeRecord;
}

/** Compact card used for executed trades on phones and tablets. */
export function TradeCard({ trade }: TradeCardProps) {
  const isBuy = trade.side === "BUY";

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            href={`/stocks/${trade.symbol}`}
            className="text-sm font-bold text-blue-600 hover:underline"
          >
            {trade.symbol}
          </Link>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {formatDateTimeShort(trade.executedAt)}
          </div>
        </div>
        <span
          className={`shrink-0 rounded px-2 py-0.5 text-xs font-semibold ${
            isBuy ? "bg-blue-50 text-blue-700" : "bg-rose-50 text-rose-700"
          }`}
        >
          {trade.side}
        </span>
      </div>

      <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
        <div>
          <dt className="text-slate-400">Qty</dt>
          <dd className="mt-0.5 font-mono text-slate-700">
            {trade.quantity.toLocaleString("en-PK")}
          </dd>
        </div>
        <div className="text-right">
          <dt className="text-slate-400">Fill Price</dt>
          <dd className="mt-0.5 font-mono text-slate-700">
            {formatPKR(trade.price)}
          </dd>
        </div>
        <div className="col-span-2 mt-1 flex items-center justify-between gap-3 border-t border-slate-100 pt-1.5">
          <dt className="text-slate-400">Total</dt>
          <dd className="whitespace-nowrap font-mono font-semibold text-slate-900">
            {formatPKR(trade.totalAmount)}
          </dd>
        </div>
      </dl>

      <div className="mt-1.5 text-[11px] text-slate-400">{trade.orderType}</div>
    </article>
  );
}
