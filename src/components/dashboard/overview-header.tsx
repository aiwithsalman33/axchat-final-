'use client'

import { useTranslations } from 'next-intl'

import { SegmentedControl } from '@/components/ui/segmented-control'
import { Skeleton } from '@/components/ui/skeleton'
import {
  OVERVIEW_RANGES,
  minutesBetween,
  needsSetup,
  type DashboardOverview,
  type OverviewRange,
} from '@/lib/dashboard/overview'
import { useFormatDuration } from './use-format-duration'

/**
 * A greeting, what needs attention in one line, and the date range that
 * every figure and chart on the page follows. The page title and "+ New"
 * are in the top bar.
 */
export function OverviewHeader({
  data,
  now,
  range,
  onRangeChange,
  name,
}: {
  data: DashboardOverview | null
  now: number
  range: OverviewRange
  onRangeChange: (range: OverviewRange) => void
  /** The signed-in person, for the greeting. */
  name?: string | null
}) {
  const t = useTranslations('Dashboard.overview.header')
  const formatDuration = useFormatDuration()

  let context: string | null = null
  if (data) {
    const a = data.attention
    if (needsSetup(data.setup)) context = t('contextSetup')
    else if (a.waiting > 0 && a.oldestWaitingSince)
      context = t('contextWaiting', {
        count: a.waiting,
        wait: formatDuration(minutesBetween(a.oldestWaitingSince, now)),
      })
    else context = t('contextClear')
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 space-y-0.5">
        <h2 className="truncate text-h2 text-foreground">{name ? t('welcome', { name }) : t('welcomeNoName')}</h2>
        {data ? (
          <p className="text-sm text-muted-foreground">{context}</p>
        ) : (
          <Skeleton className="h-4 w-72 max-w-full" aria-busy="true" />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl
          aria-label={t('rangeLabel')}
          value={String(range)}
          onValueChange={(v) => onRangeChange(Number(v) as OverviewRange)}
          options={OVERVIEW_RANGES.map((r) => ({ value: String(r), label: t(`range.${r}`) }))}
        />
      </div>
    </div>
  )
}
