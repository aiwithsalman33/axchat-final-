import { describe, expect, it } from 'vitest'
import type { ResponseRow } from './responses-query'
import type { FormSchema } from './schema'
import { ALL_RESPONSES_PHONE_INDEX, buildAllResponsesExport } from './all-responses-export'

const ENQUIRY: FormSchema = {
  sections: [
    {
      id: 's',
      title: '',
      fields: [
        { id: 'n', type: 'short_text', label: 'Name', maps_to: 'name' },
        { id: 'c', type: 'dropdown', label: 'Course', options: [{ id: 'py', label: 'Python' }] },
      ],
    },
  ],
}
const FEEDBACK: FormSchema = {
  sections: [
    {
      id: 's',
      title: '',
      fields: [
        { id: 'who', type: 'short_text', label: ' name ', maps_to: 'name' },
        { id: 'r', type: 'paragraph', label: 'Comments' },
      ],
    },
  ],
}

const row = (extra: Partial<ResponseRow>): ResponseRow =>
  ({
    id: 'r1',
    form_id: 'f1',
    form_version: 1,
    reference: 'AB12',
    submitted_at: '2026-12-08T09:59:00Z',
    name: 'Asha',
    email: null,
    phone: '+919876543210',
    phone_raw: null,
    status: 'new',
    spam_reason: null,
    answers: {},
    schema_snapshot: ENQUIRY,
    utm: {},
    page_url: null,
    referrer: null,
    contact_id: null,
    lead_id: null,
    conversation_id: null,
    whatsapp_consent: null,
    consent_text: null,
    ingested_at: null,
    ingest_error: null,
    ...extra,
  }) as ResponseRow

const t = (k: string) => k

describe('buildAllResponsesExport', () => {
  it('adds a Form column and shares a column between questions worded alike', () => {
    const out = buildAllResponsesExport(
      [
        row({ answers: { n: 'Asha', c: 'py' } }),
        row({ id: 'r2', form_id: 'f2', schema_snapshot: FEEDBACK, answers: { who: 'Ravi', r: 'Great' }, lead_id: 'l1' }),
      ],
      {
        formTitle: new Map([
          ['f1', 'Course enquiry'],
          ['f2', 'Feedback'],
        ]),
        leads: new Map([['l1', { id: 'l1', status: 'won', assigned_to: 'u1', auto_message_status: null, auto_message_error: null }]]),
        memberName: new Map([['u1', 'Meena']]),
        t,
        tLeads: t,
        tz: 'UTC',
      },
    )
    const h = out.headers
    expect(h[0]).toBe('columns.form')
    expect(h.slice(-4)).toEqual(['Name', 'Course', 'Comments', 'columns.otherAnswers'])
    const col = (label: string) => h.indexOf(label)
    expect(out.rows[0][0]).toBe('Course enquiry')
    expect(out.rows[0][col('Name')]).toBe('Asha')
    expect(out.rows[0][col('Course')]).toBe('Python')
    expect(out.rows[1][0]).toBe('Feedback')
    expect(out.rows[1][col('Name')]).toBe('Ravi')
    expect(out.rows[1][col('Comments')]).toBe('Great')
    expect(out.rows[1][h.indexOf('columns.leadStatus')]).toBe('status.won')
    expect(out.rows[1][h.indexOf('columns.assignedTo')]).toBe('Meena')
    expect(out.rows[0][ALL_RESPONSES_PHONE_INDEX]).toBe('+919876543210')
  })
})
