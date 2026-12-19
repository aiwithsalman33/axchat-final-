"use client";

/**
 * Editor toolbar: brand, back link, the editable name and its status on the
 * left; the view switch, menu, Test flow and Publish on the right.
 *
 * Shared by the canvas and the list, and reads everything from the editor
 * context, so it stays in step with whichever view is changing the flow.
 *
 * Publish saves first. On a draft it also switches the flow on; on a flow
 * that is already live it puts the changes live.
 */

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  FileText,
  GitFork,
  History,
  List,
  Loader2,
  MoreHorizontal,
  PauseCircle,
  Play,
  Trash2,
} from "lucide-react";

import { EditorTopBar, UnsavedNote } from "@/components/editor/top-bar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useFlowEditor } from "./flow-editor-state";

export type EditorView = "canvas" | "list";

export function EditorHeader({
  view,
  onViewChange,
  testing,
  onTest,
}: {
  view: EditorView;
  /** Left out where only the list works (a phone). */
  onViewChange?: (view: EditorView) => void;
  testing: boolean;
  onTest: () => void;
}) {
  const router = useRouter();
  const t = useTranslations("Flows.header");
  const tBuilder = useTranslations("Flows.builder");
  const tList = useTranslations("Flows.list");
  const { flow, state, setState, dirty, saving, activating, canActivate, save, setStatus, deleteFlow } =
    useFlowEditor();
  const [describing, setDescribing] = useState(false);
  const live = state.status === "active";
  const busy = saving || activating;

  return (
    <>
      <EditorTopBar
        backHref="/flows"
        back={t("flows")}
        backLabel={t("backToFlows")}
        name={state.name}
        onNameChange={(name) => setState((s) => ({ ...s, name }))}
        namePlaceholder={t("namePlaceholder")}
        renameLabel={t("rename")}
        status={{ live, label: live ? t("published") : tList(state.status === "archived" ? "statusArchived" : "statusDraft") }}
      >
        {dirty ? <UnsavedNote label={t("edited")} title={t("unsavedHint")} /> : null}
        {onViewChange ? (
          <div
            role="group"
            aria-label={tBuilder("editorView")}
            className="hidden rounded-lg border border-border p-0.5 md:inline-flex"
          >
            <ViewButton
              active={view === "canvas"}
              onClick={() => onViewChange("canvas")}
              label={tBuilder("canvasView")}
              icon={<GitFork />}
            />
            <ViewButton
              active={view === "list"}
              onClick={() => onViewChange("list")}
              label={tBuilder("listView")}
              icon={<List />}
            />
          </div>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={t("more")} />}>
            <MoreHorizontal className="size-5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuItem onClick={() => router.push(`/flows/${flow.id}/runs`)}>
              <History className="size-4" />
              <span className="flex-1">{t("runs")}</span>
              <span className="text-xs text-muted-foreground tabular-nums">{flow.execution_count}</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setDescribing(true)}>
              <FileText className="size-4" />
              {t("descriptionLabel")}
            </DropdownMenuItem>
            {live ? (
              <DropdownMenuItem disabled={busy} onClick={() => void setStatus("draft")}>
                <PauseCircle className="size-4" />
                {t("unpublish")}
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => void deleteFlow()}>
              <Trash2 className="size-4" />
              {t("delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {!live && dirty ? (
          <Button variant="ghost" onClick={() => void save()} disabled={busy}>
            {t("saveDraft")}
          </Button>
        ) : null}
        <Button variant="outline" onClick={onTest} aria-pressed={testing}>
          <Play className="size-4" />
          {t("testFlow")}
        </Button>
        <Button
          onClick={() => void (live ? save() : setStatus("active"))}
          disabled={busy || (live ? !dirty : !canActivate)}
          title={live ? (dirty ? undefined : t("upToDate")) : canActivate ? undefined : t("fixIssues")}
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : null}
          {t("publish")}
        </Button>
      </EditorTopBar>

      <Dialog open={describing} onOpenChange={setDescribing}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("descriptionLabel")}</DialogTitle>
          </DialogHeader>
          <Textarea
            value={state.description}
            onChange={(e) => setState((s) => ({ ...s, description: e.target.value }))}
            placeholder={t("descriptionPlaceholder")}
            aria-label={t("descriptionLabel")}
            rows={4}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function ViewButton({
  active,
  onClick,
  label,
  icon,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  icon: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={cn(
        "flex size-8 items-center justify-center rounded-md transition-colors [&_svg]:size-4",
        active ? "bg-primary-soft text-primary-soft-foreground" : "text-muted-foreground hover:text-foreground"
      )}
    >
      {icon}
    </button>
  );
}
