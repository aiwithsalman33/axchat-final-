'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'

import { WhatsAppGlyph } from '@/components/icons/whatsapp-glyph'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import type { PhoneHealth } from '@/lib/whatsapp/phone-health'
import { IconCircle } from './home-cards'

const QUALITY_BADGE = {
  GREEN: 'success',
  YELLOW: 'warning',
  RED: 'danger',
  UNKNOWN: 'secondary',
} as const

const BANNER =
  'flex flex-col gap-4 rounded-xl border border-border bg-card p-6 shadow-card sm:flex-row sm:items-center sm:gap-5'

/**
 * The full-width WhatsApp banner at the top of Home: "Setup WhatsApp"
 * until a number is connected, then that number with its quality rating
 * and daily limit.
 */
export function WhatsAppBanner() {
  const t = useTranslations('Dashboard.overview.health')
  const format = useFormatter()
  const [health, setHealth] = useState<PhoneHealth | null>(null)
  const [settled, setSettled] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch('/api/whatsapp/health')
      .then((res) => (res.ok ? (res.json() as Promise<PhoneHealth>) : null))
      .then((body) => {
        if (!cancelled && body) setHealth(body)
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setSettled(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (!health) return settled ? null : (
    <div aria-hidden className={BANNER}>
      <Skeleton className="size-13 rounded-full" />
      <div className="flex-1 space-y-2">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
    </div>
  )

  const limit =
    health.limit?.kind === 'unlimited'
      ? t('unlimited')
      : health.limit
        ? t('perDay', { count: format.number(health.limit.perDay, { notation: 'compact' }) })
        : null

  const connected = health.state === 'connected'
  const disconnected = health.state === 'disconnected'
  return (
    <section className={BANNER}>
      <IconCircle icon={WhatsAppGlyph} />
      <div className="min-w-0 flex-1">
        <h2 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-h3 text-foreground">
          {disconnected ? t('setupTitle') : t('title')}
          {connected ? <Badge variant={QUALITY_BADGE[health.quality]}>{t(`quality.${health.quality}`)}</Badge> : null}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground tabular-nums">
          {disconnected
            ? t('setupBody')
            : connected
              ? [health.displayPhoneNumber, limit].filter(Boolean).join(' · ')
              : t('unavailable')}
        </p>
      </div>
      <Link
        href="/settings?tab=whatsapp"
        className={buttonVariants({ variant: disconnected ? 'default' : 'outline', className: 'self-start sm:self-auto' })}
      >
        {disconnected ? t('setupAction') : t('manage')}
        <ArrowRight aria-hidden />
      </Link>
    </section>
  )
}
