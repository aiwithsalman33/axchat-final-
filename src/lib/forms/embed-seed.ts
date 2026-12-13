/**
 * Ready-made website embed forms (POST /api/forms bodies). Pure.
 *
 * GameOn's site has a "Contact Us" form and a "Turf Calculator". The
 * calculator's exact payload wasn't specified, so it is seeded with the
 * fields from the manual example (name, phone, area_sqft, turf_type,
 * estimate_total). Any other field the site sends is kept anyway, under
 * its own name, so nothing is lost if the real payload differs.
 */

import type { FormSettings } from './schema'

export interface EmbedFormBody {
  kind: 'embed'
  title: string
  settings: Partial<FormSettings>
}

export function newEmbedFormBody(title: string, origins: string[]): EmbedFormBody {
  return { kind: 'embed', title, settings: { allowed_origins: origins, require_captcha: false } }
}

/** "GameOn – Contact Us" and "GameOn – Turf Calculator". */
export function gameOnSeed(origins: string[]): EmbedFormBody[] {
  return [
    {
      kind: 'embed',
      title: 'GameOn – Contact Us',
      settings: {
        allowed_origins: origins,
        require_captcha: false,
        create_lead: true,
        create_deal: true,
        deal_title_template: '{{name}} – website enquiry',
      },
    },
    {
      kind: 'embed',
      title: 'GameOn – Turf Calculator',
      settings: {
        allowed_origins: origins,
        require_captcha: false,
        create_lead: true,
        create_deal: true,
        deal_title_template: '{{name}} – {{answers.turf_type}} turf, {{answers.area_sqft}} sq ft',
        deal_value_field: 'estimate_total',
      },
    },
  ]
}
