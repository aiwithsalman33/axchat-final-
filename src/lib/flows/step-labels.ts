import type { CanvasEdge } from "./edges";

/**
 * Step numbers for the canvas: how many steps from the entry a node is,
 * with a letter when several share that distance ("3", "4a", "4b"). Nodes
 * nothing leads to get no number, which shows they never run.
 */
export function stepLabels(
  edges: Pick<CanvasEdge, "source" | "target">[],
  entryKey: string | null,
): Map<string, string> {
  const labels = new Map<string, string>();
  if (!entryKey) return labels;

  const next = new Map<string, string[]>();
  for (const e of edges) next.set(e.source, [...(next.get(e.source) ?? []), e.target]);

  const seen = new Set([entryKey]);
  let rank = [entryKey];
  for (let step = 1; rank.length > 0; step += 1) {
    rank.forEach((key, i) => labels.set(key, rank.length === 1 ? `${step}` : `${step}${letters(i)}`));
    const following: string[] = [];
    for (const key of rank) {
      for (const target of next.get(key) ?? []) {
        if (seen.has(target)) continue;
        seen.add(target);
        following.push(target);
      }
    }
    rank = following;
  }
  return labels;
}

/** 0 → a, 25 → z, 26 → aa. */
function letters(index: number): string {
  const last = String.fromCharCode(97 + (index % 26));
  return index < 26 ? last : letters(Math.floor(index / 26) - 1) + last;
}
