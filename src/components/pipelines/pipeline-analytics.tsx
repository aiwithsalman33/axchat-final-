"use client";

import { useMemo, useState } from "react";
import type { Deal, PipelineStage } from "@/types";
import { Info, TrendingUp } from "lucide-react";
import { StatTile } from "@/components/ui/stat-tile";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useAuth } from "@/hooks/use-auth";
import { formatCurrencyShort, formatCurrencyTotals, sumByCurrency, type CurrencyTotals } from "@/lib/currency";
import { dealKpis } from "@/lib/pipelines/deal-analytics";
import { useFormatter, useTranslations } from "next-intl";

interface PipelineAnalyticsProps {
  stages: PipelineStage[];
  deals: Deal[];
}

/**
 * Weighted pipeline value: value × per-stage probability.
 * First stage ≈ 10%, stages interpolate up to 90% before the final stage,
 * final stage (Won) = 100%. Lost deals excluded.
 */
function computeStageProbability(
  stage: PipelineStage,
  sortedStages: PipelineStage[],
): number {
  const n = sortedStages.length;
  if (n <= 1) return 1;
  const index = sortedStages.findIndex((s) => s.id === stage.id);
  if (index < 0) return 0;
  if (index === n - 1) return 1;
  const slots = n - 1;
  if (slots <= 1) return 0.1;
  const t = index / (slots - 1);
  return 0.1 + t * (0.9 - 0.1);
}

function MetricInfo({ label, tooltip }: { label: string; tooltip: string }) {
  const t = useTranslations("Pipelines.analytics");
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={t("howCalculated", { label })}
            className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
          />
        }
      >
        <Info className="size-3.5" />
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-xs text-left">
        {tooltip}
      </TooltipContent>
    </Tooltip>
  );
}

/** The four headline figures above the board and the list. */
export function PipelineKpis({ deals }: { deals: Deal[] }) {
  const t = useTranslations("Pipelines.analytics");
  const format = useFormatter();
  const { defaultCurrency } = useAuth();
  const [now] = useState(() => Date.now());
  const kpis = useMemo(() => dealKpis(deals, now, defaultCurrency), [deals, now, defaultCurrency]);
  const tiles = [
    { key: "openPipeline", value: formatCurrencyTotals(kpis.open, defaultCurrency, formatCurrencyShort) },
    { key: "won30", value: formatCurrencyTotals(kpis.wonRecently, defaultCurrency, formatCurrencyShort) },
    {
      key: "winRate",
      value:
        kpis.winRate == null
          ? t("none")
          : format.number(kpis.winRate, { style: "percent", maximumFractionDigits: 1 }),
    },
    {
      key: "avgCycle",
      value: kpis.avgCycleDays == null ? t("none") : t("days", { count: Math.round(kpis.avgCycleDays * 10) / 10 }),
    },
  ] as const;
  return (
    <TooltipProvider>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {tiles.map(({ key, value }) => (
          <div key={key} className="rounded-lg border border-border bg-card p-5 shadow-card">
            <div className="flex items-center gap-1">
              <p className="truncate text-sm text-muted-foreground">{t(key)}</p>
              <MetricInfo label={t(key)} tooltip={t(`${key}Tooltip`)} />
              <TrendingUp className="ml-auto size-5 shrink-0 text-muted-foreground" aria-hidden />
            </div>
            <p className="mt-2.5 truncate text-[1.625rem] leading-8 font-bold tracking-tight text-foreground tabular-nums">{value}</p>
          </div>
        ))}
      </div>
    </TooltipProvider>
  );
}

/** The pipeline's totals, at the top of the Analytics tab. */
export function PipelineAnalytics({ stages, deals }: PipelineAnalyticsProps) {
  const t = useTranslations("Pipelines.analytics");
  const { defaultCurrency } = useAuth();
  const sortedStages = useMemo(
    () => [...stages].sort((a, b) => a.position - b.position),
    [stages],
  );

  const stats = useMemo(() => {
    const active = deals.filter((d) => d.status !== "lost");
    const openDeals = active.filter((d) => d.status !== "won");

    const totalCount = active.length;
    // Per currency: each deal can have its own.
    const totalValue = sumByCurrency(active, defaultCurrency);
    const counts = sumByCurrency(active.map((d) => ({ value: 1, currency: d.currency })), defaultCurrency);
    const avgValue: CurrencyTotals = Object.fromEntries(
      Object.entries(totalValue).map(([code, total]) => [code, total / counts[code]]),
    );

    const stageById = new Map(sortedStages.map((s) => [s.id, s]));
    const weightedValue = sumByCurrency(
      openDeals.map((d) => {
        const stage = stageById.get(d.stage_id);
        const prob = stage ? computeStageProbability(stage, sortedStages) : 0;
        return { value: Number(d.value || 0) * prob, currency: d.currency };
      }),
      defaultCurrency,
    );

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const thisMonth = (d: Deal) => {
      const ts = d.updated_at ?? d.created_at;
      return ts ? new Date(ts) >= monthStart : false;
    };
    const wonThisMonth = deals.filter(
      (d) => d.status === "won" && thisMonth(d),
    ).length;
    const lostThisMonth = deals.filter(
      (d) => d.status === "lost" && thisMonth(d),
    ).length;

    return {
      totalCount,
      totalValue,
      avgValue,
      weightedValue,
      wonThisMonth,
      lostThisMonth,
    };
  }, [deals, sortedStages, defaultCurrency]);

  // Won and lost this month share one tile.
  return (
    <TooltipProvider>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatTile
          label={t("totalDeals")}
          info={<MetricInfo label={t("totalDeals")} tooltip={t("totalDealsTooltip")} />}
          value={String(stats.totalCount)}
        />
        <StatTile
          label={t("pipelineValue")}
          info={<MetricInfo label={t("pipelineValue")} tooltip={t("pipelineValueTooltip")} />}
          value={formatCurrencyTotals(stats.totalValue, defaultCurrency)}
        />
        <StatTile
          label={t("avgDealSize")}
          info={<MetricInfo label={t("avgDealSize")} tooltip={t("avgDealSizeTooltip")} />}
          value={formatCurrencyTotals(stats.avgValue, defaultCurrency)}
        />
        <StatTile
          label={t("weightedValue")}
          info={<MetricInfo label={t("weightedValue")} tooltip={t("weightedValueTooltip")} />}
          value={formatCurrencyTotals(stats.weightedValue, defaultCurrency)}
        />
        <StatTile
          label={t("wonLost")}
          info={<MetricInfo label={t("wonLost")} tooltip={`${t("wonThisMonthTooltip")} ${t("lostThisMonthTooltip")}`} />}
          value={
            <>
              <span className="text-status-good-text">{stats.wonThisMonth}</span>
              <span className="text-muted-foreground"> / </span>
              <span className="text-status-critical-text">{stats.lostThisMonth}</span>
            </>
          }
          className="col-span-2 sm:col-span-1"
        />
      </div>
    </TooltipProvider>
  );
}
