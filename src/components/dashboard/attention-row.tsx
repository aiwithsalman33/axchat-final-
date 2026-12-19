'use client'

import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'

import type { DashboardOverview } from '@/lib/dashboard/overview'
import { minutesBetween } from '@/lib/dashboard/overview'
import { cn } from '@/lib/utils'
import { FailedMessagesDialog } from './failed-messages-dialog'
import { useFormatDuration } from './use-format-duration'

type Tone = 'critical' | 'serious' | 'calm'

const DOT: Record<Tone, string> = {
  critical: 'bg-status-critical',
  serious: 'bg-status-serious',
  calm: 'bg-muted-foreground/50',
}

const ITEM_CLASS =
  'inline-flex min-h-8 items-center gap-2 rounded-lg border border-border bg-card px-3 py-1 text-left text-2sm font-medium text-foreground transition-colors hover:bg-secondary'

function Item({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <>
      <span className={cn('size-2 shrink-0 rounded-full', DOT[tone])} aria-hidden />
      <span className="tabular-nums">{children}</span>
    </>
  )
}

/**
 * "Needs attention" strip: chats waiting for a reply, unassigned chats,
 * reply windows closing and failed messages. Only the non-zero ones are
 * listed, and the strip is hidden when there is nothing to act on (the
 * header line already says nobody is waiting). Each item opens the
 * matching inbox view; failed messages open the error-code dialog.
 */
export function AttentionRow({ data, now }: { data: DashboardOverview | null; now: number }) {
  const t = useTranslations('Dashboard.overview.attention')
  const formatDuration = useFormatDuration()
  const [failedOpen, setFailedOpen] = useState(false)

  if (!data) return null
  const a = data.attention
  if (a.waiting + a.unassigned + a.windowsClosing + a.failed === 0) return null

  const oldest = a.oldestWaitingSince ? formatDuration(minutesBetween(a.oldestWaitingSince, now)) : null

  return (
    <section
      aria-label={t('title')}
      className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-5 py-3"
    >
      <h2 className="mr-2 text-sm font-semibold text-foreground">{t('title')}</h2>
      {a.waiting > 0 ? (
        <Link href="/inbox?filter=waiting" className={ITEM_CLASS}>
          <Item tone={a.waitingOverTarget > 0 ? 'critical' : 'serious'}>
            {t('waitingCount', { count: a.waiting })}
            {oldest ? <span className="text-muted-foreground"> · {t('oldest', { wait: oldest })}</span> : null}
          </Item>
        </Link>
      ) : null}
      {a.unassigned > 0 ? (
        <Link href="/inbox?filter=unassigned" className={ITEM_CLASS}>
          <Item tone="calm">{t('unassignedCount', { count: a.unassigned })}</Item>
        </Link>
      ) : null}
      {a.windowsClosing > 0 ? (
        <Link href="/inbox?filter=expiring" className={ITEM_CLASS}>
          <Item tone="serious">{t('closingCount', { count: a.windowsClosing })}</Item>
        </Link>
      ) : null}
      {a.failed > 0 ? (
        <>
          <button type="button" className={ITEM_CLASS} onClick={() => setFailedOpen(true)} aria-haspopup="dialog">
            <Item tone="critical">{t('failedCount', { count: a.failed })}</Item>
          </button>
          <FailedMessagesDialog
            open={failedOpen}
            onOpenChange={setFailedOpen}
            messages={a.failedMessages}
            total={a.failed}
          />
        </>
      ) : null}
    </section>
  )
}
