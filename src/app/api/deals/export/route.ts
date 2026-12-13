import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { getT } from '@/lib/i18n/translate'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { csvCell, csvPhoneCell } from '@/lib/export/csv'
import { toXlsx } from '@/lib/export/xlsx'
import { isExportFormat, MAX_EXPORT_ROWS } from '@/lib/meta/leads-export'
import { validTz, websiteFormTitles } from '@/lib/forms/responses-api'
import {
  applyDealFilters,
  buildDealExport,
  DEAL_EXPORT_COLUMNS,
  DEAL_PHONE_INDEX,
  dealsFileName,
  parseDealsExportQuery,
  type ExportDealRow,
} from '@/lib/pipelines/deals-export'

const BATCH = 1000

/**
 * GET /api/deals/export?format=csv|xlsx&pipeline&stage&status&source&form&assigned&from&to&q&tz
 *
 * Download the deals matching the filters (every pipeline unless one is
 * given), newest first, at most MAX_EXPORT_ROWS. Agents and up: an
 * export takes contact details out of the app. Read with the caller's
 * RLS client and always filtered by their account_id.
 */
export async function GET(request: Request) {
  try {
    const { db, accountId, userId } = await requireRole('agent')
    const limit = checkRateLimit(`deals-export:${userId}`, RATE_LIMITS.leadsExport)
    if (!limit.success) return rateLimitResponse(limit)
    const t = getT('Pipelines.export')

    const params = new URL(request.url).searchParams
    const format = params.get('format') ?? 'csv'
    let meProfileId: string | null = null
    if (params.get('assigned') === 'me') {
      const { data } = await db.from('profiles').select('id').eq('user_id', userId).maybeSingle<{ id: string }>()
      meProfileId = data?.id ?? null
    }
    const query = parseDealsExportQuery(params, { meProfileId })
    if (!isExportFormat(format) || !query) return NextResponse.json({ error: t('invalidQuery') }, { status: 400 })
    const tz = validTz(params.get('tz'))

    const rows: ExportDealRow[] = []
    let truncated = false
    for (let offset = 0; ; offset += BATCH) {
      const size = Math.min(BATCH, MAX_EXPORT_ROWS + 1 - rows.length)
      const { data, error } = await applyDealFilters(db.from('deals').select(DEAL_EXPORT_COLUMNS), accountId, query, tz).range(
        offset,
        offset + size - 1,
      )
      if (error) throw new Error(error.message)
      const batch = (data ?? []) as unknown as ExportDealRow[]
      rows.push(...batch)
      if (rows.length > MAX_EXPORT_ROWS) {
        rows.length = MAX_EXPORT_ROWS
        truncated = true
        break
      }
      if (batch.length < size) break
    }

    const [pipelinesRes, membersRes, formName] = await Promise.all([
      db.from('pipelines').select('id, name').eq('account_id', accountId),
      db.from('profiles').select('id, full_name').eq('account_id', accountId),
      websiteFormTitles(db, accountId, rows.map((r) => r.form_id)),
    ])
    const pipelines = (pipelinesRes.data ?? []) as { id: string; name: string }[]
    const { data: stageData } = pipelines.length
      ? await db.from('pipeline_stages').select('id, name').in('pipeline_id', pipelines.map((p) => p.id))
      : { data: [] }
    const table = buildDealExport(
      rows,
      {
        pipelineName: new Map(pipelines.map((p) => [p.id, p.name])),
        stageName: new Map(((stageData ?? []) as { id: string; name: string }[]).map((s) => [s.id, s.name])),
        memberName: new Map(((membersRes.data ?? []) as { id: string; full_name: string | null }[]).map((m) => [m.id, m.full_name])),
        formName,
      },
      (key) => t(key),
      tz,
    )

    const headers: Record<string, string> = {
      'Cache-Control': 'private, no-store',
      'Content-Disposition': `attachment; filename="${dealsFileName(format, new Date(), tz)}"`,
      'X-Export-Rows': String(rows.length),
      'X-Content-Type-Options': 'nosniff',
    }
    if (truncated) headers['X-Export-Truncated'] = '1'

    if (format === 'xlsx') {
      const bytes = toXlsx(t('sheetName'), table.headers, table.rows)
      return new NextResponse(bytes as unknown as BodyInit, {
        headers: { ...headers, 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      })
    }
    const lines = [table.headers.map(csvCell).join(',')]
    for (const r of table.rows) {
      lines.push(r.map((v, i) => (i === DEAL_PHONE_INDEX && typeof v === 'string' ? csvPhoneCell(v) : csvCell(v))).join(','))
    }
    return new NextResponse('﻿' + lines.join('\r\n') + '\r\n', {
      headers: { ...headers, 'Content-Type': 'text/csv; charset=utf-8' },
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}
