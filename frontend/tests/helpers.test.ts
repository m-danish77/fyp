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
  getAxisLabel,
  isCurrentCandleBucket,
} from "../src/lib/chart.ts";
import { ApiError, apiFetch } from "../src/lib/api.ts";
import {
  formatSignedPKR,
  formatVolume,
  getChangeDirection,
  getSignedToneClass,
} from "../src/lib/format.ts";
import {
  getPasswordValidationError,
  isPasswordValid,
  PASSWORD_MAX_LENGTH,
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

  it("formats volume in compact buckets and treats invalid values as zero", () => {
    assert.equal(formatVolume(0), "0");
    assert.equal(formatVolume(-25), "0");
    assert.equal(formatVolume(Number.NaN), "0");
    assert.equal(formatVolume(950), "950");
    assert.equal(formatVolume(1_500), "1.50K");
    assert.equal(formatVolume(2_500_000), "2.50M");
    assert.equal(formatVolume(1_250_000_000), "1.25B");
  });

  it("classifies signed changes and neutral zero values", () => {
    assert.equal(getChangeDirection(1.2), "up");
    assert.equal(getChangeDirection(-0.01), "down");
    assert.equal(getChangeDirection(0), "flat");
    assert.equal(getChangeDirection(Number.NaN), "flat");
  });

  it("formats signed PKR values and tone classes", () => {
    assert.equal(formatSignedPKR(250.5), "+Rs. 250.50");
    assert.equal(formatSignedPKR(-1200), "-Rs. 1,200.00");
    assert.equal(formatSignedPKR(0), "Rs. 0.00");
    assert.equal(getSignedToneClass(1), "text-emerald-600");
    assert.equal(getSignedToneClass(-1), "text-rose-600");
    assert.equal(getSignedToneClass(0), "text-slate-500");
  });

  it("formats hourly chart axis labels with time of day", () => {
    const label1h = getAxisLabel("2026-12-18T14:00:00.000Z", "1h");
    assert.match(label1h, /\d{2}:\d{2}/);
  });

  it("only treats the live candle bucket as current", () => {
    const now = new Date("2026-12-15T10:07:00.000Z");
    assert.equal(
      isCurrentCandleBucket("2026-12-15T10:05:00.000Z", "1D", now),
      true
    );
    assert.equal(
      isCurrentCandleBucket("2026-12-15T09:55:00.000Z", "1D", now),
      false
    );
    assert.equal(isCurrentCandleBucket("not-a-date", "1D", now), false);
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

  it("returns empty responses and rejects malformed successful payloads", async () => {
    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async () =>
        new Response(null, { status: 204 })) as typeof fetch;
      const empty = await apiFetch<void>("/api/ping");
      assert.equal(empty, undefined);

      globalThis.fetch = (async () =>
        new Response("<html>proxy error</html>", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        })) as typeof fetch;
      await assert.rejects(
        () =>
          apiFetch<{ ok: boolean }>("/api/ping", {
            token: "jwt-demo",
          }),
        (err: unknown) =>
          err instanceof ApiError &&
          err.status === 200 &&
          err.message === "Server returned an invalid response."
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

  it("rejects passwords longer than the maximum length", () => {
    const atLimit = `Aa1!${"a".repeat(PASSWORD_MAX_LENGTH - 4)}`;
    const overLimit = `${atLimit}a`;
    assert.equal(atLimit.length, PASSWORD_MAX_LENGTH);
    assert.equal(isPasswordValid(atLimit), true, "exactly at the limit");
    assert.equal(isPasswordValid(overLimit), false, "one character over");
    assert.equal(
      getPasswordValidationError(overLimit),
      `Password must be at most ${PASSWORD_MAX_LENGTH} characters.`
    );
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
