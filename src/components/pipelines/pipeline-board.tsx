"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  useDroppable,
  useDraggable,
  closestCorners,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import type { Deal, PipelineStage } from "@/types";
import { DealCard } from "./deal-card";
import { Button } from "@/components/ui/button";
import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { Plus } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { formatCurrencyShort, formatCurrencyTotals, sumByCurrency } from "@/lib/currency";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import {
  CLOSED_COLUMN_ID,
  RECENT_CLOSED_DAYS,
  closedDeals,
  isClosed,
  resolveDrop,
  type ClosedSide,
  type DropAction,
} from "@/lib/pipelines/board-drop";

interface PipelineBoardProps {
  stages: PipelineStage[];
  deals: Deal[];
  /** A drop resolved to an action (move / mark won or lost / reopen). */
  onDrop: (action: DropAction) => void;
  onAddDeal: (stageId: string) => void;
  onEditDeal: (deal: Deal) => void;
}

// A column is never taller than the screen: its cards scroll inside it,
// with the header and "Add deal" always in view. On desktop the height
// leaves room for the page's header, filters and totals.
const COLUMN =
  "max-h-[max(24rem,calc(100dvh-3.5rem-var(--tabbar-h)-env(safe-area-inset-bottom)-2rem))] lg:h-[max(28rem,calc(100dvh-23rem))] lg:max-h-none flex w-[85vw] min-w-[260px] max-w-[320px] shrink-0 snap-start flex-col p-3 lg:w-auto lg:min-w-[232px] lg:max-w-none lg:flex-1 lg:basis-[240px] lg:shrink lg:snap-none";

/**
 * Kanban (docs/design/deals.png): one column per stage with the open
 * deals, then a Won | Lost column driven by status (not a stage) with
 * the deals closed in the last 30 days. Drag a card onto a stage to
 * move it, onto the end column to mark it won or lost, or a closed card
 * onto a stage to reopen it there. Mouse, touch (press and hold) and
 * keyboard (Space to pick up, arrows to move, Space to drop, Escape to
 * cancel). Long columns scroll on their own.
 */
export function PipelineBoard({ stages, deals, onDrop, onAddDeal, onEditDeal }: PipelineBoardProps) {
  const { defaultCurrency } = useAuth();
  const [activeDealId, setActiveDealId] = useState<string | null>(null);
  const [closedSide, setClosedSide] = useState<ClosedSide>("won");
  const [showAllClosed, setShowAllClosed] = useState(false);
  const [now] = useState(() => Date.now());

  const sortedStages = useMemo(() => [...stages].sort((a, b) => a.position - b.position), [stages]);
  const stageIds = useMemo(() => sortedStages.map((s) => s.id), [sortedStages]);

  const dealsByStage = useMemo(() => {
    const map = new Map<string, Deal[]>();
    for (const stage of sortedStages) map.set(stage.id, []);
    for (const deal of deals) {
      if (isClosed(deal)) continue;
      map.get(deal.stage_id)?.push(deal);
    }
    return map;
  }, [sortedStages, deals]);

  const closed = useMemo(
    () => closedDeals(deals, closedSide, now, showAllClosed),
    [deals, closedSide, now, showAllClosed],
  );
  const recentCounts = useMemo(
    () => ({ won: closedDeals(deals, "won", now).length, lost: closedDeals(deals, "lost", now).length }),
    [deals, now],
  );
  const allClosedCount = useMemo(() => deals.filter((d) => d.status === closedSide).length, [deals, closedSide]);

  const sensors = useSensors(
    // 5px activation distance avoids clicks being read as drags.
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // Touch: a swipe scrolls the column; press and hold to drag.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );

  const activeDeal = activeDealId ? (deals.find((d) => d.id === activeDealId) ?? null) : null;

  function handleDragStart(event: DragStartEvent) {
    setActiveDealId(String(event.active.id));
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveDealId(null);
    const action = resolveDrop({
      deal: deals.find((d) => d.id === String(event.active.id)),
      overId: event.over ? String(event.over.id) : null,
      stageIds,
      closedSide,
    });
    if (action) onDrop(action);
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveDealId(null)}
    >
      {/* Swipe-snaps one column at a time on phones; a thin scrollbar on
          desktop once many stages overflow. */}
      {/* Keyed by the first stage: before the stages load only Won | Lost is
          here, and scroll snapping would stay on it once they arrive. */}
      <div
        key={stages[0]?.id ?? "loading"}
        className="pipeline-scroll flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4 lg:snap-none"
      >
        {sortedStages.map((stage) => {
          const stageDeals = dealsByStage.get(stage.id) ?? [];
          return (
            <StageColumn
              key={stage.id}
              stage={stage}
              deals={stageDeals}
              total={formatCurrencyTotals(sumByCurrency(stageDeals, defaultCurrency), defaultCurrency, formatCurrencyShort)}
              onAddDeal={onAddDeal}
              onEditDeal={onEditDeal}
            />
          );
        })}
        <ClosedColumn
          side={closedSide}
          onSideChange={setClosedSide}
          deals={closed}
          total={formatCurrencyTotals(sumByCurrency(closed, defaultCurrency), defaultCurrency, formatCurrencyShort)}
          counts={recentCounts}
          showAll={showAllClosed}
          onShowAllChange={setShowAllClosed}
          allCount={allClosedCount}
          stages={sortedStages}
          onEditDeal={onEditDeal}
        />
      </div>

      <DragOverlay dropAnimation={{ duration: 200, easing: "cubic-bezier(0.2, 0, 0, 1)" }}>
        {activeDeal ? (
          <DealCard
            deal={activeDeal}
            stage={sortedStages.find((s) => s.id === activeDeal.stage_id) ?? null}
            onEdit={() => {}}
            isOverlay
          />
        ) : null}
      </DragOverlay>

      <style jsx>{`
        .pipeline-scroll {
          scroll-behavior: smooth;
        }
        @media (hover: none), (pointer: coarse) {
          .pipeline-scroll::-webkit-scrollbar {
            height: 0;
            display: none;
          }
          .pipeline-scroll {
            scrollbar-width: none;
          }
        }
        @media (hover: hover) and (pointer: fine) {
          .pipeline-scroll {
            scrollbar-width: thin;
            scrollbar-color: var(--border) transparent;
          }
        }
      `}</style>
    </DndContext>
  );
}

/**
 * A column's card area. The drop target is the outer box, not the part
 * that scrolls: dnd-kit shifts a target's position by its own scroll.
 */
function ColumnCards({
  dropRef,
  className,
  children,
}: {
  dropRef: (element: HTMLElement | null) => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      ref={dropRef}
      className={cn(
        "-mx-1.5 mt-2 flex min-h-0 flex-auto flex-col rounded-xl outline-2 outline-transparent outline-dashed transition-colors",
        className,
      )}
    >
      <div className="flex min-h-0 flex-auto flex-col gap-3 overflow-y-auto p-1.5 [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
        {children}
      </div>
    </div>
  );
}

function CountBadge({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-soft-2 text-xs font-semibold text-primary-soft-foreground tabular-nums">
      {children}
    </span>
  );
}

function StageColumn({
  stage,
  deals,
  total,
  onAddDeal,
  onEditDeal,
}: {
  stage: PipelineStage;
  deals: Deal[];
  /** The column's deals added up, per currency. */
  total: string;
  onAddDeal: (stageId: string) => void;
  onEditDeal: (deal: Deal) => void;
}) {
  const t = useTranslations("Pipelines.board");
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });

  return (
    <section aria-label={stage.name} className={cn(COLUMN, "group/column rounded-lg bg-column")}>
      <div className="@container flex items-start justify-between gap-2 px-0.5 py-1">
        {/* "New Lead · ₹1.42L" where the columns are wide enough, else the
            value goes under the name in all of them. */}
        <h3 className="flex min-w-0 flex-col text-md leading-6 font-semibold text-foreground @[14rem]:flex-row @[14rem]:gap-1.5">
          <span className="truncate" title={stage.name}>
            {stage.name}
          </span>
          <span className="shrink-0 tabular-nums @[14rem]:before:content-['·_']">{total}</span>
        </h3>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onAddDeal(stage.id)}
            aria-label={t("addDealTo", { stage: stage.name })}
            title={t("addDeal")}
            className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-opacity hover:bg-card hover:text-foreground focus-visible:opacity-100 pointer-fine:opacity-0 pointer-fine:group-hover/column:opacity-100"
          >
            <Plus className="size-4" aria-hidden />
          </button>
          <CountBadge>{deals.length}</CountBadge>
        </div>
      </div>

      {/* Only the card area is the drop target, so hovering the header
          doesn't light up the whole column. */}
      <ColumnCards dropRef={setNodeRef} className={isOver ? "bg-primary-soft outline-primary" : undefined}>
        {deals.length === 0 ? (
          <div className="flex items-center justify-center rounded-lg border-2 border-dashed border-primary-soft-2 py-10 text-2sm text-muted-foreground">
            {t("dropDealHere")}
          </div>
        ) : (
          deals.map((deal) => <DraggableDealCard key={deal.id} deal={deal} stage={stage} onEdit={onEditDeal} />)
        )}
      </ColumnCards>

    </section>
  );
}

function ClosedColumn({
  side,
  onSideChange,
  deals,
  total,
  counts,
  showAll,
  onShowAllChange,
  allCount,
  stages,
  onEditDeal,
}: {
  side: ClosedSide;
  onSideChange: (side: ClosedSide) => void;
  deals: Deal[];
  total: string;
  counts: { won: number; lost: number };
  showAll: boolean;
  onShowAllChange: (all: boolean) => void;
  allCount: number;
  stages: PipelineStage[];
  onEditDeal: (deal: Deal) => void;
}) {
  const t = useTranslations("Pipelines.board");
  const { setNodeRef, isOver } = useDroppable({ id: CLOSED_COLUMN_ID });

  return (
    <section
      aria-label={t("closedColumn")}
      className={cn(COLUMN, "rounded-lg border-2 border-dashed border-primary-soft-2 bg-column/45 lg:min-w-[264px]")}
    >
      <div className="flex items-center gap-2.5 py-1" title={showAll ? t("closedAll") : t("closedRecent", { days: RECENT_CLOSED_DAYS })}>
        <RadioGroup
          aria-label={t("closedColumn")}
          value={side}
          onValueChange={(v) => onSideChange(v as ClosedSide)}
          className="flex shrink-0 rounded-md bg-status-good-bg p-0.5"
        >
          {(["won", "lost"] as const).map((s) => (
            <Radio.Root
              key={s}
              value={s}
              className="cursor-pointer rounded px-2 py-0.5 text-2sm font-medium text-status-good-text transition-colors outline-none data-checked:bg-card data-checked:shadow-soft"
            >
              {t(s)}
            </Radio.Root>
          ))}
        </RadioGroup>
        <h3 className="min-w-0 flex-1 truncate text-md font-semibold text-foreground tabular-nums">
          {t(side)} · {total}
        </h3>
        <CountBadge>{showAll ? allCount : counts[side]}</CountBadge>
      </div>

      <ColumnCards dropRef={setNodeRef} className={isOver ? "bg-card outline-primary" : undefined}>
        {deals.length === 0 ? (
          <div className="flex flex-1 items-center justify-center px-4 py-10 text-center text-xs text-primary-soft-foreground">
            {side === "won" ? t("dropToWin") : t("dropToLose")}
          </div>
        ) : (
          deals.map((deal) => (
            <DraggableDealCard
              key={deal.id}
              deal={deal}
              stage={stages.find((s) => s.id === deal.stage_id) ?? null}
              onEdit={onEditDeal}
            />
          ))
        )}
      </ColumnCards>

      {allCount > counts[side] || showAll ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onShowAllChange(!showAll)}
          className="mt-2 w-full text-primary-soft-foreground hover:bg-card"
        >
          {showAll ? t("showRecent", { days: RECENT_CLOSED_DAYS }) : t("viewAllClosed", { count: allCount })}
        </Button>
      ) : null}
    </section>
  );
}

function DraggableDealCard({
  deal,
  stage,
  onEdit,
}: {
  deal: Deal;
  stage: PipelineStage | null;
  onEdit: (deal: Deal) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: deal.id });

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      className="shrink-0 rounded-xl select-none [-webkit-touch-callout:none]"
      style={{ opacity: isDragging ? 0.3 : 1, touchAction: "manipulation" }}
    >
      <DealCard deal={deal} stage={stage} onEdit={onEdit} />
    </div>
  );
}
