"use client";

/**
 * "Test flow": a pretend chat with the flow as it stands in the editor,
 * unsaved changes included. It runs in the browser (lib/flows/simulate.ts):
 * no message is sent, no contact is touched and no run is recorded.
 */

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { FileText, Image as ImageIcon, RotateCcw, Send, Video, X } from "lucide-react";

import { PANEL_CLASS } from "@/components/editor/step-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { replySimulation, startSimulation, type SimEvent, type SimOption } from "@/lib/flows/simulate";
import { cn } from "@/lib/utils";
import { useFlowEditor } from "./flow-editor-state";

/** The chat itself, starting at `start`. */
export function FlowSimulator({ start }: { start: string | null }) {
  const t = useTranslations("Flows.test");
  const { nodes } = useFlowEditor().state;
  const [sim, setSim] = useState(() => startSimulation(nodes, start));
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [sim]);

  const reply = (value: SimOption | string) => {
    setSim((s) => replySimulation(nodes, s, value));
    setDraft("");
  };
  const typing = sim.waiting?.type === "text";
  const lastBot = sim.events.findLastIndex((e) => e.kind === "bot");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto bg-chat px-5 py-5" aria-live="polite">
        {sim.events.map((event, i) => (
          <SimLine
            key={i}
            event={event}
            onPick={i === lastBot && sim.waiting?.type === "options" ? reply : undefined}
          />
        ))}
        <div ref={endRef} />
      </div>
      <form
        className="flex shrink-0 items-center gap-2 border-t border-border bg-card px-5 py-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) reply(draft);
        }}
      >
        {typing ? (
          <>
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={t("answer")}
              aria-label={t("answer")}
              className="flex-1"
            />
            <Button type="submit" size="icon" aria-label={t("send")} disabled={!draft.trim()}>
              <Send className="size-4" />
            </Button>
          </>
        ) : (
          <p className="flex-1 text-2sm text-muted-foreground">{sim.waiting ? t("tapOption") : t("finished")}</p>
        )}
        <Button
          type="button"
          variant="outline"
          size={typing ? "icon" : "default"}
          aria-label={t("restart")}
          title={t("restart")}
          onClick={() => setSim(startSimulation(nodes, start))}
        >
          <RotateCcw className="size-4" />
          {typing ? null : t("restart")}
        </Button>
      </form>
    </div>
  );
}

const MEDIA_ICONS = { image: ImageIcon, video: Video, document: FileText } as const;

function SimLine({ event, onPick }: { event: SimEvent; onPick?: (option: SimOption) => void }) {
  const t = useTranslations("Flows.test");
  if (event.kind === "customer") {
    return (
      <p className="max-w-[85%] self-end rounded-xl rounded-br-sm bg-primary px-3.5 py-2 text-sm break-words whitespace-pre-wrap text-primary-foreground">
        {event.text}
      </p>
    );
  }
  if (event.kind === "note") {
    const problem = event.note === "dead_end" || event.note === "loop";
    return (
      <p
        className={cn(
          "self-center rounded-full px-3 py-1 text-center text-xs",
          problem ? "bg-status-warning-bg text-status-warning" : "bg-card text-muted-foreground"
        )}
      >
        {t(`note.${event.note}`)}
      </p>
    );
  }
  const MediaIcon = event.media ? MEDIA_ICONS[event.media.type] : ImageIcon;
  return (
    <div className="w-fit max-w-[85%] min-w-40 self-start overflow-hidden rounded-xl rounded-bl-sm border border-border bg-card text-sm">
      <div className="space-y-1 px-3.5 py-2.5">
        {event.media ? (
          <p className="flex items-center gap-2 rounded-lg bg-muted px-3 py-5 text-xs font-medium text-muted-foreground">
            <MediaIcon className="size-4 shrink-0" />
            {t(event.media.url ? `media.${event.media.type}` : "media.missing")}
          </p>
        ) : null}
        {event.header ? <p className="font-semibold text-foreground">{event.header}</p> : null}
        {event.text ? (
          <p className="break-words whitespace-pre-wrap text-foreground">{event.text}</p>
        ) : event.media ? null : (
          <p className="text-muted-foreground italic">{t("emptyMessage")}</p>
        )}
        {event.footer ? <p className="text-xs text-muted-foreground">{event.footer}</p> : null}
      </div>
      {event.options?.map((option) => (
        <button
          key={option.id}
          type="button"
          disabled={!onPick}
          onClick={() => onPick?.(option)}
          className="block w-full border-t border-border px-3.5 py-2 text-center font-medium text-link transition-colors enabled:hover:bg-primary-soft disabled:opacity-60"
        >
          {option.title || "…"}
        </button>
      ))}
    </div>
  );
}

/** Docked beside the stage by the header's "Test flow". */
export function FlowTestPanel({ onClose }: { onClose: () => void }) {
  const t = useTranslations("Flows.test");
  const { state } = useFlowEditor();
  return (
    <aside aria-label={t("title")} className={PANEL_CLASS}>
      <header className="flex items-start gap-3 border-b border-border px-6 py-5">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold text-foreground">{t("title")}</h2>
          <p className="mt-0.5 text-2sm text-muted-foreground">{t("hint")}</p>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label={t("close")}>
          <X className="size-4.5" />
        </Button>
      </header>
      <FlowSimulator start={state.entry_node_id} />
    </aside>
  );
}
