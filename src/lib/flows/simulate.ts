import { evaluateConditionPredicate, interpolateVars, matchReplyId } from "./runtime";
import {
  MAX_NODES_PER_ADVANCE,
  type CollectInputNodeConfig,
  type ConditionNodeConfig,
  type SendButtonsNodeConfig,
  type SendListNodeConfig,
  type SendMediaNodeConfig,
  type SetTagNodeConfig,
} from "./types";

/** The part of a flow node a pretend run needs (the editor's nodes fit). */
export interface SimNode {
  node_key: string;
  node_type: string;
  config: Record<string, unknown>;
}

export interface SimOption {
  id: string;
  title: string;
}

export type SimEvent =
  | {
      kind: "bot";
      node: string;
      text: string;
      header?: string;
      footer?: string;
      media?: { type: SendMediaNodeConfig["media_type"]; url: string };
      options?: SimOption[];
    }
  | { kind: "customer"; text: string }
  | {
      kind: "note";
      node: string;
      note: "yes" | "else" | "tag_added" | "tag_removed" | "handoff" | "end" | "dead_end" | "loop";
    };

export interface SimState {
  events: SimEvent[];
  /** What the run waits for: a tap on one of the options, or typed text. */
  waiting: { node: string; type: "options" | "text" } | null;
  vars: Record<string, string>;
  tags: string[];
  contact: Record<string, string>;
}

/** Stands in for the customer. Contact conditions are checked against it. */
export const SAMPLE_CONTACT = {
  name: "Alex Kumar",
  phone: "+91 98765 43210",
  email: "alex@example.com",
  company: "Example Co",
};

/** Starts a pretend run at `entry`. Nothing is sent and nothing is saved. */
export function startSimulation(
  nodes: SimNode[],
  entry: string | null,
  contact: Record<string, string> = SAMPLE_CONTACT,
): SimState {
  return advance(nodes, { events: [], waiting: null, vars: {}, tags: [], contact }, entry);
}

/** The customer taps an option (by id) or types an answer. */
export function replySimulation(nodes: SimNode[], state: SimState, reply: SimOption | string): SimState {
  const node = nodes.find((n) => n.node_key === state.waiting?.node);
  if (!node || !state.waiting) return state;
  const text = typeof reply === "string" ? reply.trim() : reply.title;
  if (!text) return state;
  const said: SimState = { ...state, events: [...state.events, { kind: "customer", text }] };

  if (state.waiting.type === "text") {
    const cfg = node.config as unknown as CollectInputNodeConfig;
    const vars = cfg.var_key ? { ...state.vars, [cfg.var_key]: text } : state.vars;
    return advance(nodes, { ...said, vars, waiting: null }, cfg.next_node_key);
  }
  const next = typeof reply === "string" ? null : matchReplyId(node, reply.id);
  return advance(nodes, { ...said, waiting: null }, next);
}

function advance(nodes: SimNode[], from: SimState, start: string | null): SimState {
  const byKey = new Map(nodes.map((n) => [n.node_key, n]));
  const state: SimState = { ...from, events: [...from.events], tags: [...from.tags] };
  const note = (node: string, value: Extract<SimEvent, { kind: "note" }>["note"]) =>
    state.events.push({ kind: "note", node, note: value });
  const say = (text: string) => interpolateVars(text, state.vars);

  let key = start;
  let last = "";
  for (let i = 0; i < MAX_NODES_PER_ADVANCE; i += 1) {
    const node = key ? byKey.get(key) : undefined;
    if (!node) {
      note(last, "dead_end");
      return state;
    }
    last = node.node_key;
    switch (node.node_type) {
      case "send_message":
        state.events.push({ kind: "bot", node: last, text: say(String(node.config.text ?? "")) });
        break;
      case "send_media": {
        const cfg = node.config as unknown as SendMediaNodeConfig;
        state.events.push({
          kind: "bot",
          node: last,
          text: say(cfg.caption ?? ""),
          media: { type: cfg.media_type, url: cfg.media_url },
        });
        break;
      }
      case "send_buttons":
      case "send_list": {
        const cfg = node.config as unknown as SendButtonsNodeConfig & SendListNodeConfig;
        const options = [...(cfg.buttons ?? []), ...(cfg.sections ?? []).flatMap((s) => s.rows ?? [])];
        state.events.push({
          kind: "bot",
          node: last,
          text: say(cfg.text ?? ""),
          header: cfg.header_text ? say(cfg.header_text) : undefined,
          footer: cfg.footer_text ? say(cfg.footer_text) : undefined,
          options: options.map((o) => ({ id: o.reply_id, title: say(o.title) })),
        });
        state.waiting = { node: last, type: "options" };
        return state;
      }
      case "collect_input":
        state.events.push({ kind: "bot", node: last, text: say(String(node.config.prompt_text ?? "")) });
        state.waiting = { node: last, type: "text" };
        return state;
      case "condition": {
        const cfg = node.config as unknown as ConditionNodeConfig;
        const yes = evaluateConditionPredicate({
          operator: cfg.operator,
          subjectValue: subjectValue(cfg, state),
          configValue: cfg.value,
        });
        note(last, yes ? "yes" : "else");
        key = yes ? cfg.true_next : cfg.false_next;
        continue;
      }
      case "set_tag": {
        const cfg = node.config as unknown as SetTagNodeConfig;
        state.tags = state.tags.filter((tag) => tag !== cfg.tag_id);
        if (cfg.mode !== "remove") state.tags.push(cfg.tag_id);
        note(last, cfg.mode === "remove" ? "tag_removed" : "tag_added");
        break;
      }
      case "handoff":
      case "end":
        note(last, node.node_type);
        return state;
    }
    key = typeof node.config.next_node_key === "string" ? node.config.next_node_key : null;
  }
  note(last, "loop");
  return state;
}

function subjectValue(cfg: ConditionNodeConfig, state: SimState): string | undefined {
  if (cfg.subject === "var") return state.vars[cfg.subject_key];
  if (cfg.subject === "tag") return state.tags.includes(cfg.subject_key) ? cfg.subject_key : undefined;
  return state.contact[cfg.subject_key] || undefined;
}

/** An example of what a step leaves behind, for the settings panel. */
export function sampleOutput(node: SimNode): Record<string, unknown> {
  const c = node.config;
  const next = (key: unknown) => (typeof key === "string" && key ? key : null);
  switch (node.node_type) {
    case "send_message":
      return { status: "sent", type: "text", next_step: next(c.next_node_key) };
    case "send_media":
      return { status: "sent", type: c.media_type ?? "image", next_step: next(c.next_node_key) };
    case "send_buttons":
    case "send_list": {
      const cfg = c as unknown as Partial<SendButtonsNodeConfig & SendListNodeConfig>;
      const first = cfg.buttons?.[0] ?? cfg.sections?.flatMap((s) => s.rows ?? [])[0];
      return {
        status: "replied",
        [node.node_type === "send_buttons" ? "selected_button" : "selected_option"]: first?.title ?? null,
        next_step: next(first?.next_node_key),
      };
    }
    case "collect_input":
      return { status: "replied", [String(c.var_key || "answer")]: SAMPLE_CONTACT.name, next_step: next(c.next_node_key) };
    case "condition":
      return { result: true, next_step: next(c.true_next) };
    case "set_tag":
      return { status: c.mode === "remove" ? "tag_removed" : "tag_added", next_step: next(c.next_node_key) };
    case "handoff":
      return { status: "handed_off", conversation: "pending" };
    case "end":
      return { status: "completed" };
    default:
      return { status: "started", next_step: next(c.next_node_key) };
  }
}
