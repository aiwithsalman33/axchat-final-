/**
 * The forms audit log (form_audit_events, migration 0031): who created,
 * edited, published, paused, resumed, rotated, deleted or retried a
 * form. Written with the service role (members can only read, admins
 * only), always with the form's own account_id. Details carry ids and
 * setting names, never answers.
 *
 * The editor autosaves about once a second, so "edit" events from the
 * same person on the same form within EDIT_COALESCE_MS fold into one,
 * listing every setting they touched.
 */

import type { DbClient } from '@/lib/db/types'
import { logText } from './log'

export const FORM_AUDIT_ACTIONS = ['create', 'edit', 'publish', 'pause', 'resume', 'rotate', 'delete', 'retry'] as const
export type FormAuditAction = (typeof FORM_AUDIT_ACTIONS)[number]

export const EDIT_COALESCE_MS = 10 * 60_000
const MAX_CHANGED = 40

export interface FormAuditDetails {
  /** Top-level keys an edit changed (title, schema, settings.<key>, theme). */
  changed?: string[]
  kind?: string
  count?: number
  /** rotate: what was replaced (the public id, or the webhook secret). */
  target?: 'public_id' | 'secret'
}

/** What an edit body touched, as names only: title, schema, settings.allowed_origins, … */
export function changedKeys(patch: object): string[] {
  const out: string[] = []
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'settings' && v && typeof v === 'object' && !Array.isArray(v)) {
      for (const s of Object.keys(v as Record<string, unknown>)) out.push(`settings.${s}`)
    } else out.push(k)
  }
  return out.slice(0, MAX_CHANGED)
}

/**
 * Record one event. Best effort: a failure is logged (ids only) and
 * never fails the action it describes.
 */
export async function recordFormEvent(
  db: DbClient,
  e: { accountId: string; formId: string; actorId: string | null; action: FormAuditAction; details?: FormAuditDetails; now?: Date },
): Promise<void> {
  const now = e.now ?? new Date()
  try {
    if (e.action === 'edit' && e.actorId) {
      const { data } = await db
        .from('form_audit_events')
        .select('id, details, created_at')
        .eq('account_id', e.accountId)
        .eq('form_id', e.formId)
        .eq('actor_id', e.actorId)
        .eq('action', 'edit')
        .gte('created_at', new Date(now.getTime() - EDIT_COALESCE_MS).toISOString())
        .order('created_at', { ascending: false })
        .limit(1)
      const last = ((data ?? []) as { id: string; details: FormAuditDetails | null }[])[0]
      if (last) {
        const changed = [...new Set([...(last.details?.changed ?? []), ...(e.details?.changed ?? [])])].slice(0, MAX_CHANGED)
        await db
          .from('form_audit_events')
          .update({ details: { ...last.details, changed } })
          .eq('account_id', e.accountId)
          .eq('id', last.id)
        return
      }
    }
    const { error } = await db.from('form_audit_events').insert({
      account_id: e.accountId,
      form_id: e.formId,
      actor_id: e.actorId,
      action: e.action,
      details: e.details ?? {},
      created_at: now.toISOString(),
    })
    if (error) throw new Error(error.message)
  } catch (err) {
    console.warn(`[forms] audit ${e.action} for form ${e.formId} not recorded:`, logText(err))
  }
}

/** recordFormEvent with the service client; never throws (routes await it after their own work). */
export async function auditFormEvent(e: Parameters<typeof recordFormEvent>[1]): Promise<void> {
  try {
    const { serviceDb } = await import('@/lib/db/server')
    await recordFormEvent(serviceDb(), e)
  } catch (err) {
    console.warn(`[forms] audit ${e.action} for form ${e.formId} not recorded:`, logText(err))
  }
}
