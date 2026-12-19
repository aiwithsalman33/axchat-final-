import { describe, expect, it } from "vitest";

import type { Deal, PipelineStage } from "@/types";
import { dealKpis, dealsBySource, dealTrend, inCurrency, openByStage } from "./deal-analytics";

const NOW = new Date("2026-12-19T12:00:00Z").getTime();
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();

const deal = (over: Partial<Deal>): Deal => ({
  id: "d",
  user_id: "u",
  pipeline_id: "p",
  stage_id: "a",
  contact_id: null,
  title: "Deal",
  value: 100,
  currency: "INR",
  status: "open",
  created_at: ago(1),
  ...over,
});

const deals = [
  deal({ value: 100 }),
  deal({ value: 200, stage_id: "b", created_at: ago(10), lead_source: "meta" }),
  deal({ value: 50, currency: "USD" }),
  deal({ value: 400, status: "won", created_at: ago(12), closed_at: ago(2), lead_source: "meta" }),
  deal({ value: 900, status: "won", created_at: ago(60), closed_at: ago(40) }),
  deal({ value: 70, status: "lost", created_at: ago(20), closed_at: ago(3) }),
];

describe("dealKpis", () => {
  it("adds up open and recently won deals per currency", () => {
    const k = dealKpis(deals, NOW);
    expect(k.open).toEqual({ INR: 300, USD: 50 });
    expect(k.wonRecently).toEqual({ INR: 400 });
  });

  it("works out the win rate and the average cycle", () => {
    const k = dealKpis(deals, NOW);
    expect(k.winRate).toBeCloseTo(2 / 3);
    expect(k.avgCycleDays).toBeCloseTo(15);
  });

  it("has no win rate or cycle before anything closes", () => {
    const k = dealKpis([deal({})], NOW);
    expect(k.winRate).toBeNull();
    expect(k.avgCycleDays).toBeNull();
  });
});

describe("dealTrend", () => {
  it("puts each deal in its week and leaves out older ones", () => {
    const points = dealTrend(deals, NOW, 30, "count");
    expect(points).toHaveLength(5);
    const total = (key: "created" | "won" | "lost") => points.reduce((s, p) => s + p[key], 0);
    expect(total("created")).toBe(5);
    expect(total("won")).toBe(1);
    expect(total("lost")).toBe(1);
    expect(points.at(-1)).toMatchObject({ created: 2, won: 1, lost: 1 });
  });

  it("counts a deal made this very moment", () => {
    const points = dealTrend([deal({ created_at: ago(0) })], NOW, 30, "value");
    expect(points.at(-1)?.created).toBe(100);
  });
});

describe("openByStage and dealsBySource", () => {
  it("follows the board order and skips closed deals", () => {
    const stages = [
      { id: "b", name: "Second", position: 1 },
      { id: "a", name: "First", position: 0 },
    ] as PipelineStage[];
    expect(openByStage(inCurrency(deals, "INR"), stages, "value")).toEqual([
      { name: "First", total: 100 },
      { name: "Second", total: 200 },
    ]);
  });

  it("splits the period's deals by source", () => {
    const meta = dealsBySource(deals, NOW, 30, "count").find((r) => r.source === "meta");
    expect(meta).toEqual({ source: "meta", created: 2, won: 1 });
  });
});
