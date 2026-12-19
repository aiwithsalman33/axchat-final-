"use client";

import { createContext, useContext, type ReactNode } from "react";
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

/** Where a deal's lead came from: the website form's name, or "Meta lead". Other deals show `fallback`. */
export function DealSourceBadge({
  deal,
  formTitles,
  fallback = null,
}: {
  deal: Deal;
  formTitles: ReadonlyMap<string, string>;
  fallback?: ReactNode;
}) {
  const t = useTranslations("Pipelines.card");
  const source = dealSource(deal);
  if (source === "other") return fallback;
  const form = source === "form";
  const label = form ? ((deal.form_id && formTitles.get(deal.form_id)) || t("fromForm")) : t("fromMeta");
  const Icon = form ? FileText : Megaphone;
  return (
    <span
      title={label}
      className={cn(
        "inline-flex max-w-full min-w-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
        form ? "bg-primary-soft text-primary-soft-foreground" : "bg-muted text-foreground",
      )}
    >
      <Icon className="size-3 shrink-0" aria-hidden />
      <span className="truncate">{label}</span>
    </span>
  );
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
  const won = deal.status === "won";
  const lost = deal.status === "lost";

  return (
    <button
      type="button"
      onClick={(e) => {
        // A plain tap still clicks: the board's sensors need 5px of
        // movement (mouse) or a long press (touch) to start a drag.
        if (isOverlay) return;
        e.stopPropagation();
        onEdit(deal);
      }}
      className={cn(
        // relative: keeps the sr-only stage label inside the card, so it
        // can't escape the board's scroll box and widen the page.
        "group relative w-full cursor-pointer rounded-xl border border-border bg-card px-3.5 py-2.5 text-left transition-[border-color,box-shadow,transform] duration-150",
        isOverlay ? "rotate-1 shadow-pop border-primary-soft-2" : "shadow-card hover:border-primary-soft-2 hover:shadow-[0_6px_16px_-6px_rgb(99_85_235/0.16)]",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <h4 className="min-w-0 flex-1 line-clamp-2 text-sm leading-snug font-semibold break-words text-foreground" title={deal.title}>
          {deal.title}
        </h4>
        {assigneeLabel ? (
          <span
            title={assigneeLabel}
            aria-label={assigneeLabel}
            className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-soft-foreground"
          >
            {assigneeLabel.charAt(0).toUpperCase()}
          </span>
        ) : null}
      </div>
      <p className="truncate text-2sm text-muted-foreground">{contactLabel}</p>
      {/* Value and source share a line, so more deals fit in a column. */}
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <p
          className={cn(
            "shrink-0 text-2sm font-medium tabular-nums",
            won ? "text-status-good-text" : lost ? "text-status-critical-text" : "text-foreground",
          )}
        >
          {formatCurrency(deal.value, deal.currency)}
          {won ? ` · ${t("closedWon")}` : lost ? ` · ${t("lost")}` : null}
          {!won && !lost && deal.expected_close_date ? (
            <span className="text-muted-foreground"> · {closeDateLabel(deal.expected_close_date, locale)}</span>
          ) : null}
        </p>
        <DealSourceBadge deal={deal} formTitles={formTitles} />
      </div>
      {/* Stage name for screen readers (the column says it visually). */}
      {stage ? <span className="sr-only">{stage.name}</span> : null}
    </button>
  );
}
