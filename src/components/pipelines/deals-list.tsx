"use client";

import { useContext, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { Deal, PipelineStage } from "@/types";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { pageAfterShrink } from "@/lib/contacts/page-bounds";
import { formatCurrency } from "@/lib/currency";
import { CLOSED_COLUMN_ID, isClosed, resolveDrop, type DropAction } from "@/lib/pipelines/board-drop";
import { countDealsForList, filterDealsForList, type DealsListFilter } from "@/lib/pipelines/deals-view";
import { cn } from "@/lib/utils";
import { DealFormTitlesContext, DealSourceBadge } from "./deal-card";

const PAGE_SIZE = 25;

interface DealsListProps {
  stages: PipelineStage[];
  deals: Deal[];
  /** Changes when the page's own filters do: the list goes back to page 1. */
  resetKey: string;
  canEdit: boolean;
  /** A stage picked in a row: the same actions as a drop on the board. */
  onStageChange: (action: DropAction) => void;
  onEditDeal: (deal: Deal) => void;
}

/**
 * The deals as a paged table, for pipelines with many deals. Stage chips
 * with counts on top; the rows scroll under a fixed header, so the paging
 * stays in view. Each row's stage can be changed in place.
 */
export function DealsList({ stages, deals, resetKey, canEdit, onStageChange, onEditDeal }: DealsListProps) {
  const t = useTranslations("Pipelines.list");
  const tBoard = useTranslations("Pipelines.board");
  const tCard = useTranslations("Pipelines.card");
  const locale = useLocale();
  const formTitles = useContext(DealFormTitlesContext);
  const tableRef = useRef<HTMLDivElement>(null);

  const [pickedFilter, setPickedFilter] = useState<DealsListFilter>("all");
  const [pickedPage, setPickedPage] = useState(0);
  const [lastResetKey, setLastResetKey] = useState(resetKey);
  if (resetKey !== lastResetKey) {
    setLastResetKey(resetKey);
    setPickedPage(0);
  }

  const sortedStages = useMemo(() => [...stages].sort((a, b) => a.position - b.position), [stages]);
  const stageIds = useMemo(() => sortedStages.map((s) => s.id), [sortedStages]);
  const counts = useMemo(() => countDealsForList(deals), [deals]);

  // A stage of another pipeline (or a deleted one) falls back to All.
  const filter =
    pickedFilter === "won" || pickedFilter === "lost" || stageIds.includes(pickedFilter) ? pickedFilter : "all";
  const filtered = useMemo(() => filterDealsForList(deals, filter), [deals, filter]);

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = pageAfterShrink(pickedPage, total, PAGE_SIZE);
  const rows = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }),
    [locale],
  );

  function goTo(next: number) {
    setPickedPage(next);
    tableRef.current?.querySelector("[data-slot=table-container]")?.scrollTo({ top: 0 });
  }

  function changeStage(deal: Deal, value: string) {
    const closing = value === "won" || value === "lost";
    const action = resolveDrop({
      deal,
      overId: closing ? CLOSED_COLUMN_ID : value,
      stageIds,
      closedSide: value === "lost" ? "lost" : "won",
    });
    if (action) onStageChange(action);
  }

  const chip = (value: DealsListFilter, label: string, color?: string) => ({
    value,
    label: (
      <>
        {color ? <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} /> : null}
        {label}
        <span className="font-normal tabular-nums opacity-70">{counts.get(value) ?? 0}</span>
      </>
    ),
  });

  return (
    <div className="space-y-3">
      <div className="-mx-1 overflow-x-auto px-1 py-0.5 [scrollbar-width:none]">
        <SegmentedControl
          variant="chips"
          size="sm"
          aria-label={t("filterByStage")}
          value={filter}
          onValueChange={(v) => {
            setPickedFilter(v);
            goTo(0);
          }}
          options={[
            chip("all", t("all")),
            ...sortedStages.map((s) => chip(s.id, s.name, s.color)),
            chip("won", tBoard("won")),
            chip("lost", tBoard("lost")),
          ]}
        />
      </div>

      <div
        ref={tableRef}
        className="overflow-hidden rounded-2xl border border-border bg-card [&>[data-slot=table-container]]:[scrollbar-color:var(--border)_transparent] [&>[data-slot=table-container]]:[scrollbar-width:thin] [&>[data-slot=table-container]]:max-h-[max(22rem,calc(100dvh-var(--tabbar-h)-12rem))] lg:[&>[data-slot=table-container]]:max-h-[max(22rem,calc(100dvh-var(--topbar-h)-23rem))]"
      >
        <Table>
          <TableHeader>
            <TableRow>
              {[
                { key: "deal", className: "" },
                { key: "stage", className: "" },
                { key: "value", className: "text-right" },
                { key: "source", className: "hidden md:table-cell" },
                { key: "assignee", className: "hidden lg:table-cell" },
                { key: "closeDate", className: "hidden xl:table-cell" },
                { key: "created", className: "hidden lg:table-cell" },
              ].map((c) => (
                <TableHead key={c.key} className={cn("sticky top-0 z-10 bg-card-2", c.className)}>
                  {t(`columns.${c.key}`)}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-14 text-center text-muted-foreground">
                  {t("empty")}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((deal) => {
                const closed = isClosed(deal);
                return (
                  <TableRow key={deal.id} className="cursor-pointer" onClick={() => onEditDeal(deal)}>
                    <TableCell className="max-w-44 py-2 sm:max-w-72">
                      {/* The row is clickable; this button is its keyboard equivalent. */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditDeal(deal);
                        }}
                        className="block max-w-full truncate rounded-sm text-left font-semibold text-foreground outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/25"
                      >
                        {deal.title}
                      </button>
                      <span className="block truncate text-xs text-muted-foreground">
                        {deal.contact?.name || deal.contact?.phone || tCard("noContact")}
                      </span>
                    </TableCell>
                    <TableCell className="py-2" onClick={(e) => e.stopPropagation()}>
                      <select
                        aria-label={t("changeStage", { deal: deal.title })}
                        value={closed ? deal.status : deal.stage_id}
                        disabled={!canEdit}
                        onChange={(e) => changeStage(deal, e.target.value)}
                        className={cn(
                          "h-8 w-32 rounded-lg border border-input bg-background px-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25 disabled:opacity-70 sm:w-40",
                          deal.status === "won" && "text-status-good-text",
                          deal.status === "lost" && "text-status-critical",
                        )}
                      >
                        {sortedStages.map((s) => (
                          <option key={s.id} value={s.id} className="text-foreground">
                            {s.name}
                          </option>
                        ))}
                        {/* A closed deal is reopened onto a stage first, as on the board. */}
                        <optgroup label={t("closeAs")} className="text-foreground">
                          <option value="won" disabled={closed}>
                            {tCard("won")}
                          </option>
                          <option value="lost" disabled={closed}>
                            {tCard("lost")}
                          </option>
                        </optgroup>
                      </select>
                    </TableCell>
                    <TableCell className="py-2 text-right font-medium">
                      {formatCurrency(deal.value, deal.currency)}
                    </TableCell>
                    <TableCell className="hidden max-w-48 py-2 md:table-cell">
                      <DealSourceBadge deal={deal} formTitles={formTitles} fallback="—" />
                    </TableCell>
                    <TableCell className="hidden max-w-40 truncate py-2 text-muted-foreground lg:table-cell">
                      {deal.assignee?.full_name || "—"}
                    </TableCell>
                    <TableCell className="hidden py-2 text-muted-foreground xl:table-cell">
                      {deal.expected_close_date ? dateFormat.format(new Date(deal.expected_close_date)) : "—"}
                    </TableCell>
                    <TableCell className="hidden py-2 text-muted-foreground lg:table-cell">
                      {dateFormat.format(new Date(deal.created_at))}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {total > 0 ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
            {t("showing", { start: page * PAGE_SIZE + 1, end: page * PAGE_SIZE + rows.length, total })}
          </p>
          {totalPages > 1 ? (
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={t("previousPage")}
                disabled={page === 0}
                onClick={() => goTo(page - 1)}
              >
                <ChevronLeft aria-hidden />
              </Button>
              <span className="px-2 text-xs text-muted-foreground tabular-nums">
                {t("pageCount", { page: page + 1, total: totalPages })}
              </span>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={t("nextPage")}
                disabled={page >= totalPages - 1}
                onClick={() => goTo(page + 1)}
              >
                <ChevronRight aria-hidden />
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
