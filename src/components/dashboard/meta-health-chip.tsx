'use client'

import { useTranslations } from 'next-intl'

import { ICONS } from '@/components/layout/nav-config'
import { ConnectionCard, type ConnectionTone } from './connection-card'
import { useMetaHealth } from './use-meta-health'

const TONE = {
  healthy: 'good',
  needs_attention: 'warning',
  broken: 'critical',
  unavailable: 'neutral',
  not_connected: 'neutral',
} as const satisfies Record<string, ConnectionTone>

/** The Meta Ads & Leads connection beside the WhatsApp one. Optional, so "Set up" stays a quiet button. */
export function MetaHealthChip() {
  const t = useTranslations('Dashboard.overview.metaHealth')
  const tc = useTranslations('Dashboard.overview.connection')
  const health = useMetaHealth()
  if (!health) return null

  return (
    <ConnectionCard
      href="/settings?tab=meta"
      icon={ICONS.ads}
      title={t('title')}
      tone={TONE[health.state]}
      status={t(`state.${health.state}`)}
      action={health.state === 'not_connected' ? tc('setUp') : tc('manage')}
    />
  )
}
