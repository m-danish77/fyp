import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildSimulatedSeries,
  FALLBACK_INDICES,
  FALLBACK_STOCKS,
  formatPKR,
  INITIAL_VIRTUAL_CASH_PKR,
} from "../src/data/mockDashboard.ts";
import { ApiError, apiFetch } from "../src/lib/api.ts";

describe("Frontend Currency & Market Helpers", () => {
  it("formats PKR currency values with two decimal places", () => {
    assert.equal(formatPKR(INITIAL_VIRTUAL_CASH_PKR), "Rs. 1,000,000.00");
    assert.equal(formatPKR(238.4), "Rs. 238.40");
    assert.equal(formatPKR(0), "Rs. 0.00");
  });

  it("provides valid simulated PSX fallback stocks and indices", () => {
    assert.ok(FALLBACK_STOCKS.length >= 5);
    assert.equal(FALLBACK_INDICES.length, 2);
    for (const stock of FALLBACK_STOCKS) {
      assert.equal(stock.isSimulated, true);
      assert.ok(stock.price > 0);
    }
  });

  it("builds deterministic simulated series anchored to current stock price", () => {
    const ogdc = FALLBACK_STOCKS[0]!;
    const series1D = buildSimulatedSeries(ogdc, "1D");
    const series1W = buildSimulatedSeries(ogdc, "1W");
    const series1M = buildSimulatedSeries(ogdc, "1M");

    assert.equal(series1D.length, 16);
    assert.equal(series1W.length, 20);
    assert.equal(series1M.length, 24);
    assert.equal(series1D[series1D.length - 1], ogdc.price);
    assert.equal(series1W[series1W.length - 1], ogdc.price);
    assert.equal(series1M[series1M.length - 1], ogdc.price);
  });
});

describe("Frontend API Client", () => {
  it("throws ApiError with HTTP status when response is not ok", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch;

    try {
      await assert.rejects(
        () => apiFetch("/api/admin/overview", { token: "bad" }),
        (err: unknown) =>
          err instanceof ApiError &&
          err.status === 403 &&
          err.message === "Forbidden"
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("attaches Authorization header and returns parsed JSON on success", async () => {
    const originalFetch = globalThis.fetch;
    let capturedAuth: string | null = null;
    globalThis.fetch = (async (_url, init) => {
      const headers = new Headers(init?.headers);
      capturedAuth = headers.get("Authorization");
      return new Response(JSON.stringify({ status: "ok" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    try {
      const data = await apiFetch<{ status: string }>("/api/health", {
        token: "jwt-demo",
      });
      assert.equal(data.status, "ok");
      assert.equal(capturedAuth, "Bearer jwt-demo");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
