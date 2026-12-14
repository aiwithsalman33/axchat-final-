'use client'

import { useTranslations } from 'next-intl'
import { Badge } from '@/components/ui/badge'
import type { FormStatus } from '@/lib/forms/forms-api'
import { REJECTION_REASONS, type RejectionReason } from '@/lib/forms/rejection-reasons'
import { websiteFormState } from '@/lib/forms/website-embed'
import type { EmbedConnection } from '@/lib/forms/schema'

const VARIANT = { draft: 'secondary', published: 'success', closed: 'warning' } as const

export function FormStatusBadge({ status }: { status: FormStatus }) {
  const t = useTranslations('Forms.status')
  return <Badge variant={VARIANT[status]}>{t(status)}</Badge>
}

/** A refusal reason in a few words ("Website not allowed"), for the chip and the blocked list. */
export function useRejectionLabel(): (reason: string | null | undefined) => string {
  const t = useTranslations('Forms.embed.blocked')
  return (reason) => {
    const known = (REJECTION_REASONS as readonly string[]).includes(reason ?? '') ? (reason as RejectionReason) : 'invalid_body'
    return t(`reasons.${known}`)
  }
}

const STATE_VARIANT = { paused: 'warning', blocked: 'danger', receiving: 'success', not_detected: 'secondary', waiting: 'secondary' } as const

/**
 * A website form's status chip: "Receiving", "Script not detected",
 * "Waiting for the first submission", "Last attempt blocked: <reason>" or
 * "Paused".
 */
export function WebsiteFormStatusBadge({
  status,
  connection,
  lastSeenAt,
  lastResponseAt,
  lastRejectedAt,
  lastRejectedReason,
}: {
  status: FormStatus
  connection?: EmbedConnection
  lastSeenAt?: string | null
  lastResponseAt?: string | null
  lastRejectedAt?: string | null
  lastRejectedReason?: string | null
}) {
  const t = useTranslations('Forms.embedStatus')
  const label = useRejectionLabel()
  const state = status === 'draft' ? null : websiteFormState({ status, connection, lastSeenAt, lastResponseAt, lastRejectedAt })
  if (!state) return <FormStatusBadge status={status} />
  return (
    <Badge variant={STATE_VARIANT[state]}>
      {state === 'blocked' ? t('blocked', { reason: label(lastRejectedReason) }) : t(state)}
    </Badge>
  )
}

/** Copy text, falling back to a hidden textarea where the Clipboard API is missing. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const el = document.createElement('textarea')
    el.value = text
    el.setAttribute('readonly', '')
    el.style.position = 'fixed'
    el.style.opacity = '0'
    document.body.appendChild(el)
    el.select()
    const ok = document.execCommand('copy')
    el.remove()
    return ok
  }
}

/** The app origin public links are built on (this page's own origin). */
export function appOrigin(): string {
  return typeof window === 'undefined' ? '' : window.location.origin
}
