"use client";

import { useRef, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Pencil } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { WorkspaceMark, useWorkspaceTitle } from "@/components/workspace-logo";
import { cn } from "@/lib/utils";

/**
 * The bar over a full-window editor (flows, automations): brand, a way
 * back, the editable name and its status. `children` are the actions.
 */
export function EditorTopBar({
  backHref,
  back,
  backLabel,
  name,
  onNameChange,
  namePlaceholder,
  renameLabel,
  status,
  children,
}: {
  backHref: string;
  back: string;
  backLabel: string;
  name: string;
  onNameChange: (name: string) => void;
  namePlaceholder: string;
  renameLabel: string;
  status: { live: boolean; label: string };
  children: ReactNode;
}) {
  const workspace = useWorkspaceTitle();
  const nameRef = useRef<HTMLInputElement>(null);
  return (
    <header className="z-20 flex min-h-17 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-card px-4 py-2.5 lg:px-6">
      <Link href="/dashboard" className="hidden min-w-0 items-center gap-2.5 md:flex">
        <WorkspaceMark className="size-7" />
        <span className="max-w-40 truncate text-lg font-semibold text-foreground">{workspace}</span>
      </Link>
      <span aria-hidden className="mx-1.5 hidden h-8 w-px bg-border md:block" />
      <Link href={backHref} aria-label={backLabel} className={buttonVariants({ variant: "outline" })}>
        <ArrowLeft className="size-4" />
        {back}
      </Link>
      <div className="flex min-w-0 items-center gap-1">
        <input
          ref={nameRef}
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder={namePlaceholder}
          spellCheck={false}
          aria-label={namePlaceholder}
          className="field-sizing-content max-w-[min(22rem,46vw)] min-w-24 truncate rounded-lg border border-transparent bg-transparent px-2 py-1 text-base font-semibold text-foreground transition-colors outline-none placeholder:text-muted-foreground hover:bg-muted focus:bg-muted"
        />
        <button
          type="button"
          onClick={() => nameRef.current?.select()}
          aria-label={renameLabel}
          title={renameLabel}
          className="hidden size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:flex"
        >
          <Pencil className="size-4" />
        </button>
      </div>
      <span
        className={cn(
          "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
          status.live ? "bg-status-good-bg text-status-good-text" : "bg-muted text-muted-foreground"
        )}
      >
        <span aria-hidden className="size-1.5 rounded-full bg-current" />
        {status.label}
      </span>
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </header>
  );
}

/** "● Unsaved changes", beside the actions on a wide window. */
export function UnsavedNote({ label, title }: { label: string; title?: string }) {
  return (
    <span title={title} className="hidden items-center gap-1.5 text-xs font-medium text-status-warning xl:inline-flex">
      <span aria-hidden className="size-1.5 rounded-full bg-status-warning" />
      {label}
    </span>
  );
}
