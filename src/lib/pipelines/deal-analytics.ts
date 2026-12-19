/**
 * The numbers behind the Deals page's headline tiles and its Analytics tab.
 * Pure: the page already has the deals loaded, so nothing is queried here.
 */
import { DEFAULT_CURRENCY, sumByCurrency, type CurrencyTotals } from "@/lib/currency";
import type { Deal, PipelineStage } from "@/types";

import { closedDeals, isClosed } from "./board-drop";
import { DEAL_SOURCE_FILTERS, dealSource, type DealSourceFilter } from "./deal-source";

const DAY = 24 * 60 * 60 * 1000;

export const ANALYTICS_PERIODS = [30, 90, 180] as const;
export type AnalyticsPeriod = (typeof ANALYTICS_PERIODS)[number];
/** What a chart adds up: how many deals, or what they are worth. */
export type DealMetric = "count" | "value";

const closedAt = (d: Deal) => new Date(d.closed_at ?? d.updated_at ?? d.created_at).getTime();

export interface DealKpis {
  open: CurrencyTotals;
  wonRecently: CurrencyTotals;
  /** Won out of all closed deals, 0 to 1; null with nothing closed yet. */
  winRate: number | null;
  /** Days from creating a deal to winning it; null with nothing won yet. */
  avgCycleDays: number | null;
}

export function dealKpis(deals: Deal[], now: number, currency: string = DEFAULT_CURRENCY): DealKpis {
  const won = deals.filter((d) => d.status === "won");
  const lost = deals.filter((d) => d.status === "lost").length;
  const cycle = won.reduce((sum, d) => sum + Math.max(0, closedAt(d) - new Date(d.created_at).getTime()), 0);
  return {
    open: sumByCurrency(deals.filter((d) => !isClosed(d)), currency),
    wonRecently: sumByCurrency(closedDeals(deals, "won", now), currency),
    winRate: won.length + lost === 0 ? null : won.length / (won.length + lost),
    avgCycleDays: won.length === 0 ? null : cycle / won.length / DAY,
  };
}

/** Deals in the workspace currency: values in different ones can't share an axis. */
export function inCurrency(deals: Deal[], currency: string): Deal[] {
  return deals.filter((d) => (d.currency || currency).trim() === currency);
}

const amount = (d: Deal, metric: DealMetric) => (metric === "count" ? 1 : Number(d.value) || 0);

export interface TrendPoint {
  /** First moment of the 7-day bucket. */
  start: number;
  created: number;
  won: number;
  lost: number;
}

/** Deals created, won and lost in 7-day buckets, the last one ending now. */
export function dealTrend(deals: Deal[], now: number, days: AnalyticsPeriod, metric: DealMetric): TrendPoint[] {
  const weeks = Math.ceil(days / 7);
  const first = now - weeks * 7 * DAY;
  const points: TrendPoint[] = Array.from({ length: weeks }, (_, i) => ({
    start: first + i * 7 * DAY,
    created: 0,
    won: 0,
    lost: 0,
  }));
  const add = (time: number, key: "created" | "won" | "lost", value: number) => {
    if (time < first || time > now) return;
    points[Math.min(weeks - 1, Math.floor((time - first) / (7 * DAY)))][key] += value;
  };
  for (const d of deals) {
    add(new Date(d.created_at).getTime(), "created", amount(d, metric));
    if (d.status === "won" || d.status === "lost") add(closedAt(d), d.status, amount(d, metric));
  }
  return points;
}

/** Open deals per stage, in board order. */
export function openByStage(
  deals: Deal[],
  stages: PipelineStage[],
  metric: DealMetric,
): { name: string; total: number }[] {
  return [...stages]
    .sort((a, b) => a.position - b.position)
    .map((stage) => ({
      name: stage.name,
      total: deals
        .filter((d) => d.stage_id === stage.id && !isClosed(d))
        .reduce((sum, d) => sum + amount(d, metric), 0),
    }));
}

/** Deals created in the period per source, and how many of those were won. */
export function dealsBySource(
  deals: Deal[],
  now: number,
  days: AnalyticsPeriod,
  metric: DealMetric,
): { source: DealSourceFilter; created: number; won: number }[] {
  const since = now - days * DAY;
  const recent = deals.filter((d) => new Date(d.created_at).getTime() >= since);
  return DEAL_SOURCE_FILTERS.map((source) => {
    const own = recent.filter((d) => dealSource(d) === source);
    const total = (list: Deal[]) => list.reduce((sum, d) => sum + amount(d, metric), 0);
    return { source, created: total(own), won: total(own.filter((d) => d.status === "won")) };
  });
}
