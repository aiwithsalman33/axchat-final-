import type { BroadcastRecipient } from '@/types'

/** The part of a saved audience the wizard can start from again. */
export interface RepeatAudience {
  type: 'all' | 'tags' | 'custom_field' | 'csv'
  tagIds?: string[]
  customField?: { fieldId: string; operator: 'is' | 'is_not' | 'contains'; value: string }
  excludeTagIds?: string[]
}

const strings = (v: unknown): string[] | undefined =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined

/** Reads `broadcasts.audience_filter`; null when there is nothing usable. */
export function parseRepeatAudience(filter: unknown): RepeatAudience | null {
  if (!filter || typeof filter !== 'object') return null
  const f = filter as Record<string, unknown>
  const excludeTagIds = strings(f.excludeTagIds)
  if (f.type === 'all' || f.type === 'csv') return { type: f.type, excludeTagIds }
  if (f.type === 'tags') {
    const tagIds = strings(f.tagIds)
    return tagIds?.length ? { type: 'tags', tagIds, excludeTagIds } : null
  }
  if (f.type === 'custom_field') {
    const c = f.customField as Record<string, unknown> | undefined
    if (typeof c?.fieldId !== 'string' || typeof c.value !== 'string') return null
    const operator = c.operator === 'is_not' || c.operator === 'contains' ? c.operator : 'is'
    return { type: 'custom_field', customField: { fieldId: c.fieldId, operator, value: c.value }, excludeTagIds }
  }
  return null
}

type Times = Pick<BroadcastRecipient, 'status' | 'sent_at'>

/**
 * When sending began and ended, from the recipients' own timestamps.
 * `completedAt` stays null while anyone is still waiting.
 */
export function campaignTimes(recipients: Times[]): { startedAt: string | null; completedAt: string | null; left: number } {
  const sent = recipients.flatMap((r) => (r.sent_at ? [r.sent_at] : [])).sort((a, b) => Date.parse(a) - Date.parse(b))
  const left = recipients.filter((r) => r.status === 'pending').length
  return { startedAt: sent[0] ?? null, completedAt: left === 0 ? (sent.at(-1) ?? null) : null, left }
}
