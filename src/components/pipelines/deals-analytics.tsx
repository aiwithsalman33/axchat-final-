"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ChartColumn } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { BarChart } from "@/components/tremor/bar-chart";
import { LineChart } from "@/components/tremor/line-chart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useAuth } from "@/hooks/use-auth";
import { formatCurrency, formatCurrencyShort } from "@/lib/currency";
import {
  ANALYTICS_PERIODS,
  dealsBySource,
  dealTrend,
  inCurrency,
  openByStage,
  type AnalyticsPeriod,
  type DealMetric,
} from "@/lib/pipelines/deal-analytics";
import type { Deal, PipelineStage } from "@/types";

import { PipelineAnalytics } from "./pipeline-analytics";

/**
 * The Deals page's Analytics tab: the pipeline's totals, deals over time
 * (line), and open deals by stage and by source (bars). One filter row sets
 * the measure and the period for every chart.
 */
export function DealsAnalytics({ stages, deals }: { stages: PipelineStage[]; deals: Deal[] }) {
  const t = useTranslations("Pipelines.analytics");
  const tf = useTranslations("Pipelines.page.filters");
  const format = useFormatter();
  const { defaultCurrency } = useAuth();
  const [metric, setMetric] = useState<DealMetric>("count");
  const [period, setPeriod] = useState<AnalyticsPeriod>(90);
  const [now] = useState(() => Date.now());

  // Values in different currencies can't share an axis.
  const charted = useMemo(
    () => (metric === "value" ? inCurrency(deals, defaultCurrency) : deals),
    [deals, metric, defaultCurrency],
  );
  const trend = useMemo(() => dealTrend(charted, now, period, metric), [charted, now, period, metric]);
  const byStage = useMemo(() => openByStage(charted, stages, metric), [charted, stages, metric]);
  const bySource = useMemo(() => dealsBySource(charted, now, period, metric), [charted, now, period, metric]);

  const full = (v: number) => (metric === "value" ? formatCurrency(v, defaultCurrency) : format.number(v));
  const short = (v: number) => (metric === "value" ? formatCurrencyShort(v, defaultCurrency) : format.number(v));
  const axisWidth = metric === "value" ? 60 : 36;
  const created = t("created");
  const won = t("won");
  const lost = t("lost");
  const sourceName = { form: tf("formLeads"), meta: tf("metaLeads"), other: tf("other") };
  const measure = metric === "value" ? t("metricValue") : t("metricCount");

  return (
    <div className="space-y-4">
      <PipelineAnalytics stages={stages} deals={deals} />

      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl
          size="sm"
          aria-label={t("metric")}
          value={metric}
          onValueChange={setMetric}
          options={[
            { value: "count", label: t("metricCount") },
            { value: "value", label: t("metricValue") },
          ]}
        />
        <SegmentedControl
          size="sm"
          aria-label={t("period")}
          value={String(period)}
          onValueChange={(v) => setPeriod(Number(v) as AnalyticsPeriod)}
          options={ANALYTICS_PERIODS.map((d) => ({ value: String(d), label: t("lastDays", { days: d }) }))}
        />
        {metric === "value" && charted.length < deals.length ? (
          <p className="text-xs text-muted-foreground">{t("otherCurrencies", { currency: defaultCurrency })}</p>
        ) : null}
      </div>

      <ChartCard
        title={t("trendTitle")}
        description={t("trendDesc")}
        empty={trend.every((p) => p.created + p.won + p.lost === 0)}
      >
        <LineChart
          data={trend.map((p) => ({
            label: format.dateTime(new Date(p.start), { day: "numeric", month: "short" }),
            [created]: p.created,
            [won]: p.won,
            [lost]: p.lost,
          }))}
          index="label"
          categories={[created, won, lost]}
          colors={["series1", "series2", "series3"]}
          valueFormatter={full}
          yAxisFormatter={short}
          yAxisWidth={axisWidth}
        />
      </ChartCard>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard title={t("stageTitle")} description={t("stageDesc")} empty={byStage.every((s) => s.total === 0)}>
          <BarChart
            className="h-64"
            data={byStage.map((s) => ({ label: s.name, [measure]: s.total }))}
            index="label"
            categories={[measure]}
            colors={["series1"]}
            showLegend={false}
            allowDecimals={false}
            valueFormatter={full}
            yAxisFormatter={short}
            yAxisWidth={axisWidth}
          />
        </ChartCard>
        <ChartCard title={t("sourceTitle")} description={t("sourceDesc")} empty={bySource.every((s) => s.created === 0)}>
          <BarChart
            className="h-64"
            data={bySource.map((s) => ({ label: sourceName[s.source], [created]: s.created, [won]: s.won }))}
            index="label"
            categories={[created, won]}
            colors={["series1", "series2"]}
            legendPosition="center"
            allowDecimals={false}
            valueFormatter={full}
            yAxisFormatter={short}
            yAxisWidth={axisWidth}
          />
        </ChartCard>
      </div>
    </div>
  );
}

function ChartCard({
  title,
  description,
  empty,
  children,
}: {
  title: string;
  description: string;
  empty: boolean;
  children: ReactNode;
}) {
  const t = useTranslations("Pipelines.analytics");
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{empty ? <EmptyState compact icon={ChartColumn} title={t("empty")} /> : children}</CardContent>
    </Card>
  );
}
