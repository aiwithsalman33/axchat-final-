/**
 * "Blocked requests": what a website form refused, and why, for the
 * dashboard. The public reply stays generic (a wrong site, a wrong secret
 * and a paused form look alike from outside); only the form's admins see
 * the reason, with a fix. Stores the reason, the path (script or
 * webhook), the request's Origin (scheme://host[:port], never a path)
 * and a keyed hash of the IP. Never field values.
 *
 * Bounded: the same form / path / reason / site is written at most once
 * per RECORD_EVERY_MS (a flood can't turn into a flood of writes), the
 * newest KEEP_PER_FORM rows per form are kept, and the forms cron drops
 * rows older than MAX_AGE_DAYS. Never throws: a failed write is logged.
 */

import type { DbClient } from '@/lib/db/types'
import { logText } from './log'
import { hashIp } from './public-secrets'

import type { RejectionMethod, RejectionReason } from './rejection-reasons'

export { REJECTION_REASONS, type RejectionMethod, type RejectionReason } from './rejection-reasons'

export const KEEP_PER_FORM = 50
export const MAX_AGE_DAYS = 30
export const RECORD_EVERY_MS = 10_000

const lastWrite = new Map<string, number>()

/** Test-only. */
export function resetRejectionThrottle() {
  lastWrite.clear()
}

function throttleKey(formRef: string, method: RejectionMethod, reason: RejectionReason, origin: string | null) {
  return `${formRef}|${method}|${reason}|${origin ?? ''}`
}

/**
 * Would a refusal for this form (by id or public id) be written now?
 * Lets a rate-limited request skip even the form lookup when it wouldn't.
 */
export function shouldRecord(formRef: string, method: RejectionMethod, reason: RejectionReason, origin: string | null, now = Date.now()): boolean {
  const at = lastWrite.get(throttleKey(formRef, method, reason, origin))
  return at === undefined || now - at >= RECORD_EVERY_MS
}

/** A request's Origin as stored: scheme://host[:port], lower case, or null. */
export function originForLog(origin: string | null): string | null {
  if (!origin || origin === 'null') return null
  try {
    const u = new URL(origin)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    return `${u.protocol}//${u.host}`.toLowerCase().slice(0, 300)
  } catch {
    return null
  }
}

export interface Rejection {
  accountId: string
  formId: string
  /** The public id too, so the throttle also covers lookups made by public id. */
  publicId?: string
  method: RejectionMethod
  reason: RejectionReason
  origin?: string | null
  ip: string
  now?: Date
}

export async function recordRejection(db: DbClient, r: Rejection): Promise<void> {
  const now = r.now ?? new Date()
  const origin = originForLog(r.origin ?? null)
  if (!shouldRecord(r.formId, r.method, r.reason, origin, now.getTime())) return
  lastWrite.set(throttleKey(r.formId, r.method, r.reason, origin), now.getTime())
  if (r.publicId) lastWrite.set(throttleKey(r.publicId, r.method, r.reason, origin), now.getTime())
  if (lastWrite.size > 10_000) lastWrite.clear()
  try {
    const at = now.toISOString()
    const { error } = await db.from('form_rejections').insert({
      account_id: r.accountId,
      form_id: r.formId,
      at,
      method: r.method,
      reason: r.reason,
      origin,
      ip_hash: r.ip && r.ip !== 'unknown' ? hashIp(r.ip) : null,
    })
    if (error) throw new Error(error.message)
    await db
      .from('forms')
      .update({ embed_last_rejected_at: at, embed_last_rejected_reason: r.reason })
      .eq('account_id', r.accountId)
      .eq('id', r.formId)
    // Keep the newest KEEP_PER_FORM.
    const { data } = await db
      .from('form_rejections')
      .select('id')
      .eq('account_id', r.accountId)
      .eq('form_id', r.formId)
      .order('at', { ascending: false })
      .limit(KEEP_PER_FORM + 50)
    const old = ((data ?? []) as { id: string }[]).slice(KEEP_PER_FORM).map((x) => x.id)
    if (old.length) await db.from('form_rejections').delete().eq('account_id', r.accountId).in('id', old)
  } catch (err) {
    console.warn(`[website-form] couldn't record a refusal for form ${r.formId}:`, logText(err))
  }
}

/** Cron: drop refusals older than MAX_AGE_DAYS. Returns how many. */
export async function pruneRejections(db: DbClient, now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - MAX_AGE_DAYS * 86_400_000).toISOString()
  const { count, error } = await db.from('form_rejections').delete({ count: 'exact' }).lt('at', cutoff)
  if (error) throw new Error(error.message)
  return count ?? 0
}
