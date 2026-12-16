/**
 * The Deals page's two views (board and list), and what the list shows:
 * one status filter at a time, counted per stage, plus won and lost.
 */
import type { Deal } from "@/types";
import { isClosed } from "./board-drop";

export type DealsView = "board" | "list";

const VIEW_KEY = "axchat:deals-view";

/** The view this browser used last; the board until one was chosen. */
export function readDealsView(): DealsView {
  if (typeof window === "undefined") return "board";
  try {
    return window.localStorage.getItem(VIEW_KEY) === "list" ? "list" : "board";
  } catch {
    return "board";
  }
}

export function saveDealsView(view: DealsView): void {
  try {
    window.localStorage.setItem(VIEW_KEY, view);
  } catch {
    // Private mode: the choice still applies to this visit.
  }
}

/** "all", "won", "lost", or a stage id (its open deals, as on the board). */
export type DealsListFilter = string;

export function filterDealsForList<T extends Pick<Deal, "stage_id" | "status">>(
  deals: T[],
  filter: DealsListFilter,
): T[] {
  if (filter === "all") return deals;
  if (filter === "won" || filter === "lost") return deals.filter((d) => d.status === filter);
  return deals.filter((d) => !isClosed(d) && d.stage_id === filter);
}

/** How many deals each filter shows, keyed by filter. */
export function countDealsForList(deals: Pick<Deal, "stage_id" | "status">[]): Map<DealsListFilter, number> {
  const counts = new Map<DealsListFilter, number>([["all", deals.length]]);
  for (const d of deals) {
    const key = isClosed(d) ? (d.status as string) : d.stage_id;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}
