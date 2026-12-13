/**
 * The workspace's pickers for a form's CRM settings: custom fields (save
 * to contact field, website field mapping), tags, members (assign to,
 * notify) and pipelines with their stages (Add to Deals). Read as the
 * user, through RLS.
 */

import type { DbClient } from '@/lib/db/types'

export interface EditorOptionsData {
  customFields: { id: string; name: string }[]
  tags: { id: string; name: string; color: string | null }[]
  members: { userId: string; name: string | null; role: string }[]
  pipelines: { id: string; name: string; stages: { id: string; name: string }[] }[]
}

export async function loadEditorOptions(db: DbClient, accountId: string): Promise<EditorOptionsData> {
  const [fieldsRes, tagsRes, membersRes, pipelinesRes] = await Promise.all([
    db.from('custom_fields').select('id, field_name').eq('account_id', accountId).order('field_name').limit(200),
    db.from('tags').select('id, name, color').eq('account_id', accountId).order('name').limit(500),
    db.from('account_members').select('user_id, full_name, account_role').eq('account_id', accountId),
    db.from('pipelines').select('id, name').eq('account_id', accountId).order('created_at').limit(100),
  ])
  const pipelines = (pipelinesRes.data ?? []) as { id: string; name: string }[]
  const { data: stageRows } = pipelines.length
    ? await db
        .from('pipeline_stages')
        .select('id, name, pipeline_id, position')
        .in('pipeline_id', pipelines.map((p) => p.id))
        .order('position')
    : { data: [] }
  const stages = (stageRows ?? []) as { id: string; name: string; pipeline_id: string }[]
  return {
    customFields: ((fieldsRes.data ?? []) as { id: string; field_name: string }[]).map((f) => ({ id: f.id, name: f.field_name })),
    tags: (tagsRes.data ?? []) as { id: string; name: string; color: string | null }[],
    members: ((membersRes.data ?? []) as { user_id: string; full_name: string | null; account_role: string }[])
      .filter((m) => m.account_role !== 'viewer')
      .map((m) => ({ userId: m.user_id, name: m.full_name, role: m.account_role })),
    pipelines: pipelines.map((p) => ({
      id: p.id,
      name: p.name,
      stages: stages.filter((s) => s.pipeline_id === p.id).map((s) => ({ id: s.id, name: s.name })),
    })),
  }
}
