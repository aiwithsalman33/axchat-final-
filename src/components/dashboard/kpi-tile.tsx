'use client'

import type { ComponentType, ReactNode } from 'react'
import { Info } from 'lucide-react'
import { useTranslations } from 'next-intl'

import type { IconTileTone } from '@/components/ui/icon-tile'
import { Skeleton } from '@/components/ui/skeleton'
import { DeltaPill, type StatDelta } from '@/components/ui/stat-tile'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { Change } from '@/lib/dashboard/overview'
import { cn } from '@/lib/utils'

/** The overview's Change (percent, trend, tone) as a kit StatDelta. */
function useDelta(change: Change): StatDelta {
  const t = useTranslations('Dashboard.overview.kpi')
  const label =
    change.percent == null
      ? change.trend === 'flat'
        ? t('noComparison')
        : t('new')
      : `${Math.abs(change.percent)}%`
  return {
    label,
    direction: change.trend,
    tone: change.tone,
    srLabel: change.tone === 'good' ? t('better') : change.tone === 'bad' ? t('worse') : t('unchanged'),
  }
}

/**
 * One headline figure in its own card: label with an info tooltip, the
 * value, the change vs the previous period, and a footer (sparkline,
 * target bar or a note). `tone` is accepted for existing callers; the
 * icon is always neutral.
 */
export function KpiTile({
  title,
  info,
  icon: Icon,
  value,
  unit,
  change,
  comparisonLabel,
  footer,
}: {
  title: string
  info: string
  icon: ComponentType<{ className?: string }>
  tone: IconTileTone
  value: ReactNode
  unit?: ReactNode
  change: Change
  comparisonLabel: string
  footer: ReactNode
}) {
  const delta = useDelta(change)
  return (
    <div className="flex min-w-0 flex-col gap-2.5 rounded-2xl border border-border bg-card p-5 shadow-card transition-[border-color,box-shadow] duration-150 hover:border-primary-soft-2 hover:shadow-[0_8px_24px_-10px_rgb(99_85_235/0.18)]">
      <div className="flex min-w-0 items-center gap-2 text-muted-foreground">
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-primary-soft-2/70 bg-primary-soft text-primary-soft-foreground">
          <Icon className="size-4" />
        </span>
        <span className="truncate text-2sm font-medium">{title}</span>
        <Tooltip>
          <TooltipTrigger
            className="inline-flex size-6 shrink-0 items-center justify-center rounded-md hover:text-foreground"
            aria-label={info}
          >
            <Info className="size-4" />
          </TooltipTrigger>
          <TooltipContent>{info}</TooltipContent>
        </Tooltip>
      </div>
      <p className="flex items-baseline gap-1.5">
        <span className="text-2xl font-semibold text-foreground tabular-nums">{value}</span>
        {unit ? <span className="text-sm text-muted-foreground tabular-nums">{unit}</span> : null}
      </p>
      <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
        <DeltaPill delta={delta} />
        <span className="truncate">{comparisonLabel}</span>
      </div>
      <div className="mt-auto">{footer}</div>
    </div>
  )
}

export function KpiTileSkeleton() {
  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-5">
      <Skeleton className="h-7 w-32" />
      <Skeleton className="h-8 w-20" />
      <Skeleton className="h-4 w-36" />
      <Skeleton className="h-8 w-full" />
    </div>
  )
}

/** The grid the KPI cards sit in. `columns` sets the breakpoints. */
export function KpiPanel({
  children,
  busy,
  columns = 'sm:grid-cols-2 xl:grid-cols-4',
}: {
  children: ReactNode
  busy?: boolean
  columns?: string
}) {
  return (
    <div
      aria-busy={busy || undefined}
      className={cn(
        'grid grid-cols-1 gap-4',
        columns
      )}
    >
      {children}
    </div>
  )
}

/** Median first reply against the account's target (left half = on target). */
export function TargetBar({ value, target }: { value: number | null; target: number }) {
  const t = useTranslations('Dashboard.overview.kpi')
  const max = target * 2
  const fill = value == null ? 0 : Math.min(100, (value / max) * 100)
  const onTarget = value != null && value <= target
  return (
    <div className="pt-1.5" role="img" aria-label={t('target', { minutes: target })}>
      <div className="relative h-1.5 rounded-full bg-secondary">
        <div
          className={cn('absolute inset-y-0 left-0 rounded-full', onTarget ? 'bg-status-good' : 'bg-status-serious')}
          style={{ width: `${fill}%` }}
        />
        <div className="absolute -inset-y-1 left-1/2 w-0.5 rounded-full bg-foreground/70" />
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-muted-foreground tabular-nums">
        <span>0</span>
        <span>{t('target', { minutes: target })}</span>
        <span>{t('targetMax', { minutes: max })}</span>
      </div>
    </div>
  )
}
