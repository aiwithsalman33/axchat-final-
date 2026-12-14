/**
 * The person's name when a form maps no field to it.
 *
 * A form built in the CRM only fills the contact's name from a field
 * mapped to "Name" (or First / Last name). Phone and email fields map
 * themselves; a short text labelled "Full name" does not, so its leads,
 * contacts and deals were named after the phone number. This finds that
 * question by its label instead: "Name", "Full name", "Your name",
 * "Applicant name", "First name" + "Last name" …, but never "Company
 * name", "Father's name", "School name" and the like. Pure.
 */

import type { FormField, FormSchema } from './schema'

/** Words that make "… name" someone or something else. */
const NOT_THE_PERSON =
  /\b(company|business|organi[sz]ation|org|firm|brand|shop|store|employer|school|college|university|institute|institution|course|program|programme|product|project|event|file|user|username|nick|nickname|pet|father|mother|parent|parents|guardian|spouse|husband|wife|nominee|reference|referee|referrer|referral|referred|emergency|hotel|hospital|clinic|doctor|bank|account|branch|city|town|village|district|state|country|street|road|building|area|team|group|job|position|role|designation|middle|domain|website|page|channel|campaign|plan|package|vehicle|car|model|property)\b/
const FIRST = /\b(first|given|fore)\s*name\b|\bfirstname\b/
const LAST = /\b(last|family|sur)\s*name\b|\b(lastname|surname)\b/
const NAME = /\b(name|fullname|naam|nombre|nome)\b/

function words(label: string): string {
  return label
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .replace(/[^\p{L}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export type NamePart = 'name' | 'first' | 'last'

/** What a question's label asks for: the person's name, a first or last name, or none of these. */
export function namePartOf(label: string): NamePart | null {
  const w = words(label)
  if (!w || NOT_THE_PERSON.test(w)) return null
  if (FIRST.test(w)) return 'first'
  if (LAST.test(w)) return 'last'
  return NAME.test(w) ? 'name' : null
}

/** A typed value that can be a name: has a letter, no @, not a number, not a sentence. */
export function looksLikeName(value: string): boolean {
  const v = value.trim()
  return v.length >= 2 && v.length <= 100 && /\p{L}/u.test(v) && !v.includes('@') && !/\d{4,}/.test(v) && v.split(/\s+/).length <= 6
}

const TEXT_TYPES = new Set<FormField['type']>(['short_text'])

/**
 * The name from the answers by question label, when the form maps no
 * field to name / first_name / last_name: the first "name" question,
 * else first + last name. '' when there's none.
 */
export function nameByLabel(schema: FormSchema, answer: (fieldId: string) => string): string {
  const found: Partial<Record<NamePart, string>> = {}
  for (const s of schema.sections) {
    for (const f of s.fields) {
      if (!TEXT_TYPES.has(f.type) || f.maps_to) continue
      const part = namePartOf(f.label)
      if (!part || found[part]) continue
      const value = answer(f.id)
      if (value && looksLikeName(value)) found[part] = value
    }
  }
  return found.name ?? [found.first, found.last].filter(Boolean).join(' ')
}
