import { describe, expect, it } from "vitest";
import {
  CURRENCIES,
  DEFAULT_CURRENCY,
  formatCurrency,
  currencySymbol,
  formatCurrencyShort,
  formatCurrencyTotals,
  sumByCurrency,
} from "./currency";

describe("formatCurrency", () => {
  it("formats whole amounts with no minor units", () => {
    // Use a non-breaking-space-tolerant check: Intl may insert NBSP.
    const out = formatCurrency(1234, "USD");
    expect(out).toContain("1,234");
    expect(out).not.toContain(".00");
  });

  it("defaults to Indian rupees when no currency is given", () => {
    expect(DEFAULT_CURRENCY).toBe("INR");
    expect(CURRENCIES[0].code).toBe("INR");
    expect(formatCurrency(10)).toBe(formatCurrency(10, DEFAULT_CURRENCY));
  });

  it("treats an empty-string currency as the default", () => {
    expect(formatCurrency(10, "")).toBe(formatCurrency(10, DEFAULT_CURRENCY));
  });

  it("coerces non-finite values to 0", () => {
    expect(formatCurrency(Number.NaN, "USD")).toContain("0");
  });

  it("renders a well-formed but unknown ISO code without throwing", () => {
    // Intl is lenient here — it uses the code as the symbol.
    const out = formatCurrency(1234, "ZZZ");
    expect(out).toContain("ZZZ");
    expect(out).toContain("1,234");
  });

  it("never throws on a structurally invalid code (no DB CHECK on deals.currency)", () => {
    for (const bad of ["United States", "US", "USDD", "12", "u$d"]) {
      expect(() => formatCurrency(1234, bad)).not.toThrow();
      expect(formatCurrency(1234, bad)).toContain("1,234");
    }
  });

  it("formats every offered currency without throwing", () => {
    for (const c of CURRENCIES) {
      expect(() => formatCurrency(1000, c.code)).not.toThrow();
    }
  });
});

describe("formatCurrencyShort", () => {
  it("abbreviates millions and thousands with the currency symbol", () => {
    expect(formatCurrencyShort(2_500_000, "USD")).toBe("$2.5M");
    expect(formatCurrencyShort(3_400, "USD")).toBe("$3.4k");
    expect(formatCurrencyShort(900, "USD")).toBe("$900");
  });

  it("uses the matching symbol for non-USD currencies", () => {
    expect(formatCurrencyShort(1_000, "EUR")).toBe("€1.0k");
    expect(formatCurrencyShort(1_000, "INR")).toBe("₹1.0k");
  });

  it("shows rupees in lakhs and crores", () => {
    expect(formatCurrencyShort(418_000, "INR")).toBe("₹4.18L");
    expect(formatCurrencyShort(12_000_000, "INR")).toBe("₹1.20Cr");
    expect(formatCurrency(120_000, "INR")).toContain("1,20,000");
    expect(formatCurrencyTotals({ INR: 418_000, USD: 3_400 }, "INR", formatCurrencyShort)).toBe("₹4.18L + $3.4k");
  });

  it("falls back to the code prefix for unknown currencies (no throw)", () => {
    expect(formatCurrencyShort(1_000, "ZZZ")).toBe("ZZZ 1.0k");
  });
});

describe("per-currency totals", () => {
  const deals = [
    { value: 500, currency: "USD" },
    { value: 40_000, currency: "INR" },
    { value: 10_000, currency: null },
    { value: null, currency: "EUR" },
  ];

  it("never adds different currencies together", () => {
    expect(sumByCurrency(deals, "INR")).toEqual({ USD: 500, INR: 50_000, EUR: 0 });
  });

  it("shows the workspace currency first, then the rest, without zeros", () => {
    const inr = formatCurrency(50_000, "INR");
    const usd = formatCurrency(500, "USD");
    const totals = sumByCurrency(deals, "INR");
    expect(formatCurrencyTotals(totals, "INR")).toBe(`${inr} + ${usd}`);
    expect(formatCurrencyTotals(totals, "USD")).toBe(`${usd} + ${inr}`);
  });

  it("reads as zero in the workspace currency when there is nothing", () => {
    expect(formatCurrencyTotals({}, "INR")).toBe(formatCurrency(0, "INR"));
    expect(formatCurrencyTotals({ USD: 0 }, "INR")).toBe(formatCurrency(0, "INR"));
  });

  it("counts values saved without a currency as the workspace's", () => {
    expect(formatCurrencyTotals({ "": 100, INR: 50 }, "INR")).toBe(formatCurrency(150, "INR"));
  });

  it("has a symbol for every offered currency and the code for others", () => {
    expect(currencySymbol("INR")).toBe("₹");
    expect(currencySymbol("ZZZ")).toBe("ZZZ");
  });
});
