import type { SharedDb } from '@/lib/db/types'

/** Counts for the Home tiles that the dashboard_overview function doesn't have. */
export interface HomeCounts {
  /** Conversations that are open now. */
  openChats: number
  /** Leads from the last 7 days: Meta instant forms and website forms. */
  metaLeads: number
  formLeads: number
  /** Documents in the AI agent's knowledge base. */
  knowledgeDocs: number
}

const WEEK_MS = 7 * 86_400_000

/** Row-level security scopes every count to the signed-in workspace. */
export async function loadHomeCounts(db: SharedDb, now: number): Promise<HomeCounts> {
  const since = new Date(now - WEEK_MS).toISOString()
  const head = { count: 'exact', head: true } as const
  const [open, meta, form, docs] = await Promise.all([
    db.from('conversations').select('id', head).eq('status', 'open'),
    db.from('meta_leads').select('id', head).gte('created_time', since),
    db.from('form_responses').select('id', head).gte('submitted_at', since).neq('status', 'spam'),
    db.from('ai_knowledge_documents').select('id', head),
  ])
  for (const r of [open, meta, form, docs]) if (r.error) throw r.error
  return {
    openChats: open.count ?? 0,
    metaLeads: meta.count ?? 0,
    formLeads: form.count ?? 0,
    knowledgeDocs: docs.count ?? 0,
  }
}

/** The browser's way to the counts: the lead and knowledge tables are read on the server. */
export async function fetchHomeCounts(): Promise<HomeCounts> {
  const res = await fetch('/api/dashboard/home', { cache: 'no-store' })
  if (!res.ok) throw new Error(`Home counts failed: ${res.status}`)
  return (await res.json()) as HomeCounts
}

/** Meta's share of the new leads as a whole percent, or null with no leads. */
export function metaShare(counts: Pick<HomeCounts, 'metaLeads' | 'formLeads'>): number | null {
  const total = counts.metaLeads + counts.formLeads
  return total === 0 ? null : Math.round((counts.metaLeads / total) * 100)
}

/** Adds up every stage's value per currency. */
export function sumByCurrency(rows: { valueByCurrency: Record<string, number> }[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const row of rows)
    for (const [currency, value] of Object.entries(row.valueByCurrency)) out[currency] = (out[currency] ?? 0) + value
  return out
}
