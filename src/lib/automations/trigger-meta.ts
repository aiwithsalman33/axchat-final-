import type { AutomationTriggerType } from '@/types'

/** Every trigger pill wears the accent: the name tells them apart, not the colour. */
export const TRIGGER_PILL = 'border-primary-soft-2 bg-primary-soft text-primary-soft-foreground'

/**
 * The triggers this app knows. Their names live in the message catalogue
 * (`Automations.builder.triggers.<id>.label`), which keeps this module free
 * of React and of locale.
 */
const KNOWN_TRIGGERS: Record<AutomationTriggerType, true> = {
  new_message_received: true,
  first_inbound_message: true,
  keyword_match: true,
  new_contact_created: true,
  conversation_assigned: true,
  tag_added: true,
  time_based: true,
  interactive_reply: true,
  meta_lead_received: true,
  form_submitted: true,
}

export function isKnownTrigger(t: string): t is AutomationTriggerType {
  return Object.prototype.hasOwnProperty.call(KNOWN_TRIGGERS, t)
}

export type RelativeTimeKey = 'never' | 'justNow' | 'minutesAgo' | 'hoursAgo' | 'daysAgo'

/**
 * Translator for the `Automations.relative` namespace. Typed loosely so
 * next-intl's `useTranslations("Automations.relative")` result can be
 * passed straight in without this module importing React or next-intl.
 */
export type RelativeTimeTranslator = (key: RelativeTimeKey, values?: { n: number }) => string

export function formatRelative(
  iso: string | null | undefined,
  t: RelativeTimeTranslator,
): string {
  if (!iso) return t('never')
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return t('never')
  const diffSec = Math.round((Date.now() - then) / 1000)
  if (diffSec < 60) return t('justNow')
  if (diffSec < 3600) return t('minutesAgo', { n: Math.floor(diffSec / 60) })
  if (diffSec < 86400) return t('hoursAgo', { n: Math.floor(diffSec / 3600) })
  if (diffSec < 2_592_000) return t('daysAgo', { n: Math.floor(diffSec / 86400) })
  return new Date(iso).toLocaleDateString()
}
