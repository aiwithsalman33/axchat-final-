/**
 * Currency — single source of truth for deal-value formatting and
 * the currency picker options.
 *
 * Before this module, ~6 components each defined their own
 * `Intl.NumberFormat(..., { currency: "USD" })` helper with USD
 * baked in. The default currency is now configurable per account
 * (accounts.default_currency, migration 021), so every formatter
 * takes a currency and falls back to DEFAULT_CURRENCY only when
 * nothing is known.
 */

import { getT } from "@/lib/i18n/translate";

/** App-wide fallback when no account/deal currency is available. */
export const DEFAULT_CURRENCY = "INR";

export interface CurrencyOption {
  /** ISO-4217 code, e.g. "USD". Stored verbatim in the DB. */
  code: string;
  /** Human label for the dropdown, e.g. "US Dollar". */
  label: string;
  /** Symbol for compact display, e.g. "$". */
  symbol: string;
}

const t = getT("Currency");

/**
 * The currencies offered in pickers. Codes must be valid ISO-4217 so
 * `Intl.NumberFormat` renders the right symbol/grouping. Extend this
 * list to offer more — nothing else needs to change.
 */
export const CURRENCIES: CurrencyOption[] = [
  { code: "INR", label: t("INR"), symbol: "₹" },
  { code: "USD", label: t("USD"), symbol: "$" },
  { code: "EUR", label: t("EUR"), symbol: "€" },
  { code: "GBP", label: t("GBP"), symbol: "£" },
  { code: "AUD", label: t("AUD"), symbol: "A$" },
  { code: "CAD", label: t("CAD"), symbol: "C$" },
  { code: "BRL", label: t("BRL"), symbol: "R$" },
  { code: "JPY", label: t("JPY"), symbol: "¥" },
  { code: "CNY", label: t("CNY"), symbol: "¥" },
  { code: "AED", label: t("AED"), symbol: "د.إ" },
  { code: "ZAR", label: t("ZAR"), symbol: "R" },
  { code: "NGN", label: t("NGN"), symbol: "₦" },
  { code: "SGD", label: t("SGD"), symbol: "S$" },
  { code: "MXN", label: t("MXN"), symbol: "$" },
  { code: "COP", label: t("COP"), symbol: "$" },
];

/**
 * Format a deal value as a currency string. Whole-number output
 * (no minor units) — deal values are tracked to the dollar across
 * the app. `currency` defaults to INR so callers with nothing better
 * stay safe, but pass the account/deal currency wherever known.
 *
 * Total by design: `Intl.NumberFormat` throws a RangeError on a
 * structurally invalid currency code, and `deals.currency` carries
 * NO DB CHECK (only `accounts.default_currency` does), so legacy
 * rows, imports, or hand-edited data can hold malformed values like
 * "United States". We never let that crash a render — on a bad code
 * we fall back to "CODE 1,234".
 */
export function formatCurrency(
  value: number,
  currency: string = DEFAULT_CURRENCY,
): string {
  const code = (currency || DEFAULT_CURRENCY).trim();
  const amount = Number(value) || 0;
  try {
    // Rupees group as lakhs and crores (₹1,20,000) whatever the browser language.
    return new Intl.NumberFormat(code === "INR" ? "en-IN" : undefined, {
      style: "currency",
      currency: code,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    // Invalid ISO code — show the raw code + grouped number so the
    // value is still legible instead of throwing.
    return `${code} ${new Intl.NumberFormat(undefined, {
      maximumFractionDigits: 0,
    }).format(amount)}`;
  }
}

/** The symbol shown beside an amount field: "₹", "$", or the code itself. */
export function currencySymbol(currency: string): string {
  return CURRENCIES.find((c) => c.code === currency)?.symbol ?? currency;
}

/** Deal values added up per currency, e.g. `{ INR: 50000, USD: 200 }`. */
export type CurrencyTotals = Record<string, number>;

/**
 * Add up amounts per currency: deals can each have their own, and ₹500
 * plus $500 is not 1,000 of anything. No currency counts as `fallback`.
 */
export function sumByCurrency(
  items: Iterable<{ value?: number | null; currency?: string | null }>,
  fallback: string = DEFAULT_CURRENCY,
): CurrencyTotals {
  const totals: CurrencyTotals = {};
  for (const { value, currency } of items) {
    const code = (currency || fallback).trim();
    totals[code] = (totals[code] ?? 0) + (Number(value) || 0);
  }
  return totals;
}

/**
 * Totals as text, the workspace's own currency first and then the
 * largest: "₹50,000 + $200". Nothing to show reads as zero in `main`.
 * Pass `formatCurrencyShort` as `format` where space is tight.
 */
export function formatCurrencyTotals(
  totals: CurrencyTotals,
  main: string = DEFAULT_CURRENCY,
  format: (value: number, currency: string) => string = formatCurrency,
): string {
  const merged = sumByCurrency(
    Object.entries(totals).map(([currency, value]) => ({ currency, value })),
    main,
  );
  const parts = Object.entries(merged)
    .filter(([, value]) => value !== 0)
    .sort(([a, x], [b, y]) => Number(b === main) - Number(a === main) || y - x);
  if (parts.length === 0) return format(0, main);
  return parts.map(([code, value]) => format(value, code)).join(" + ");
}

/**
 * Compact currency for tight spaces (donut center, legend rows):
 * "$1.2M" / "€34.5k" / "₹900". Rupees from a lakh up read as "₹4.18L"
 * and "₹1.20Cr". Uses the currency's symbol from
 * CURRENCIES, falling back to the code when we don't carry a symbol.
 */
export function formatCurrencyShort(
  value: number,
  currency: string = DEFAULT_CURRENCY,
): string {
  const code = currency || DEFAULT_CURRENCY;
  const symbol = CURRENCIES.find((c) => c.code === code)?.symbol ?? `${code} `;
  const v = Number(value || 0);
  if (code === "INR" && v >= 10_000_000) return `${symbol}${(v / 10_000_000).toFixed(2)}Cr`;
  if (code === "INR" && v >= 100_000) return `${symbol}${(v / 100_000).toFixed(2)}L`;
  return `${symbol}${formatCompactNumber(value)}`;
}

/**
 * Compact number for tight spaces (chart tiles, legends): 1_234 → "1.2k",
 * 1_200_000 → "1.2M", 900 → "900". The unit-less core shared with
 * {@link formatCurrencyShort}.
 */
export function formatCompactNumber(value: number): string {
  const v = Number(value || 0);
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}k`;
  return v.toFixed(0);
}
