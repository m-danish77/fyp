import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FALLBACK_INDICES,
  FALLBACK_STOCKS,
  formatPKR,
  INITIAL_VIRTUAL_CASH_PKR,
} from "../src/data/mockDashboard.ts";
import {
  buildSimulatedCandles,
  CHART_TIMEFRAMES,
} from "../src/lib/chart.ts";
import { ApiError, apiFetch } from "../src/lib/api.ts";
import {
  getPasswordValidationError,
  isPasswordValid,
  PASSWORD_RULES,
} from "../src/lib/passwordPolicy.ts";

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

  it("builds deterministic complete candle series for every timeframe", () => {
    const ogdc = FALLBACK_STOCKS[0]!;

    for (const timeframe of CHART_TIMEFRAMES) {
      const first = buildSimulatedCandles(ogdc, timeframe);
      const second = buildSimulatedCandles(ogdc, timeframe);

      assert.ok(first.length > 0, timeframe);
      assert.deepEqual(
        first.map((candle) => candle.close),
        second.map((candle) => candle.close),
        timeframe
      );
      assert.equal(first[first.length - 1]!.close, ogdc.price, timeframe);

      for (let index = 0; index < first.length; index++) {
        const candle = first[index]!;
        assert.ok(candle.high >= Math.max(candle.open, candle.close));
        assert.ok(candle.low <= Math.min(candle.open, candle.close));
        assert.ok(candle.volume > 0);
        if (index > 0) {
          assert.equal(candle.open, first[index - 1]!.close);
          assert.ok(
            new Date(candle.recordedAt).getTime() >
              new Date(first[index - 1]!.recordedAt).getTime()
          );
        }
      }
    }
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

describe("Password Policy Helper", () => {
  it("accepts passwords with length, uppercase, number, and special characters", () => {
    for (const password of ["Password123!", "Admin@123456", "Z9$shortish"]) {
      assert.equal(isPasswordValid(password), true, password);
      assert.equal(getPasswordValidationError(password), null, password);
      for (const rule of PASSWORD_RULES) {
        assert.equal(rule.test(password), true, `${rule.id}: ${password}`);
      }
    }
  });

  it("returns the first unmet requirement for weak passwords", () => {
    assert.equal(
      getPasswordValidationError("Ab1!"),
      "Password must be at least 8 characters."
    );
    assert.equal(
      getPasswordValidationError("password1!"),
      "Password must include at least one uppercase letter."
    );
    assert.equal(
      getPasswordValidationError("Password!!"),
      "Password must include at least one number."
    );
    assert.equal(
      getPasswordValidationError("Password12"),
      "Password must include at least one special character."
    );
  });
});
