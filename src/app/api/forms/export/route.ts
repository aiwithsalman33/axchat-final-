import { NextResponse } from 'next/server'
import { requireRole } from '@/lib/auth/account'
import { getT } from '@/lib/i18n/translate'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { csvCell, csvPhoneCell } from '@/lib/export/csv'
import { toXlsx } from '@/lib/export/xlsx'
import { formatExportTime, isExportFormat, MAX_EXPORT_ROWS } from '@/lib/meta/leads-export'
import { dayStartIso } from '@/lib/meta/leads-query'
import { attachmentHeader } from '@/lib/forms/files'
import { formsError, formsErrorResponse, UUID } from '@/lib/forms/route-helpers'
import { leadsFor, memberNames, validTz, type ResponseLead } from '@/lib/forms/responses-api'
import { parseResponsesQuery, RESPONSE_COLUMNS, responseSearchFilter, type ResponseRow } from '@/lib/forms/responses-query'
import { ALL_RESPONSES_PHONE_INDEX, buildAllResponsesExport } from '@/lib/forms/all-responses-export'

const BATCH = 1000

/**
 * GET /api/forms/export?format=csv|xlsx&form=<id>&status=new|spam|all&from&to&q&tz
 *
 * Responses of every form of the workspace (or only `form`) in one
 * file, newest first, at most MAX_EXPORT_ROWS: a Form column, the usual
 * fixed columns, then the questions (see all-responses-export.ts).
 * Deleted forms are left out. Agents and up, like one form's export.
 * Read with the caller's RLS client and filtered by account_id.
 */
export async function GET(request: Request) {
  try {
    const { db, accountId, userId } = await requireRole('agent')
    const limit = checkRateLimit(`forms-export:${userId}`, RATE_LIMITS.leadsExport)
    if (!limit.success) return rateLimitResponse(limit)

    const sp = new URL(request.url).searchParams
    const format = sp.get('format') ?? 'csv'
    const formId = sp.get('form') || null
    sp.delete('cursor')
    sp.delete('limit')
    sp.delete('ids')
    const query = parseResponsesQuery(sp)
    if (!isExportFormat(format) || !query || (formId && !UUID.test(formId))) return formsError('invalidQuery', 400)
    const tz = validTz(sp.get('tz'))

    let formsQ = db.from('forms').select('id, title').eq('account_id', accountId).is('deleted_at', null)
    if (formId) formsQ = formsQ.eq('id', formId)
    const { data: formRows, error: formsErr } = await formsQ
    if (formsErr) throw new Error(formsErr.message)
    const forms = (formRows ?? []) as { id: string; title: string }[]
    if (formId && !forms.length) return formsError('notFound', 404)

    const rows: ResponseRow[] = []
    let truncated = false
    if (forms.length) {
      for (let offset = 0; ; offset += BATCH) {
        const size = Math.min(BATCH, MAX_EXPORT_ROWS + 1 - rows.length)
        let q = db
          .from('form_responses')
          .select(RESPONSE_COLUMNS)
          .eq('account_id', accountId)
          .in('form_id', forms.map((f) => f.id))
        q = query.status === 'all' ? q.in('status', ['new', 'spam']) : q.eq('status', query.status)
        if (query.from) q = q.gte('submitted_at', dayStartIso(query.from, tz))
        if (query.to) {
          const next = new Date(Date.parse(`${query.to}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
          q = q.lt('submitted_at', dayStartIso(next, tz))
        }
        if (query.q) {
          const search = responseSearchFilter(query.q)
          if (search) q = q.or(search)
        }
        const { data, error } = await q
          .order('submitted_at', { ascending: false })
          .order('id', { ascending: false })
          .range(offset, offset + size - 1)
        if (error) throw new Error(error.message)
        const batch = (data ?? []) as unknown as ResponseRow[]
        rows.push(...batch)
        if (rows.length > MAX_EXPORT_ROWS) {
          rows.length = MAX_EXPORT_ROWS
          truncated = true
          break
        }
        if (batch.length < size) break
      }
    }

    const leadIds = rows.map((r) => r.lead_id).filter((x): x is string => Boolean(x))
    const leads = new Map<string, ResponseLead>()
    for (let i = 0; i < leadIds.length; i += 500) {
      for (const [k, v] of await leadsFor(db, accountId, leadIds.slice(i, i + 500))) leads.set(k, v)
    }
    const table = buildAllResponsesExport(rows, {
      formTitle: new Map(forms.map((f) => [f.id, f.title])),
      leads,
      memberName: await memberNames(db, accountId),
      t: getT('Forms.export'),
      tLeads: getT('Leads.export'),
      tz,
    })

    const day = formatExportTime(new Date().toISOString(), tz).slice(0, 10) || new Date().toISOString().slice(0, 10)
    const filename = `${formId && forms[0] ? 'form' : 'forms'}-responses-${day}.${format}`
    const headers: Record<string, string> = {
      'Cache-Control': 'private, no-store',
      'Content-Disposition': attachmentHeader(filename),
      'X-Export-Rows': String(rows.length),
      'X-Content-Type-Options': 'nosniff',
    }
    if (truncated) headers['X-Export-Truncated'] = '1'

    if (format === 'xlsx') {
      const bytes = toXlsx(getT('Forms.export')('sheetName'), table.headers, table.rows)
      return new NextResponse(bytes as unknown as BodyInit, {
        headers: { ...headers, 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      })
    }
    const lines = [table.headers.map(csvCell).join(',')]
    for (const r of table.rows) {
      lines.push(r.map((v, i) => (i === ALL_RESPONSES_PHONE_INDEX && typeof v === 'string' ? csvPhoneCell(v) : csvCell(v))).join(','))
    }
    return new NextResponse('﻿' + lines.join('\r\n') + '\r\n', {
      headers: { ...headers, 'Content-Type': 'text/csv; charset=utf-8' },
    })
  } catch (err) {
    return formsErrorResponse(err, 'all responses export')
  }
}
