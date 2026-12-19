'use client'

import { ChevronDown, MessageSquare } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'

import { LineChart } from '@/components/tremor/line-chart'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { OVERVIEW_RANGES, bucketDate, type DashboardOverview, type OverviewRange } from '@/lib/dashboard/overview'

/** "Last 7 days ⌄": the period every chart on Home follows. */
export function RangeMenu({ range, onRangeChange }: { range: OverviewRange; onRangeChange: (r: OverviewRange) => void }) {
  const t = useTranslations('Dashboard.overview.home')
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>
        <span className="sr-only">{t('rangeLabel')}: </span>
        {t('rangeOption', { days: range })}
        <ChevronDown className="text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuRadioGroup value={String(range)} onValueChange={(v) => onRangeChange(Number(v) as OverviewRange)}>
          {OVERVIEW_RANGES.map((r) => (
            <DropdownMenuRadioItem key={r} value={String(r)}>
              {t('rangeOption', { days: r })}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Messages in and out over the chosen period, as two smooth lines. */
export function ChatVolumeCard({
  data,
  range,
  onRangeChange,
}: {
  data: DashboardOverview | null
  range: OverviewRange
  onRangeChange: (r: OverviewRange) => void
}) {
  const t = useTranslations('Dashboard.overview.volume')
  const format = useFormatter()
  const inbound = t('incoming')
  const outbound = t('outgoing')
  const series = data?.volume.series ?? []
  const empty = series.every((p) => p.incoming + p.outgoing === 0)

  const rows = series.map((p) => {
    const d = bucketDate(p.t)
    return {
      label:
        data?.unit === 'hour'
          ? format.dateTime(d, { hour: 'numeric' })
          : format.dateTime(d, { day: 'numeric', month: 'short' }),
      [inbound]: p.incoming,
      [outbound]: p.outgoing,
    }
  })

  return (
    <Card className="h-full">
      <CardHeader className="items-center">
        <CardTitle className="text-h3">{t('title')}</CardTitle>
        <CardAction>
          <RangeMenu range={range} onRangeChange={onRangeChange} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        {!data ? (
          <Skeleton className="min-h-60 w-full flex-1" />
        ) : empty ? (
          <EmptyState compact icon={MessageSquare} title={t('empty')} description={t('emptyHint')} className="flex-1" />
        ) : (
          <LineChart
            className="min-h-60 flex-1"
            data={rows}
            index="label"
            categories={[inbound, outbound]}
            colors={['series1', 'series2']}
            valueFormatter={(v) => format.number(v)}
          />
        )}
      </CardContent>
    </Card>
  )
}
