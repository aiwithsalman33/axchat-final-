/**
 * A new pipeline with the standard stages (New lead → Won), shared by the
 * Deals page and the "+ New pipeline" option wherever leads are sent to
 * Deals (website forms, embed forms, Meta lead forms). Runs in the browser
 * through /api/data, which stamps account_id and user_id from the session.
 */
import type { createClient } from '@/lib/data/client'

type Db = ReturnType<typeof createClient>

/** Stage names come from `Pipelines.page.defaultStages.<nameKey>`. */
export const DEFAULT_PIPELINE_STAGES = [
  { nameKey: 'newLead', color: '#3b82f6', position: 0 }, // blue
  { nameKey: 'qualified', color: '#eab308', position: 1 }, // yellow
  { nameKey: 'proposalSent', color: '#f97316', position: 2 }, // orange
  { nameKey: 'negotiation', color: '#8b5cf6', position: 3 }, // purple
  { nameKey: 'won', color: '#22c55e', position: 4 }, // green
] as const

export type DefaultStageKey = (typeof DEFAULT_PIPELINE_STAGES)[number]['nameKey']

export const MAX_PIPELINE_NAME = 100

export interface CreatedPipeline {
  id: string
  name: string
  stages: { id: string; name: string }[]
}

/**
 * Insert the pipeline, then its default stages. Throws when the pipeline
 * can't be created; a pipeline whose stages failed is still returned (with
 * no stages), as the Deals page always did, so it can be fixed there.
 */
export async function createPipelineWithStages(
  db: Db,
  opts: { name: string; userId?: string; accountId?: string; stageName: (key: DefaultStageKey) => string },
): Promise<CreatedPipeline> {
  const name = opts.name.trim().slice(0, MAX_PIPELINE_NAME)
  if (!name) throw new Error('A pipeline needs a name')
  const { data: pipeline, error } = await db
    .from('pipelines')
    .insert({
      name,
      ...(opts.userId ? { user_id: opts.userId } : {}),
      ...(opts.accountId ? { account_id: opts.accountId } : {}),
    })
    .select('id, name')
    .single()
  if (error || !pipeline) throw new Error(error?.message ?? 'Pipeline not created')
  const p = pipeline as { id: string; name: string }

  const { data: stages } = await db
    .from('pipeline_stages')
    .insert(
      DEFAULT_PIPELINE_STAGES.map((s) => ({
        pipeline_id: p.id,
        name: opts.stageName(s.nameKey),
        color: s.color,
        position: s.position,
      })),
    )
    .select('id, name, position')
  const ordered = ((stages ?? []) as { id: string; name: string; position: number }[]).sort((a, b) => a.position - b.position)
  return { id: p.id, name: p.name, stages: ordered.map((s) => ({ id: s.id, name: s.name })) }
}
