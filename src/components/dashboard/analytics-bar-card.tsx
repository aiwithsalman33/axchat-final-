'use client'

import { useState } from 'react'
import { BarChart2 } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'

import { BarChart } from '@/components/tremor/bar-chart'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { bucketDate, type DashboardOverview } from '@/lib/dashboard/overview'
import { cn } from '@/lib/utils'

type BreakdownTab = 'activity' | 'pipeline' | 'broadcast' | 'hours'
type PipelineMetric = 'count' | 'value'

/**
 * Always-visible grouped Bar Chart card on the Dashboard so users see
 * both a smooth Line Chart (MessageVolumeCard) and a Bar Chart with
 * filter tabs simultaneously — powered 100% by real DashboardOverview data.
 */
export function AnalyticsBarCard({ data }: { data: DashboardOverview | null }) {
  const t = useTranslations('Dashboard.overview.analyticsBar')
  const tCamp = useTranslations('Dashboard.overview.campaigns')
  const format = useFormatter()

  const [tab, setTab] = useState<BreakdownTab>('activity')
  const [pipelineMetric, setPipelineMetric] = useState<PipelineMetric>('count')

  const hourLabel = (hour: number) =>
    format.dateTime(new Date(2000, 0, 1, hour), { hour: 'numeric' })

  const byHour = data?.unit === 'hour'
  const days = data?.days ?? 1
  const newChatsLabel = t('newChats')
  const resolvedLabel = t('resolved')
  const dealsWonLabel = t('dealsWon')
  const countLabel = t('dealCount')
  const valueLabel = t('dealValue')

  const activityData = (data?.volume.series ?? []).map((p) => {
    const d = bucketDate(p.t)
    return {
      label: byHour
        ? hourLabel(d.getHours())
        : format.dateTime(d, days <= 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' }),
      [newChatsLabel]: p.newConversations,
      [resolvedLabel]: p.resolved,
      [dealsWonLabel]: p.dealsWon,
    }
  })

  const firstPipelineId = data?.pipeline.pipelines[0]?.id ?? null
  const stages = (data?.pipeline.stages ?? []).filter((s) =>
    firstPipelineId ? s.pipelineId === firstPipelineId : true,
  )
  const pipelineData = stages.map((s) => ({
    label: s.name,
    [pipelineMetric === 'count' ? countLabel : valueLabel]:
      pipelineMetric === 'count' ? s.dealCount : s.totalValue,
  }))

  const b = data?.campaigns.latestBroadcast ?? null
  const broadcastData = b
    ? [
        { label: tCamp('delivered'), [countLabel]: b.delivered },
        { label: tCamp('read'), [countLabel]: b.read },
        { label: tCamp('replied'), [countLabel]: b.replied },
        { label: tCamp('failed'), [countLabel]: b.failed },
      ]
    : []

  const hoursData = (data?.volume.hourly ?? []).map((count, hour) => ({
    label: hourLabel(hour),
    [newChatsLabel]: Math.round((count / days) * 10) / 10,
  }))

  const hasActivity = activityData.some(
    (d) =>
      Number(d[newChatsLabel] ?? 0) > 0 ||
      Number(d[resolvedLabel] ?? 0) > 0 ||
      Number(d[dealsWonLabel] ?? 0) > 0,
  )
  const hasPipeline = pipelineData.some((d) => Number(Object.values(d)[1] ?? 0) > 0)
  const hasBroadcast = broadcastData.some((d) => Number(d[countLabel] ?? 0) > 0)
  const hasHours = hoursData.some((d) => Number(d[newChatsLabel] ?? 0) > 0)

  const tabs: { id: BreakdownTab; label: string }[] = [
    { id: 'activity', label: t('tabActivity') },
    { id: 'pipeline', label: t('tabPipeline') },
    { id: 'broadcast', label: t('tabBroadcast') },
    { id: 'hours', label: t('tabHours') },
  ]

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-primary-soft-2 bg-primary-soft text-primary-soft-foreground">
            <BarChart2 className="size-4" aria-hidden />
          </span>
          {t('title')}
        </CardTitle>
        <CardDescription>{t('description')}</CardDescription>
        <CardAction className="flex flex-wrap items-center gap-1.5">
          {tabs.map((item) => {
            const active = tab === item.id
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setTab(item.id)}
                className={cn(
                  'rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                  active
                    ? 'border-primary bg-primary text-primary-foreground shadow-soft'
                    : 'border-border bg-card text-muted-foreground hover:border-primary-soft-2 hover:text-foreground',
                )}
              >
                {item.label}
              </button>
            )
          })}
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-3">
        {!data ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <>
            {tab === 'pipeline' && stages.length > 0 ? (
              <div className="flex items-center justify-end gap-1.5">
                {(['count', 'value'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={pipelineMetric === m}
                    onClick={() => setPipelineMetric(m)}
                    className={cn(
                      'rounded-md border px-2.5 py-1 text-xs font-medium transition-colors',
                      pipelineMetric === m
                        ? 'border-primary-soft-2 bg-primary-soft text-primary-soft-foreground'
                        : 'border-transparent bg-muted text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {m === 'count' ? countLabel : valueLabel}
                  </button>
                ))}
              </div>
            ) : null}

            {tab === 'activity' ? (
              hasActivity ? (
                <BarChart
                  className="h-64"
                  data={activityData}
                  index="label"
                  categories={[newChatsLabel, resolvedLabel, dealsWonLabel]}
                  colors={['series1', 'series2', 'gray']}
                  yAxisWidth={36}
                  valueFormatter={(v) => format.number(v)}
                />
              ) : (
                <EmptyState compact icon={BarChart2} title={t('empty')} />
              )
            ) : tab === 'pipeline' ? (
              hasPipeline ? (
                <BarChart
                  className="h-64"
                  data={pipelineData}
                  index="label"
                  categories={[pipelineMetric === 'count' ? countLabel : valueLabel]}
                  colors={['series1']}
                  showLegend={false}
                  yAxisWidth={48}
                  valueFormatter={(v) => format.number(v)}
                />
              ) : (
                <EmptyState compact icon={BarChart2} title={t('empty')} />
              )
            ) : tab === 'broadcast' ? (
              hasBroadcast ? (
                <BarChart
                  className="h-64"
                  data={broadcastData}
                  index="label"
                  categories={[countLabel]}
                  colors={['series1']}
                  showLegend={false}
                  yAxisWidth={40}
                  valueFormatter={(v) => format.number(v)}
                />
              ) : (
                <EmptyState compact icon={BarChart2} title={t('empty')} />
              )
            ) : hasHours ? (
              <BarChart
                className="h-64"
                data={hoursData}
                index="label"
                categories={[newChatsLabel]}
                colors={['series1']}
                showLegend={false}
                yAxisWidth={36}
                valueFormatter={(v) => format.number(v, { maximumFractionDigits: 1 })}
              />
            ) : (
              <EmptyState compact icon={BarChart2} title={t('empty')} />
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
