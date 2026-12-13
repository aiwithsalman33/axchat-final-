/**
 * Where a deal came from, for the Deals board's filter, the card badge and
 * the export: a website form (hosted or embedded), a Meta lead form, or
 * other (added by hand, by an automation, or from a manual lead).
 * deals.lead_source is set by the database (migration 0030); rows read
 * before it existed fall back to the form and lead links.
 */
export const DEAL_SOURCE_FILTERS = ['form', 'meta', 'other'] as const
export type DealSourceFilter = (typeof DEAL_SOURCE_FILTERS)[number]

export function dealSource(deal: {
  lead_source?: string | null
  form_id?: string | null
  lead_id?: string | null
}): DealSourceFilter {
  if (deal.lead_source === 'meta') return 'meta'
  if (deal.lead_source === 'website_form') return 'form'
  if (deal.lead_source === 'manual') return 'other'
  return deal.form_id || deal.lead_id ? 'form' : 'other'
}
