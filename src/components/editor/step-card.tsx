import type { ReactNode } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

/** The look of a step on an editor's canvas: 284 by 68, outlined when selected. */
export function stepCardClass(selected: boolean) {
  return cn(
    "relative flex h-17 w-71 items-center gap-3 rounded-xl border bg-card px-3.5 text-left shadow-card transition-[box-shadow,border-color] duration-150",
    selected ? "border-primary ring-4 ring-primary-soft-2" : "border-border hover:border-primary/50"
  );
}

/** Icon, name, key and the ready badge: what goes inside a step card. */
export function StepCardBody({
  icon,
  title,
  code,
  problem,
}: {
  icon: ReactNode;
  title: string;
  code: ReactNode;
  problem: "error" | "warning" | null;
}) {
  const t = useTranslations("Flows.builder");
  return (
    <>
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-foreground">{title}</span>
        <span className="block truncate font-mono text-xs text-muted-foreground">{code}</span>
      </span>
      {problem ? (
        <CircleAlert
          role="img"
          aria-label={t("stepNeedsWork")}
          className={cn("size-5 shrink-0", problem === "error" ? "text-status-critical-text" : "text-status-warning")}
        />
      ) : (
        <CircleCheck
          role="img"
          aria-label={t("stepReady")}
          className="size-5.5 shrink-0 fill-status-good stroke-card"
        />
      )}
    </>
  );
}

/** The pill on a branch. */
export const BRANCH_PILL = "max-w-32 truncate rounded-full px-2.5 py-1 text-xs leading-4 font-medium";
export const BRANCH_TONES = {
  yes: "bg-status-good-bg text-status-good-text",
  else: "bg-border text-foreground/80",
  plain: "bg-primary-soft-2 text-primary-soft-foreground",
} as const;

/** The round "+" on a connector. */
export const INSERT_BUTTON =
  "flex size-6.5 items-center justify-center rounded-full border border-input/60 bg-card text-muted-foreground transition-[color,background-color,border-color,opacity] hover:border-primary hover:bg-primary hover:text-primary-foreground data-[popup-open]:border-primary data-[popup-open]:bg-primary data-[popup-open]:text-primary-foreground";

/** A panel docked at the right of the stage; it covers the stage on a narrow window. */
export const PANEL_CLASS =
  "absolute inset-y-0 right-0 z-10 flex w-105 max-w-full flex-col border-l border-border bg-card shadow-pop lg:static lg:shrink-0 lg:shadow-none xl:w-112";
