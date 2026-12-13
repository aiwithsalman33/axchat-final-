"use client";

import { createContext, useContext } from "react";
import { FileText, Megaphone } from "lucide-react";
import type { Deal, PipelineStage } from "@/types";
import { formatCurrency } from "@/lib/currency";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { dealSource } from "@/lib/pipelines/deal-source";

/** Website form titles by forms.id, for the "from a form" badge (provided by the Deals page). */
export const DealFormTitlesContext = createContext<ReadonlyMap<string, string>>(new Map());

interface DealCardProps {
  deal: Deal;
  stage: PipelineStage | null;
  onEdit: (deal: Deal) => void;
  isOverlay?: boolean;
}

/** "Fri" within the coming week, otherwise "Nov 20" (or "Nov 20, 2027"). */
function closeDateLabel(iso: string, locale: string): string {
  const date = new Date(iso);
  const now = new Date();
  const days = (date.getTime() - now.getTime()) / 86_400_000;
  if (days >= -1 && days < 6) return new Intl.DateTimeFormat(locale, { weekday: "short" }).format(date);
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  }).format(date);
}

/**
 * A deal on the board (docs/design/deals.png): title, contact, then
 * value · expected close day. Closed deals end with "· Closed" (won,
 * green) or "· Lost" (red). Assignee initials on the right. A deal
 * opened for a website-form lead carries the form's name; one opened for
 * a Meta lead says so.
 */
export function DealCard({ deal, stage, onEdit, isOverlay }: DealCardProps) {
  const t = useTranslations("Pipelines.card");
  const locale = useLocale();
  const contactLabel = deal.contact?.name || deal.contact?.phone || t("noContact");
  const assigneeLabel = deal.assignee?.full_name || null;
  const formTitles = useContext(DealFormTitlesContext);
  const source = dealSource(deal);
  const formLabel = deal.form_id ? (formTitles.get(deal.form_id) ?? t("fromForm")) : t("fromForm");
  const won = deal.status === "won";
  const lost = deal.status === "lost";

  return (
    <button
      type="button"
      onClick={(e) => {
        // A plain tap still clicks: the PointerSensor needs 5px of
        // movement before it counts as a drag.
        if (isOverlay) return;
        e.stopPropagation();
        onEdit(deal);
      }}
      className={cn(
        // relative: keeps the sr-only stage label inside the card, so it
        // can't escape the board's scroll box and widen the page.
        "group relative w-full cursor-pointer rounded-2xl border border-border bg-card px-4 py-3.5 text-left transition-shadow",
        isOverlay ? "rotate-1 shadow-pop" : "shadow-xs hover:shadow-card",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <h4 className="min-w-0 flex-1 text-[15px] leading-snug font-semibold break-words text-foreground">
          {deal.title}
        </h4>
        {assigneeLabel ? (
          <span
            title={assigneeLabel}
            aria-label={assigneeLabel}
            className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[10px] font-semibold text-primary-soft-foreground"
          >
            {assigneeLabel.charAt(0).toUpperCase()}
          </span>
        ) : null}
      </div>
      <p className="mt-0.5 truncate text-sm text-muted-foreground">{contactLabel}</p>
      {source === "form" ? (
        <span
          title={formLabel}
          className="mt-1.5 inline-flex max-w-full items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-medium text-primary-soft-foreground"
        >
          <FileText className="size-3 shrink-0" aria-hidden />
          <span className="truncate">{formLabel}</span>
        </span>
      ) : source === "meta" ? (
        <span className="mt-1.5 inline-flex max-w-full items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground">
          <Megaphone className="size-3 shrink-0" aria-hidden />
          <span className="truncate">{t("fromMeta")}</span>
        </span>
      ) : null}
      <p
        className={cn(
          "mt-2 text-sm font-medium tabular-nums",
          won ? "text-status-good-text" : lost ? "text-status-critical" : "text-foreground",
        )}
      >
        {formatCurrency(deal.value, deal.currency)}
        {won ? ` · ${t("closedWon")}` : lost ? ` · ${t("lost")}` : null}
        {!won && !lost && deal.expected_close_date ? (
          <span className="text-muted-foreground"> · {closeDateLabel(deal.expected_close_date, locale)}</span>
        ) : null}
      </p>
      {/* Stage name for screen readers (the column says it visually). */}
      {stage ? <span className="sr-only">{stage.name}</span> : null}
    </button>
  );
}
