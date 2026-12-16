import { describe, expect, it } from "vitest";
import type { DealStatus } from "@/types";
import { countDealsForList, filterDealsForList } from "./deals-view";

const deal = (id: string, stage_id: string, status?: DealStatus) => ({ id, stage_id, status });
const deals = [
  deal("1", "new", "open"),
  deal("2", "new"),
  deal("3", "new", "won"),
  deal("4", "qualified", "open"),
  deal("5", "qualified", "lost"),
];
const ids = (filter: string) => filterDealsForList(deals, filter).map((d) => d.id);

describe("deals list filter", () => {
  it("shows everything under All", () => {
    expect(ids("all")).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("shows only open deals under a stage, like the board's columns", () => {
    expect(ids("new")).toEqual(["1", "2"]);
    expect(ids("qualified")).toEqual(["4"]);
  });

  it("shows won and lost deals by status", () => {
    expect(ids("won")).toEqual(["3"]);
    expect(ids("lost")).toEqual(["5"]);
  });

  it("counts exactly what each filter shows", () => {
    const counts = countDealsForList(deals);
    for (const f of ["all", "new", "qualified", "won", "lost"]) expect(counts.get(f)).toBe(ids(f).length);
    expect(counts.get("unused")).toBeUndefined();
  });
});
