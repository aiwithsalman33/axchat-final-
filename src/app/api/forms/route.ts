import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole } from '@/lib/auth/account'
import { hasMinRole } from '@/lib/auth/roles'
import { isSameOrigin } from '@/lib/api/same-origin'
import { crossOriginRefused } from '@/lib/meta/route-helpers'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { sanitizeContactSearch } from '@/lib/contacts/search-filter'
import { FORM_LIST_COLUMNS, isFormStatus, parseCreateBody, type FormListRow } from '@/lib/forms/forms-api'
import { newPublicId } from '@/lib/forms/schema'
import { auditFormEvent } from '@/lib/forms/form-audit'
import { formsError, formsErrorResponse, isUniqueViolation, readJson } from '@/lib/forms/route-helpers'

const MAX_FORMS = 500
/** Website forms whose spam count the list reads (one small count each). */
const MAX_SPAM_COUNTS = 50

/**
 * GET /api/forms?q=&status= — the Forms list: every live (not deleted)
 * form of the caller's workspace, newest first, with who made it.
 * Any member. RLS client, filtered by account_id.
 */
export async function GET(request: Request) {
  try {
    const { db, accountId, userId, role } = await getCurrentAccount()
    const limit = checkRateLimit(`forms-read:${userId}`, RATE_LIMITS.formsRead)
    if (!limit.success) return rateLimitResponse(limit)

    const params = new URL(request.url).searchParams
    const status = params.get('status')
    if (status && !isFormStatus(status)) return formsError('invalidQuery', 400)
    const q = sanitizeContactSearch(params.get('q') ?? '').replace(/_/g, '\\_').slice(0, 100)

    let query = db
      .from('forms')
      .select(FORM_LIST_COLUMNS)
      .eq('account_id', accountId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(MAX_FORMS)
    if (status) query = query.eq('status', status)
    if (q) query = query.ilike('title', `%${q}%`)

    const [formsRes, membersRes] = await Promise.all([
      query,
      db.from('account_members').select('user_id, full_name').eq('account_id', accountId),
    ])
    if (formsRes.error) throw new Error(formsRes.error.message)
    const names = new Map(
      ((membersRes.data ?? []) as { user_id: string; full_name: string | null }[]).map((m) => [m.user_id, m.full_name]),
    )
    const rows = (formsRes.data ?? []) as unknown as FormListRow[]
    // Website forms: how many submissions were held as spam (the list shows it).
    const embedIds = rows.filter((f) => f.kind === 'embed').map((f) => f.id).slice(0, MAX_SPAM_COUNTS)
    const spamCounts = new Map(
      await Promise.all(
        embedIds.map(async (formId) => {
          const { count } = await db
            .from('form_responses')
            .select('id', { count: 'exact', head: true })
            .eq('account_id', accountId)
            .eq('form_id', formId)
            .eq('status', 'spam')
          return [formId, count ?? 0] as const
        }),
      ),
    )
    // …and how each is connected (the status chip says "Script not detected" only for the script).
    const { data: settingsRows } = embedIds.length
      ? await db.from('forms').select('id, settings').eq('account_id', accountId).in('id', embedIds)
      : { data: [] }
    const connections = new Map(
      ((settingsRows ?? []) as { id: string; settings: { embed_connection?: unknown } | null }[]).map((r) => [
        r.id,
        r.settings?.embed_connection === 'webhook' ? ('webhook' as const) : ('script' as const),
      ]),
    )
    const forms = rows.map((f) => ({
      ...f,
      created_by_name: f.created_by ? (names.get(f.created_by) ?? null) : null,
      ...(f.kind === 'embed' ? { spam_count: spamCounts.get(f.id) ?? null, connection: connections.get(f.id) ?? 'script' } : {}),
    }))
    return NextResponse.json(
      { forms, canEdit: hasMinRole(role, 'admin'), canExport: hasMinRole(role, 'agent') },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch (err) {
    return formsErrorResponse(err, 'list')
  }
}

/**
 * POST /api/forms {kind?, title, description?, schema?, settings?, theme?} —
 * a new draft (blank, or from a template the client built), or, with
 * kind 'embed', a live website embed form (src/lib/forms/website-embed.ts).
 * Admins and owners. The public id is random; a clash (astronomically rare) retries.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return crossOriginRefused()
  try {
    const { db, accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`forms-write:${userId}`, RATE_LIMITS.formsWrite)
    if (!limit.success) return rateLimitResponse(limit)

    const input = parseCreateBody(await readJson(request))
    if ('error' in input) return formsError(input.error, 400)

    for (let attempt = 0; attempt < 3; attempt++) {
      const { data, error } = await db
        .from('forms')
        .insert({
          account_id: accountId,
          public_id: newPublicId(),
          title: input.title,
          description: input.description,
          schema: input.schema,
          settings: input.settings,
          theme: input.theme,
          created_by: userId,
          // A website embed form has no builder and no Publish step: it takes
          // submissions from its listed sites as soon as it exists.
          ...(input.kind === 'embed'
            ? { kind: 'embed', status: 'published', published_schema: input.schema, version: 1, published_at: new Date().toISOString() }
            : {}),
        })
        .select('id, public_id')
        .single<{ id: string; public_id: string }>()
      if (!error && data) {
        await auditFormEvent({ accountId, formId: data.id, actorId: userId, action: 'create', details: { kind: input.kind ?? 'hosted' } })
        return NextResponse.json({ id: data.id, public_id: data.public_id }, { status: 201 })
      }
      if (!isUniqueViolation(error)) throw new Error(error?.message ?? 'insert failed')
    }
    throw new Error('public id clash')
  } catch (err) {
    return formsErrorResponse(err, 'create')
  }
}
