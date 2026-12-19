"use client";

import { Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

const BUTTON =
  "flex h-9 items-center justify-center rounded-md text-foreground transition-colors hover:bg-primary-soft";

/** "− 100% + | Fit": the zoom of an editor's canvas. */
export function ZoomBar({
  zoom,
  onZoomIn,
  onZoomOut,
  onFit,
}: {
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
}) {
  const t = useTranslations("Flows.builder");
  return (
    <div
      role="group"
      aria-label={t("zoom")}
      className="flex items-center rounded-lg border border-border bg-card p-1 text-2sm font-medium shadow-card"
    >
      <button type="button" aria-label={t("zoomOut")} onClick={onZoomOut} className={cn(BUTTON, "w-9")}>
        <Minus className="size-4" />
      </button>
      <span className="w-12 text-center text-foreground tabular-nums">{Math.round(zoom * 100)}%</span>
      <button type="button" aria-label={t("zoomIn")} onClick={onZoomIn} className={cn(BUTTON, "w-9")}>
        <Plus className="size-4" />
      </button>
      <span aria-hidden className="mx-1 h-5 w-px bg-border" />
      <button type="button" onClick={onFit} className={cn(BUTTON, "px-3")}>
        {t("zoomFit")}
      </button>
    </div>
  );
}
