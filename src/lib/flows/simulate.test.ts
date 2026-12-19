import { describe, expect, it } from "vitest";

import { replySimulation, sampleOutput, startSimulation, type SimNode } from "./simulate";

const nodes: SimNode[] = [
  { node_key: "start", node_type: "start", config: { next_node_key: "ask" } },
  { node_key: "ask", node_type: "collect_input", config: { prompt_text: "Name?", var_key: "name", next_node_key: "menu" } },
  {
    node_key: "menu",
    node_type: "send_buttons",
    config: {
      text: "Hi {{vars.name}}",
      buttons: [
        { reply_id: "a", title: "Sales", next_node_key: "tag" },
        { reply_id: "b", title: "Stop", next_node_key: "" },
      ],
    },
  },
  { node_key: "tag", node_type: "set_tag", config: { mode: "add", tag_id: "t1", next_node_key: "if" } },
  {
    node_key: "if",
    node_type: "condition",
    config: { subject: "tag", subject_key: "t1", operator: "present", true_next: "agent", false_next: "end" },
  },
  { node_key: "agent", node_type: "handoff", config: {} },
  { node_key: "end", node_type: "end", config: {} },
];

describe("simulation", () => {
  it("walks a flow the way the engine does: answers, buttons, tags and branches", () => {
    let s = startSimulation(nodes, "start");
    expect(s.waiting).toEqual({ node: "ask", type: "text" });
    s = replySimulation(nodes, s, "  Salman ");
    expect(s.vars).toEqual({ name: "Salman" });
    expect(s.events.at(-1)).toMatchObject({ kind: "bot", text: "Hi Salman", options: [{ id: "a" }, { id: "b" }] });
    s = replySimulation(nodes, s, { id: "a", title: "Sales" });
    expect(s.waiting).toBeNull();
    expect(s.events.slice(-3)).toEqual([
      { kind: "note", node: "tag", note: "tag_added" },
      { kind: "note", node: "if", note: "yes" },
      { kind: "note", node: "agent", note: "handoff" },
    ]);
  });

  it("says when a branch leads nowhere", () => {
    let s = replySimulation(nodes, startSimulation(nodes, "ask"), "Al");
    s = replySimulation(nodes, s, { id: "b", title: "Stop" });
    expect(s.events.at(-1)).toMatchObject({ kind: "note", note: "dead_end" });
    expect(startSimulation(nodes, null).events).toEqual([{ kind: "note", node: "", note: "dead_end" }]);
  });

  it("stops a loop instead of hanging", () => {
    const loop: SimNode[] = [
      { node_key: "x", node_type: "send_message", config: { text: "a", next_node_key: "y" } },
      { node_key: "y", node_type: "send_message", config: { text: "b", next_node_key: "x" } },
    ];
    expect(startSimulation(loop, "x").events.at(-1)).toMatchObject({ kind: "note", note: "loop" });
  });

  it("ignores an empty answer", () => {
    const s = startSimulation(nodes, "start");
    expect(replySimulation(nodes, s, "  ")).toBe(s);
  });
});

describe("sampleOutput", () => {
  it("uses the step's own first option and target", () => {
    expect(sampleOutput(nodes[2])).toEqual({ status: "replied", selected_button: "Sales", next_step: "tag" });
    expect(sampleOutput({ node_key: "n", node_type: "send_list", config: {} })).toMatchObject({ selected_option: null });
  });
});
