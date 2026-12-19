'use client'

import { useEffect, useState } from 'react'
import { useFormatter, useTranslations } from 'next-intl'

import { ICONS } from '@/components/layout/nav-config'
import type { PhoneHealth } from '@/lib/whatsapp/phone-health'
import { ConnectionCard, ConnectionCardSkeleton, type ConnectionTone } from './connection-card'

const QUALITY_TONE = {
  GREEN: 'good',
  YELLOW: 'warning',
  RED: 'critical',
  UNKNOWN: 'neutral',
} as const satisfies Record<string, ConnectionTone>

/** The connected WhatsApp number: quality rating and daily limit, or "Set up". */
export function WhatsAppHealthChip() {
  const t = useTranslations('Dashboard.overview.health')
  const tc = useTranslations('Dashboard.overview.connection')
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

  if (!health) return settled ? null : <ConnectionCardSkeleton />

  const limit =
    health.limit?.kind === 'unlimited'
      ? t('unlimited')
      : health.limit
        ? t('perDay', { count: format.number(health.limit.perDay, { notation: 'compact' }) })
        : null

  const connected = health.state === 'connected'
  return (
    <ConnectionCard
      href="/settings?tab=whatsapp"
      icon={ICONS.phoneNumber}
      title={t('title')}
      tone={connected ? QUALITY_TONE[health.quality] : health.state === 'disconnected' ? 'critical' : 'neutral'}
      status={
        connected
          ? t(`quality.${health.quality}`)
          : health.state === 'disconnected'
            ? t('disconnected')
            : t('unavailable')
      }
      detail={connected ? [health.displayPhoneNumber, limit].filter(Boolean).join(' · ') : null}
      action={health.state === 'disconnected' ? tc('setUp') : tc('manage')}
      primary={health.state === 'disconnected'}
    />
  )
}
