import { describe, expect, it } from "vitest";

import { stepLabels } from "./step-labels";

const edge = (source: string, target: string) => ({ source, target });

describe("stepLabels", () => {
  it("numbers by distance from the entry and letters siblings", () => {
    const labels = stepLabels(
      [edge("start", "ask"), edge("ask", "yes"), edge("ask", "no"), edge("yes", "end")],
      "start",
    );
    expect(Object.fromEntries(labels)).toEqual({ start: "1", ask: "2", yes: "3a", no: "3b", end: "4" });
  });

  it("survives a loop and numbers a shared target once", () => {
    const labels = stepLabels([edge("a", "b"), edge("a", "b"), edge("b", "a")], "a");
    expect(Object.fromEntries(labels)).toEqual({ a: "1", b: "2" });
  });

  it("leaves unreachable nodes out, and everything without an entry", () => {
    expect(stepLabels([edge("x", "y")], "a").has("x")).toBe(false);
    expect(stepLabels([edge("a", "b")], null).size).toBe(0);
  });

  it("keeps going after z", () => {
    const labels = stepLabels(Array.from({ length: 28 }, (_, i) => edge("a", `n${i}`)), "a");
    expect(labels.get("n25")).toBe("2z");
    expect(labels.get("n26")).toBe("2aa");
    expect(labels.get("n27")).toBe("2ab");
  });
});
