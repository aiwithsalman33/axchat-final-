'use client'

import { useId, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Loader2, Plus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { createClient } from '@/lib/data/client'
import { EMBED_MAPPING_TARGETS, MAX_EMBED_MAPPING } from '@/lib/forms/schema'
import type { DetectedField } from '@/lib/forms/website-embed'

const selectClass =
  'h-8 w-full rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50'

const AUTO = ''
const NEW_FIELD = '__new__'

type CustomField = { id: string; name: string }

async function createCustomField(name: string): Promise<CustomField | null> {
  const { data, error } = await createClient()
    .from('custom_fields')
    .insert({ field_name: name, field_type: 'text' })
    .select('id, field_name')
    .single<{ id: string; field_name: string }>()
  if (error || !data) return null
  return { id: data.id, name: data.field_name }
}

/**
 * The website form's field mapping: each field recent submissions
 * carried, what the CRM did with it on its own ("detected"), and where
 * it should go instead (a contact column, notes, consent, a custom
 * field, or nowhere). Works for any site: nothing is per customer.
 */
export function FieldMapping({
  fields,
  mapping,
  onChange,
  customFields,
  canEdit,
}: {
  fields: DetectedField[]
  mapping: Record<string, string>
  onChange: (mapping: Record<string, string>) => void
  customFields: CustomField[]
  canEdit: boolean
}) {
  const t = useTranslations('Forms.embed.mapping')
  const newId = useId()
  const [extra, setExtra] = useState<CustomField[]>([])
  const [creatingFor, setCreatingFor] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [busy, setBusy] = useState(false)
  const all = [...customFields, ...extra.filter((e) => !customFields.some((c) => c.id === e.id))]

  const setTarget = (key: string, target: string) => {
    if (target === NEW_FIELD) {
      setCreatingFor(key)
      setNewName(fields.find((f) => f.key === key)?.label ?? key)
      return
    }
    const next = { ...mapping }
    if (target === AUTO) delete next[key]
    else next[key] = target
    if (Object.keys(next).length > MAX_EMBED_MAPPING) return toast.error(t('tooMany', { max: MAX_EMBED_MAPPING }))
    onChange(next)
  }

  const create = () => {
    const key = creatingFor
    const name = newName.trim().slice(0, 100)
    if (!key || !name) return
    setBusy(true)
    createCustomField(name).then(
      (field) => {
        setBusy(false)
        if (!field) return toast.error(t('createFailed'))
        setExtra((x) => [...x, field])
        setCreatingFor(null)
        onChange({ ...mapping, [key]: `field:${field.id}` })
      },
      () => {
        setBusy(false)
        toast.error(t('createFailed'))
      },
    )
  }

  const describe = (detected: string) => {
    if (detected.startsWith('field:')) return all.find((c) => `field:${c.id}` === detected)?.name ?? t('customField')
    if ((EMBED_MAPPING_TARGETS as readonly string[]).includes(detected) || detected === 'other') return t(`targets.${detected}`)
    return detected
  }

  if (!fields.length) return <p className="text-sm text-muted-foreground">{t('empty')}</p>

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-start text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-start font-medium">{t('field')}</th>
              <th className="px-3 py-2 text-start font-medium">{t('detected')}</th>
              <th className="w-56 px-3 py-2 text-start font-medium">{t('goesTo')}</th>
            </tr>
          </thead>
          <tbody>
            {fields.map((f) => {
              const value = mapping[f.key] ?? AUTO
              return (
                <tr key={f.key} className="border-t border-border align-top">
                  <td className="px-3 py-2">
                    <span className="block font-medium text-foreground">{f.label}</span>
                    {f.label !== f.key ? <code className="text-xs text-muted-foreground">{f.key}</code> : null}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{describe(f.detected)}</td>
                  <td className="px-3 py-2">
                    <select
                      className={selectClass}
                      aria-label={t('goesToFor', { field: f.label })}
                      value={value}
                      disabled={!canEdit}
                      onChange={(e) => setTarget(f.key, e.target.value)}
                    >
                      <option value={AUTO}>{t('auto')}</option>
                      {EMBED_MAPPING_TARGETS.map((target) => (
                        <option key={target} value={target}>
                          {t(`targets.${target}`)}
                        </option>
                      ))}
                      {all.length ? (
                        <optgroup label={t('customFields')}>
                          {all.map((c) => (
                            <option key={c.id} value={`field:${c.id}`}>
                              {c.name}
                            </option>
                          ))}
                        </optgroup>
                      ) : null}
                      <option value={NEW_FIELD}>{t('newField')}</option>
                    </select>
                    {creatingFor === f.key ? (
                      <div className="mt-2 flex gap-1.5">
                        <Input
                          id={newId}
                          aria-label={t('newFieldName')}
                          value={newName}
                          maxLength={100}
                          className="h-8"
                          onChange={(e) => setNewName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              create()
                            }
                          }}
                        />
                        <Button size="sm" onClick={create} disabled={busy || !newName.trim()}>
                          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />} {t('create')}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setCreatingFor(null)} disabled={busy}>
                          {t('cancel')}
                        </Button>
                      </div>
                    ) : null}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{t('hint')}</p>
    </div>
  )
}
