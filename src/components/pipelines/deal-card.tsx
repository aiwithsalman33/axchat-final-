"use client";

import { createContext, useContext, type ReactNode } from "react";
import { Users } from "lucide-react";
import type { Deal, PipelineStage } from "@/types";
import { formatCurrency } from "@/lib/currency";
import { useFormatter, useLocale, useNow, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { dealSource } from "@/lib/pipelines/deal-source";

/** Website form titles by forms.id, for the "from a form" badge (provided by the Deals page). */
export const DealFormTitlesContext = createContext<ReadonlyMap<string, string>>(new Map());

const CHIP = "inline-flex max-w-full min-w-0 items-center rounded-full px-2.5 py-0.5 text-xs leading-5 font-medium";

/** An open deal nobody has changed for this long shows "Idle 5d". */
const IDLE_DAYS = 5;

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
  return (
    <span
      title={label}
      className={cn(CHIP, form ? "bg-primary-soft-2 text-primary-soft-foreground" : "bg-blue-50 text-blue-700")}
    >
      <span className="truncate">{label}</span>
    </span>
  );
}

/**
 * A deal on the board: title with where it came from (or how long it has
 * been left alone), the value, then how
 * long it has been open (or when it closes, or closed) and the assignee's
 * initial. A deal opened for a website-form lead carries the form's name;
 * one opened for a Meta lead says so.
 */
export function DealCard({ deal, stage, onEdit, isOverlay }: DealCardProps) {
  const t = useTranslations("Pipelines.card");
  const locale = useLocale();
  const contactLabel = deal.contact?.name || deal.contact?.phone || t("noContact");
  const assigneeLabel = deal.assignee?.full_name || null;
  const formTitles = useContext(DealFormTitlesContext);
  const won = deal.status === "won";
  const lost = deal.status === "lost";
  const format = useFormatter();
  const now = useNow();
  const ago = (iso: string) => format.relativeTime(new Date(iso), { now, style: "narrow" });
  const idle = Math.floor((now.getTime() - Date.parse(deal.updated_at ?? deal.created_at)) / 86_400_000);
  const closedOn = deal.closed_at ?? deal.updated_at ?? deal.created_at;
  const timing = won
    ? t("closedAgo", { when: ago(closedOn) })
    : lost
      ? t("lostAgo", { when: ago(closedOn) })
      : deal.expected_close_date
        ? t("closes", { date: closeDateLabel(deal.expected_close_date, locale) })
        : ago(deal.created_at);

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
        "group relative w-full cursor-pointer rounded-lg border border-border bg-card p-4 text-left transition-[border-color,box-shadow,transform] duration-150",
        isOverlay ? "rotate-1 shadow-pop border-primary-soft-2" : "shadow-card hover:border-primary-soft-2 hover:shadow-[0_8px_20px_-8px_rgb(99_85_235/0.18)]",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <h4 className="line-clamp-2 min-w-0 flex-1 text-sm leading-6 font-medium break-words text-foreground" title={deal.title}>
          {deal.title}
        </h4>
        <span className="flex max-w-[55%] shrink-0">
          <DealSourceBadge
            deal={deal}
            formTitles={formTitles}
            fallback={
              idle >= IDLE_DAYS && !won && !lost ? (
                <span className={cn(CHIP, "bg-status-warning-bg text-status-warning")}>{t("idle", { days: idle })}</span>
              ) : null
            }
          />
        </span>
      </div>
      <p className="mt-0.5 text-h3 font-semibold text-foreground tabular-nums">{formatCurrency(deal.value, deal.currency)}</p>
      <div className="mt-2.5 flex min-h-6 items-center justify-between gap-2 text-2sm text-muted-foreground">
        <p className="flex min-w-0 items-center gap-2" title={[contactLabel, timing].join(" · ")}>
          {won || lost ? (
            <span
              aria-hidden
              className={cn("size-2.5 shrink-0 rounded-full", won ? "bg-status-good" : "bg-status-critical")}
            />
          ) : (
            <Users className="size-4 shrink-0" aria-hidden />
          )}
          <span className="sr-only">{contactLabel}. </span>
          <span className="truncate">{timing}</span>
        </p>
        {assigneeLabel ? (
          <span
            title={assigneeLabel}
            aria-label={assigneeLabel}
            className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-soft-2 text-xs font-semibold text-primary-soft-foreground"
          >
            {assigneeLabel.charAt(0).toUpperCase()}
          </span>
        ) : null}
      </div>
      {/* Stage name for screen readers (the column says it visually). */}
      {stage ? <span className="sr-only">{stage.name}</span> : null}
    </button>
  );
}
