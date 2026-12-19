'use client'

import { useSyncExternalStore, type ComponentType, type ReactNode } from 'react'
import Link from 'next/link'
import { ArrowRight, Users } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'

import { ICONS } from '@/components/layout/nav-config'
import { buttonVariants } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/hooks/use-auth'
import { useFeatures } from '@/hooks/use-features'
import { formatCurrencyTotals } from '@/lib/currency'
import { metaShare, sumByCurrency, type HomeCounts } from '@/lib/dashboard/home'
import type { DashboardOverview } from '@/lib/dashboard/overview'
import { cn } from '@/lib/utils'
import { useFormatDuration } from './use-format-duration'

const CARD = 'rounded-xl border border-border bg-card shadow-card'

/** The tinted circle that holds a card's icon. */
export function IconCircle({
  icon: Icon,
  tone = 'purple',
  className,
}: {
  icon: ComponentType<{ className?: string }>
  tone?: 'purple' | 'amber'
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex size-13 shrink-0 items-center justify-center rounded-full [&_svg]:size-6 [&_svg]:stroke-[1.75]',
        tone === 'amber' ? 'bg-status-warning-bg text-status-warning' : 'bg-primary-soft text-primary-soft-foreground',
        className,
      )}
    >
      <Icon />
    </span>
  )
}

function PromoCard({
  title,
  body,
  icon,
  tone,
  children,
}: {
  title: string
  body: ReactNode
  icon: ComponentType<{ className?: string }>
  tone?: 'purple' | 'amber'
  children: ReactNode
}) {
  return (
    <section className={cn(CARD, 'flex flex-1 items-center gap-4 p-6')}>
      <div className="min-w-0 flex-1">
        <h2 className="text-h3 text-foreground">{title}</h2>
        <p className="mt-1.5 text-sm text-muted-foreground">{body}</p>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">{children}</div>
      </div>
      <IconCircle icon={icon} tone={tone} className="self-start" />
    </section>
  )
}

/** "AI Agent & Knowledge": how much it knows, and the way to its studio. */
export function AiAgentCard({ counts }: { counts: HomeCounts | null }) {
  const t = useTranslations('Dashboard.overview.home')
  return (
    <PromoCard
      title={t('aiTitle')}
      body={counts ? t('aiDocs', { count: counts.knowledgeDocs }) : <Skeleton className="h-4 w-48" />}
      icon={ICONS.aiAgent}
    >
      <Link href="/agents" className={buttonVariants()}>
        {t('aiAction')}
        <ArrowRight aria-hidden />
      </Link>
    </PromoCard>
  )
}

const DISMISS_KEY = 'wacrm:home-team-dismissed'
const DISMISS_EVENT = 'wacrm:home-team-dismissed'
const subscribeDismissed = (cb: () => void) => {
  window.addEventListener(DISMISS_EVENT, cb)
  window.addEventListener('storage', cb)
  return () => {
    window.removeEventListener(DISMISS_EVENT, cb)
    window.removeEventListener('storage', cb)
  }
}
const readDismissed = () => {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

/** Whether this browser has hidden the "Setup Team" card, and how to hide it. */
export function useTeamCardDismissed() {
  const dismissed = useSyncExternalStore(subscribeDismissed, readDismissed, () => false)
  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, '1')
    } catch {
      // Private mode: the card comes back on the next visit.
    }
    window.dispatchEvent(new Event(DISMISS_EVENT))
  }
  return [dismissed, dismiss] as const
}

/** "Setup Team": invite people. Stays hidden in this browser once dismissed. */
export function SetupTeamCard({ memberCount, onDismiss }: { memberCount: number | null; onDismiss: () => void }) {
  const t = useTranslations('Dashboard.overview.home')
  return (
    <PromoCard
      title={t('teamTitle')}
      body={memberCount != null && memberCount > 1 ? t('teamMembers', { count: memberCount }) : t('teamBody')}
      icon={Users}
      tone="amber"
    >
      <Link
        href="/settings?tab=members"
        className={cn(
          buttonVariants({ variant: 'outline' }),
          'border-status-warning/30 bg-status-warning-bg text-status-warning hover:bg-status-warning/20 hover:text-status-warning',
        )}
      >
        {t('teamAction')}
        <ArrowRight aria-hidden />
      </Link>
      <button
        type="button"
        onClick={onDismiss}
        className="min-h-8 text-sm font-medium text-foreground/80 underline underline-offset-4 hover:text-foreground"
      >
        {t('dismiss')}
      </button>
    </PromoCard>
  )
}

function Tile({ href, label, value, note }: { href: string; label: string; value: ReactNode; note: ReactNode }) {
  return (
    <Link href={href} className={cn(CARD, 'block min-w-0 p-5 transition-colors hover:border-primary-soft-2')}>
      <p className="truncate text-sm font-medium text-foreground">{label}</p>
      <p className="mt-3 truncate text-[1.625rem] leading-8 font-bold tracking-tight text-foreground tabular-nums">{value}</p>
      <p className="mt-2 truncate text-2sm text-muted-foreground">{note}</p>
    </Link>
  )
}

/**
 * The four headline tiles: open chats, new leads in a week, what the open
 * pipeline is worth and the median first reply against the target. Staff
 * only see the ones for features they have.
 */
export function HomeTiles({
  data,
  counts,
  currency,
}: {
  data: DashboardOverview | null
  counts: HomeCounts | null
  currency: string
}) {
  const t = useTranslations('Dashboard.overview.home')
  const format = useFormatter()
  const formatDuration = useFormatDuration()
  const { canSee } = useFeatures()
  const { canEditSettings } = useAuth()

  const show = {
    inbox: canSee('inbox'),
    leads: canSee('leads') || canSee('forms'),
    deals: canSee('deals'),
  }
  const tiles = (show.inbox ? 2 : 0) + (show.leads ? 1 : 0) + (show.deals ? 1 : 0)
  if (tiles === 0) return null
  const grid = cn('grid grid-cols-2 gap-4', tiles === 4 ? 'lg:grid-cols-4' : tiles === 3 && 'lg:grid-cols-3')

  if (!data) {
    return (
      <div aria-busy="true" className={grid}>
        {Array.from({ length: tiles }, (_, i) => (
          <div key={i} className={cn(CARD, 'space-y-4 p-5')}>
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-7 w-16" />
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </div>
    )
  }

  const median = data.replies.medianHuman
  const share = counts ? metaShare(counts) : null
  const value = formatCurrencyTotals(sumByCurrency(data.pipeline.stages), currency)
  // Seconds matter while replies take a few minutes.
  const reply =
    median == null
      ? t('none')
      : median >= 1 && median < 10
        ? t('minutesSeconds', { minutes: Math.floor(median), seconds: Math.floor((median % 1) * 60) })
        : formatDuration(median)

  return (
    <section aria-label={t('tilesLabel')} className={grid}>
      {show.inbox ? (
        <Tile
          href="/inbox"
          label={t('openChats')}
          value={counts ? format.number(counts.openChats) : t('none')}
          note={
            data.attention.unassigned > 0
              ? t('unassigned', { count: data.attention.unassigned })
              : t('allAssigned')
          }
        />
      ) : null}
      {show.leads ? (
        <Tile
          href={canSee('leads') ? '/leads' : '/forms'}
          label={t('newLeads')}
          value={counts ? format.number(counts.metaLeads + counts.formLeads) : t('none')}
          note={share == null ? t('noLeads') : t('metaShare', { percent: share })}
        />
      ) : null}
      {show.deals ? (
        <Tile href="/pipelines" label={t('pipelineValue')} value={value} note={t('won', { count: data.kpis.dealsWon })} />
      ) : null}
      {show.inbox ? (
        <Tile
          href={canEditSettings ? '/settings?tab=inbox' : '/inbox'}
          label={t('medianReply')}
          value={reply}
          note={
            median == null
              ? t('noReplies')
              : median <= data.replyTargetMinutes
                ? t('withinSla')
                : t('overSla', { minutes: data.replyTargetMinutes })
          }
        />
      ) : null}
    </section>
  )
}
