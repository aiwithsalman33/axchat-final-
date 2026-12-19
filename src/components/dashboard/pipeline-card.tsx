'use client'

import Link from 'next/link'
import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'

import { ICONS } from '@/components/layout/nav-config'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatCurrencyTotals, sumByCurrency } from '@/lib/currency'
import { ratio, type DashboardOverview } from '@/lib/dashboard/overview'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'

export function PipelineCard({
  data,
  currency,
}: {
  data: DashboardOverview | null
  currency: string
}) {
  const t = useTranslations('Dashboard.overview.pipeline')
  const format = useFormatter()
  const [chosen, setChosen] = useState<string | null>(null)

  const pipelines = data?.pipeline.pipelines ?? []
  const pipelineId = chosen && pipelines.some((p) => p.id === chosen) ? chosen : (pipelines[0]?.id ?? null)
  const stages = (data?.pipeline.stages ?? []).filter((s) => s.pipelineId === pipelineId)
  const openValue = sumByCurrency(
    stages.flatMap((s) => Object.entries(s.valueByCurrency).map(([code, value]) => ({ currency: code, value }))),
    currency,
  )
  // Amounts in different currencies don't compare, so the bars then show deal counts.
  const mixed = Object.values(openValue).filter((v) => v !== 0).length > 1
  const barSize = (s: (typeof stages)[number]) => (mixed ? s.dealCount : s.totalValue)
  const maxBar = Math.max(1, ...stages.map(barSize))
  const openDeals = stages.reduce((sum, s) => sum + s.dealCount, 0)
  const stats = data?.pipeline.stats.find((s) => s.pipelineId === pipelineId) ?? null
  const winRate = stats ? ratio(stats.won, stats.won + stats.lost) : null
  const pipelineName = pipelines.find((p) => p.id === pipelineId)?.name

  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ICONS.deals className="size-4.5 text-muted-foreground" aria-hidden />
          {t('title')}
        </CardTitle>
        <CardDescription>{t('description')}</CardDescription>
        <CardAction>
          {pipelines.length > 1 ? (
            <Select value={pipelineId ?? ''} onValueChange={(v) => setChosen(String(v))}>
              <SelectTrigger size="sm" className="max-w-40" aria-label={t('choosePipeline')}>
                <SelectValue>{pipelineName}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {pipelines.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Link href="/pipelines" className="text-2sm font-medium text-link hover:underline">
              {t('link')}
            </Link>
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        {!data ? (
          <Skeleton className="h-44 w-full" />
        ) : openDeals === 0 ? (
          <EmptyState compact icon={ICONS.deals} title={t('empty')} description={t('emptyHint')} className="flex-1" />
        ) : (
          <ul className="space-y-2.5">
            {stages.map((s) => (
              <li key={s.id} className="grid grid-cols-[6.5rem_minmax(0,1fr)_auto] items-center gap-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate text-foreground">{s.name}</p>
                  <p className="text-xs text-muted-foreground">{t('deals', { count: s.dealCount })}</p>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-300"
                    style={{ width: `${Math.max(s.dealCount > 0 ? 4 : 0, (barSize(s) / maxBar) * 100)}%` }}
                  />
                </div>
                <span className="text-right font-medium text-foreground tabular-nums">
                  {formatCurrencyTotals(s.valueByCurrency, currency)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {data ? (
          <div className="mt-auto space-y-2 border-t border-border pt-3 text-xs text-muted-foreground">
            <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
              <span>
                {t('open')}{' '}
                <b className="font-semibold text-foreground tabular-nums">{formatCurrencyTotals(openValue, currency)}</b>
              </span>
              <span>
                {t('winRate')}{' '}
                <b className="font-semibold text-foreground tabular-nums">
                  {winRate == null ? t('none') : format.number(winRate, { style: 'percent' })}
                </b>
              </span>
              <span>
                {t('avgToWin')}{' '}
                <b className="font-semibold text-foreground tabular-nums">
                  {stats?.avgDaysToWin == null
                    ? t('none')
                    : t('days', { count: Math.max(1, Math.round(stats.avgDaysToWin)) })}
                </b>
              </span>
            </div>
            {winRate != null ? (
              <div aria-hidden className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full rounded-full bg-status-good transition-[width] duration-300"
                  style={{ width: `${Math.min(100, Math.round(winRate * 100))}%` }}
                />
              </div>
            ) : null}
            {stats && stats.idleDeals > 0 ? (
              <Link
                href="/pipelines"
                className="flex items-center gap-1.5 text-status-serious hover:underline"
              >
                <AlertTriangle className="size-3.5" aria-hidden />
                {t('idle', { count: stats.idleDeals })}
              </Link>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
