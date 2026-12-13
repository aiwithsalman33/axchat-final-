import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole } from '@/lib/auth/account'
import { canEditSettings } from '@/lib/auth/roles'
import { isSameOrigin } from '@/lib/api/same-origin'
import { serviceDb, type DbClient } from '@/lib/db/server'
import { getT } from '@/lib/i18n/translate'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { cleanMapping, customFieldId, defaultTarget, type LeadQuestion } from '@/lib/meta/lead-fields'
import { crossOriginRefused, metaErrorResponse } from '@/lib/meta/route-helpers'

const t = getT('Api.leads')
const META_ID = /^[0-9]{1,30}$/
const COUNTRY_CODE = /^[1-9][0-9]{0,3}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface FormRow {
  form_id: string
  page_id: string
  name: string | null
  status: string | null
  questions: LeadQuestion[] | null
  field_mapping: Record<string, unknown> | null
  create_deal: boolean | null
  deal_pipeline_id: string | null
  deal_stage_id: string | null
}

interface DealSettings {
  create: boolean
  pipelineId: string | null
  stageId: string | null
}

/** The workspace's pipelines, oldest first, with their stages in order (for "Add to Deals"). */
async function pipelinesWithStages(db: DbClient, accountId: string) {
  const { data } = await db.from('pipelines').select('id, name').eq('account_id', accountId).order('created_at').limit(100)
  const pipelines = (data ?? []) as { id: string; name: string }[]
  if (!pipelines.length) return []
  const { data: stageRows } = await db
    .from('pipeline_stages')
    .select('id, name, pipeline_id, position')
    .in(
      'pipeline_id',
      pipelines.map((p) => p.id),
    )
    .order('position')
  const stages = (stageRows ?? []) as { id: string; name: string; pipeline_id: string }[]
  return pipelines.map((p) => ({
    id: p.id,
    name: p.name,
    stages: stages.filter((st) => st.pipeline_id === p.id).map((st) => ({ id: st.id, name: st.name })),
  }))
}

/**
 * The deal settings from a PUT body, checked against this workspace: a
 * pipeline of its own, and a stage of that pipeline. undefined = not sent;
 * null = invalid.
 */
async function parseDeal(db: DbClient, accountId: string, raw: unknown): Promise<DealSettings | null | undefined> {
  if (raw === undefined) return undefined
  if (!raw || typeof raw !== 'object') return null
  const d = raw as { create?: unknown; pipelineId?: unknown; stageId?: unknown }
  if (typeof d.create !== 'boolean') return null
  const pipelineId = d.pipelineId ?? null
  const stageId = d.stageId ?? null
  if (pipelineId !== null && (typeof pipelineId !== 'string' || !UUID.test(pipelineId))) return null
  if (stageId !== null && (typeof stageId !== 'string' || !UUID.test(stageId) || pipelineId === null)) return null
  if (pipelineId) {
    const { data: pipeline } = await db.from('pipelines').select('id').eq('account_id', accountId).eq('id', pipelineId).maybeSingle()
    if (!pipeline) return null
  }
  if (stageId) {
    const { data: stage } = await db.from('pipeline_stages').select('id').eq('pipeline_id', pipelineId).eq('id', stageId).maybeSingle()
    if (!stage) return null
  }
  return { create: d.create, pipelineId: pipelineId as string | null, stageId: stageId as string | null }
}

/**
 * GET /api/meta/lead-forms — the workspace's lead forms with each
 * question's current target (saved mapping, else the default), the contact
 * custom fields a question can map to, where each form's leads go on the
 * Deals board (and the pipelines to choose from), and the default country
 * code, for the lead settings in Settings → Meta Ads & Leads.
 */
export async function GET() {
  try {
    const { db, accountId, role } = await getCurrentAccount()
    const [{ data, error }, fieldsRes, accountRes, pipelines] = await Promise.all([
      db
        .from('meta_lead_forms')
        .select('form_id, page_id, name, status, questions, field_mapping, create_deal, deal_pipeline_id, deal_stage_id')
        .eq('account_id', accountId)
        .order('name'),
      db.from('custom_fields').select('id, field_name').eq('account_id', accountId).order('field_name'),
      db.from('accounts').select('lead_phone_country_code').eq('id', accountId).maybeSingle(),
      pipelinesWithStages(db, accountId),
    ])
    if (error) throw new Error(error.message)
    const forms = ((data ?? []) as FormRow[]).map((f) => {
      const mapping = cleanMapping(f.field_mapping)
      return {
        formId: f.form_id,
        pageId: f.page_id,
        name: f.name,
        status: f.status,
        questions: (f.questions ?? []).map((q) => ({
          key: q.key,
          label: q.label ?? null,
          type: q.type ?? null,
          target: mapping[q.key] ?? defaultTarget(q.key, q.type),
          isDefault: !(q.key in mapping),
        })),
        deal: {
          create: f.create_deal !== false,
          pipelineId: f.deal_pipeline_id ?? null,
          stageId: f.deal_stage_id ?? null,
        } satisfies DealSettings,
      }
    })
    return NextResponse.json(
      {
        forms,
        customFields: ((fieldsRes.data ?? []) as { id: string; field_name: string }[]).map((f) => ({ id: f.id, name: f.field_name })),
        pipelines,
        countryCode: (accountRes.data as { lead_phone_country_code: string | null } | null)?.lead_phone_country_code ?? null,
        canManage: canEditSettings(role),
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch (err) {
    return metaErrorResponse(err, 'lead-forms GET')
  }
}

/**
 * PUT /api/meta/lead-forms
 *   { formId, mapping?: { [questionKey]: target }, deal?: { create, pipelineId, stageId } }
 * Owner/admin; at least one of mapping and deal. Only mapping keys that are
 * questions of that form are kept; the deal pipeline and stage must be this
 * workspace's. Applies to leads captured from now on; stored leads keep
 * their values.
 */
export async function PUT(request: Request) {
  if (!isSameOrigin(request)) return crossOriginRefused()
  try {
    const { accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`meta-write:${userId}`, RATE_LIMITS.metaRead)
    if (!limit.success) return rateLimitResponse(limit)

    let body: { formId?: unknown; mapping?: unknown; deal?: unknown }
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: t('invalidBody') }, { status: 400 })
    }
    if (!body || typeof body.formId !== 'string' || !META_ID.test(body.formId) || (body.mapping === undefined && body.deal === undefined)) {
      return NextResponse.json({ error: t('invalidBody') }, { status: 400 })
    }

    const db = serviceDb()
    const { data: form } = await db
      .from('meta_lead_forms')
      .select('questions')
      .eq('account_id', accountId)
      .eq('form_id', body.formId)
      .maybeSingle<{ questions: LeadQuestion[] | null }>()
    if (!form) return NextResponse.json({ error: t('notFound') }, { status: 404 })

    const deal = await parseDeal(db, accountId, body.deal)
    if (deal === null) return NextResponse.json({ error: t('invalidBody') }, { status: 400 })
    const update: Record<string, unknown> = {}
    if (deal) {
      update.create_deal = deal.create
      update.deal_pipeline_id = deal.pipelineId
      update.deal_stage_id = deal.stageId
    }
    if (body.mapping === undefined) {
      const { error } = await db.from('meta_lead_forms').update(update).eq('account_id', accountId).eq('form_id', body.formId)
      if (error) throw new Error(error.message)
      return NextResponse.json({ ok: true, deal })
    }

    const keys = new Set((form.questions ?? []).map((q) => q.key))
    const cleaned = Object.entries(cleanMapping(body.mapping)).filter(([k]) => keys.has(k))
    // A custom-field target must be one of this workspace's fields.
    const wantedFields = [...new Set(cleaned.map(([, v]) => customFieldId(v)).filter((id): id is string => Boolean(id)))]
    let ownFields = new Set<string>()
    if (wantedFields.length) {
      const { data: fields } = await db.from('custom_fields').select('id').eq('account_id', accountId).in('id', wantedFields)
      ownFields = new Set(((fields ?? []) as { id: string }[]).map((f) => f.id))
    }
    const mapping = Object.fromEntries(
      cleaned.filter(([, v]) => {
        const id = customFieldId(v)
        return !id || ownFields.has(id)
      }),
    )
    const { error } = await db
      .from('meta_lead_forms')
      .update({ ...update, field_mapping: mapping })
      .eq('account_id', accountId)
      .eq('form_id', body.formId)
    if (error) throw new Error(error.message)
    return NextResponse.json({ ok: true, mapping, ...(deal ? { deal } : {}) })
  } catch (err) {
    return metaErrorResponse(err, 'lead-forms PUT')
  }
}

/**
 * PATCH /api/meta/lead-forms  { countryCode: "91" | null }
 * Owner/admin. The country code for lead phone numbers typed without one;
 * null falls back to 91 (India).
 */
export async function PATCH(request: Request) {
  if (!isSameOrigin(request)) return crossOriginRefused()
  try {
    const { accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`meta-write:${userId}`, RATE_LIMITS.metaRead)
    if (!limit.success) return rateLimitResponse(limit)

    let body: { countryCode?: unknown }
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: t('invalidBody') }, { status: 400 })
    }
    const raw = typeof body.countryCode === 'string' ? body.countryCode.trim().replace(/^\+/, '') : body.countryCode
    if (!(raw === null || raw === '' || (typeof raw === 'string' && COUNTRY_CODE.test(raw)))) {
      return NextResponse.json({ error: t('invalidBody') }, { status: 400 })
    }
    const countryCode = raw ? (raw as string) : null
    const { error } = await serviceDb().from('accounts').update({ lead_phone_country_code: countryCode }).eq('id', accountId)
    if (error) throw new Error(error.message)
    return NextResponse.json({ ok: true, countryCode })
  } catch (err) {
    return metaErrorResponse(err, 'lead-forms PATCH')
  }
}
