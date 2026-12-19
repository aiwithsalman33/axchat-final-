"use client";

/**
 * Settings panel, docked beside the canvas while a step is selected.
 * Setup mounts the same form the list view uses; Test runs a pretend chat
 * from this step; Run history lists the real runs that passed it.
 * `nokey` keeps React-Flow's Delete / Backspace from removing the step
 * while the panel has focus.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Flag, MoreHorizontal, Play, Trash2, X } from "lucide-react";

import { PANEL_CLASS } from "@/components/editor/step-card";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDayFormat } from "@/hooks/use-day-format";
import { sampleOutput } from "@/lib/flows/simulate";
import { cn } from "@/lib/utils";
import { useFlowEditor } from "./flow-editor-state";
import { FlowSimulator } from "./flow-test";
import { NodeConfigForm } from "./forms/node-config-form";
import { RUN_STATUS, type RunStatus } from "./run-status";
import type { BuilderNode } from "./shared";
import { TriggerPanel } from "./trigger-panel";
import { IssueLine } from "./validation-panel";

export const PANEL_ID = "flow-node-panel";

export function NodePanel({
  node,
  title,
  step,
  onClose,
}: {
  node: BuilderNode;
  title: string;
  step?: string;
  onClose: () => void;
}) {
  const t = useTranslations("Flows.builder");
  const { state, setState, dirty, issues, updateNodeConfig, removeNode } = useFlowEditor();
  const [tab, setTab] = useState("setup");
  const isEntry = state.entry_node_id === node.node_key;
  const own = issues.filter((i) => i.node_key === node.node_key);
  const triggerIssues = issues.filter((i) => i.scope === "trigger");
  const valid = own.length === 0 && (node.node_type !== "start" || triggerIssues.length === 0);

  return (
    <aside id={PANEL_ID} aria-label={title} className={cn("nokey", PANEL_CLASS)}>
      <header className="flex items-start gap-1 pt-6 pr-4 pl-6">
        <div className="min-w-0 flex-1">
          {step ? (
            <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
              {t("stepLabel", { step })}
            </p>
          ) : null}
          <h2 className="mt-1 text-xl font-semibold text-foreground">{title}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <code className="max-w-full truncate rounded-md bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
              {node.node_key}
            </code>
            {isEntry ? (
              <span className="rounded-md bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary-soft-foreground">
                {t("badgeEntry")}
              </span>
            ) : null}
          </div>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={t("stepMenu")} />}>
            <MoreHorizontal className="size-4.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            {isEntry ? null : (
              <DropdownMenuItem onClick={() => setState((s) => ({ ...s, entry_node_id: node.node_key }))}>
                <Flag className="size-4" />
                {t("setAsEntry")}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              variant="destructive"
              onClick={() => {
                removeNode(node.node_key);
                onClose();
              }}
            >
              <Trash2 className="size-4" />
              {t("deleteNode")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label={t("closePanel")}>
          <X className="size-4.5" />
        </Button>
      </header>

      <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="mt-4 flex min-h-0 flex-1 flex-col gap-0">
        <TabsList className="mx-6 w-auto max-w-none shrink-0">
          <TabsTrigger value="setup">{t("tabSetup")}</TabsTrigger>
          <TabsTrigger value="test">{t("tabTest")}</TabsTrigger>
          <TabsTrigger value="history">{t("tabHistory")}</TabsTrigger>
        </TabsList>

        <TabsContent value="setup" className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <div className="flex flex-col gap-4">
            {node.node_type === "start" ? (
              <TriggerPanel embedded state={state} setState={setState} triggerIssues={triggerIssues} t={t} />
            ) : null}
            <NodeConfigForm
              node={node}
              allNodes={state.nodes}
              showAdvanced={false}
              onUpdateConfig={(patch) => updateNodeConfig(node.node_key, patch)}
            />
            {own.length > 0 ? (
              <div className="flex flex-col gap-1">
                {own.map((issue, i) => (
                  <IssueLine key={i} issue={issue} />
                ))}
              </div>
            ) : null}
            <section>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-2sm font-semibold text-foreground">{t("sampleOutput")}</h3>
                <span
                  className={cn(
                    "flex items-center gap-1.5 text-xs font-medium",
                    valid ? "text-status-good-text" : "text-status-warning"
                  )}
                >
                  <span aria-hidden className="size-1.5 rounded-full bg-current" />
                  {valid ? t("validated") : t("stepNeedsWork")}
                </span>
              </div>
              <JsonBlock value={sampleOutput(node)} />
            </section>
          </div>
        </TabsContent>
        <TabsContent value="test" className="flex min-h-0 flex-1 flex-col">
          <FlowSimulator start={node.node_key} />
        </TabsContent>
        <TabsContent value="history" className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <StepRuns nodeKey={node.node_key} />
        </TabsContent>
      </Tabs>

      {tab === "setup" ? (
        <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-border px-6 py-3.5">
          <p role="status" className="text-2sm text-muted-foreground">
            {dirty ? t("unsaved") : t("saved")}
          </p>
          <Button onClick={() => setTab("test")}>
            <Play className="size-4" />
            {t("testStep")}
          </Button>
        </footer>
      ) : null}
    </aside>
  );
}

/** A small JSON object on a dark block, keys and text in their own colour. */
function JsonBlock({ value }: { value: Record<string, unknown> }) {
  const entries = Object.entries(value);
  return (
    <pre className="overflow-x-auto rounded-lg bg-foreground px-4 py-3.5 font-mono text-xs leading-6 text-background">
      {"{\n"}
      {entries.map(([key, v], i) => (
        <span key={key}>
          {"  "}
          <span className="text-sky-300">{JSON.stringify(key)}</span>
          {": "}
          <span className={typeof v === "string" ? "text-emerald-300" : "text-amber-200"}>{JSON.stringify(v)}</span>
          {i < entries.length - 1 ? "," : ""}
          {"\n"}
        </span>
      ))}
      {"}"}
    </pre>
  );
}

interface RunsResponse {
  runs?: { id: string; status: RunStatus; contact: { name: string | null; phone: string } | null }[];
  events?: { flow_run_id: string; node_key: string | null; created_at: string }[];
}

/** The latest real runs that reached this step, newest first. */
function StepRuns({ nodeKey }: { nodeKey: string }) {
  const t = useTranslations("Flows.logs");
  const tBuilder = useTranslations("Flows.builder");
  const { flow } = useFlowEditor();
  const { dayTime } = useDayFormat();
  const [data, setData] = useState<RunsResponse | "error" | null>(null);

  useEffect(() => {
    let live = true;
    fetch(`/api/flows/${flow.id}/runs`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((json: RunsResponse) => {
        if (live) setData(json);
      })
      .catch(() => {
        if (live) setData("error");
      });
    return () => {
      live = false;
    };
  }, [flow.id]);

  if (data === null) {
    return (
      <div className="space-y-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-14 w-full rounded-lg" />
        ))}
      </div>
    );
  }
  if (data === "error") return <p className="text-sm text-muted-foreground">{t("loadError")}</p>;

  const reached = new Map<string, string>();
  for (const e of data.events ?? []) {
    if (e.node_key === nodeKey && !reached.has(e.flow_run_id)) reached.set(e.flow_run_id, e.created_at);
  }
  const rows = (data.runs ?? []).flatMap((run) => {
    const at = reached.get(run.id);
    return at ? [{ ...run, at }] : [];
  });

  return (
    <div className="space-y-3">
      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
          {tBuilder("noStepRuns")}
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {rows.map((run) => (
            <li key={run.id} className="flex items-center gap-3 px-3.5 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">
                  {run.contact?.name?.trim() || run.contact?.phone || t("unknownContact")}
                </p>
                <p className="text-xs text-muted-foreground">{dayTime(run.at)}</p>
              </div>
              <span
                className={cn(
                  "shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium",
                  RUN_STATUS[run.status].classes
                )}
              >
                {t(RUN_STATUS[run.status].label)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Link href={`/flows/${flow.id}/runs`} className="inline-block text-2sm font-medium text-link hover:underline">
        {tBuilder("allRuns")}
      </Link>
    </div>
  );
}
