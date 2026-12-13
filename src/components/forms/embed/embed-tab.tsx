'use client'

import { useEffect, useId, useState, type ReactNode } from 'react'
import { useFormatter, useNow, useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Check, Copy, Globe, Loader2, Plus, Radio, Send, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { CrmSettings } from '@/components/forms/editor/settings-tab'
import type { EditorOptions } from '@/components/forms/editor/form-editor'
import type { Draft } from '@/components/forms/editor/use-form-draft'
import { appOrigin, copyText } from '@/components/forms/form-status'
import { MAX_ALLOWED_ORIGINS, type FormSettings } from '@/lib/forms/schema'
import {
  autoCaptureSnippet,
  CONTACT_US_EXAMPLE,
  manualSnippet,
  normalizeOrigin,
  TURF_CALCULATOR_EXAMPLE,
} from '@/lib/forms/website-embed'

type Update = (patch: Partial<Draft> | ((d: Draft) => Partial<Draft>)) => void

interface LastReceived {
  at: string
  site: string | null
  spam: boolean
  spam_reason: string | null
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card className="space-y-4 p-5">
      <div>
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        {description ? <p className="mt-0.5 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </Card>
  )
}

function CodeBlock({ code, label }: { code: string; label: string }) {
  const t = useTranslations('Forms.embed')
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    if (await copyText(code)) {
      setCopied(true)
      toast.success(t('copied'))
      setTimeout(() => setCopied(false), 1500)
    }
  }
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <Button variant="outline" size="sm" onClick={() => void copy()}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {t('copy')}
        </Button>
      </div>
      <pre className="max-h-64 overflow-auto rounded-lg bg-muted p-3 text-xs leading-relaxed text-foreground">
        <code>{code}</code>
      </pre>
    </div>
  )
}

async function fetchLast(formId: string): Promise<LastReceived | null> {
  const res = await fetch(`/api/forms/${formId}/embed`, { cache: 'no-store' })
  if (!res.ok) return null
  const body = (await res.json().catch(() => ({}))) as { last?: LastReceived | null }
  return body.last ?? null
}

async function postTest(formId: string, fields: Record<string, string | number>): Promise<string | null> {
  const res = await fetch(`/api/forms/${formId}/embed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
  })
  if (res.ok) return null
  const body = (await res.json().catch(() => ({}))) as { error?: unknown }
  return typeof body.error === 'string' ? body.error : ''
}

/** The sites list: what people type becomes scheme://host; exact matches only. */
function OriginsEditor({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const t = useTranslations('Forms.embed')
  const id = useId()
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const add = () => {
    const origin = normalizeOrigin(text)
    if (!origin) return setError(t('originInvalid'))
    if (value.includes(origin)) return setError(t('originDuplicate'))
    if (value.length >= MAX_ALLOWED_ORIGINS) return setError(t('originTooMany', { max: MAX_ALLOWED_ORIGINS }))
    onChange([...value, origin])
    setText('')
    setError(null)
  }
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{t('origins')}</Label>
      <p className="text-xs text-muted-foreground">{t('originsHint')}</p>
      {value.length ? (
        <ul className="flex flex-wrap gap-2">
          {value.map((o) => (
            <li key={o} className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs">
              <Globe className="size-3.5 text-muted-foreground" aria-hidden />
              {o}
              <button
                type="button"
                className="rounded-full text-muted-foreground hover:text-foreground"
                aria-label={t('originRemove', { origin: o })}
                onClick={() => onChange(value.filter((x) => x !== o))}
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg bg-status-warning-bg px-3 py-2 text-xs text-status-warning">{t('originsEmpty')}</p>
      )}
      <div className="flex gap-2">
        <Input
          id={id}
          value={text}
          placeholder="https://www.example.com"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
        />
        <Button variant="outline" onClick={add} disabled={!text.trim()}>
          <Plus aria-hidden /> {t('originAdd')}
        </Button>
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  )
}

/**
 * The "Embed on website" tab of a website embed form: the sites it
 * accepts, the snippets to paste, a test submission with a live "last
 * received", and what each submission does in the CRM.
 */
export function EmbedTab({
  formId,
  publicId,
  draft,
  update,
  options,
  canEdit,
}: {
  formId: string
  publicId: string
  draft: Draft
  update: Update
  options: EditorOptions
  canEdit: boolean
}) {
  const t = useTranslations('Forms.embed')
  const format = useFormatter()
  const now = useNow({ updateInterval: 15_000 })
  const s = draft.settings
  const set = (patch: Partial<FormSettings>) => update((d) => ({ settings: { ...d.settings, ...patch } }))
  const [selector, setSelector] = useState('form')
  const [last, setLast] = useState<LastReceived | null>(null)
  const [testing, setTesting] = useState(false)
  const nameId = useId()
  const selectorId = useId()
  const captchaId = useId()

  // "Last received": checked every 15 seconds while the tab is open.
  useEffect(() => {
    let live = true
    const tick = () => {
      fetchLast(formId).then(
        (v) => {
          if (live) setLast(v)
        },
        () => {},
      )
    }
    tick()
    const timer = setInterval(tick, 15_000)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [formId])

  const origin = appOrigin()
  const example = s.deal_value_field === 'estimate_total' ? TURF_CALCULATOR_EXAMPLE : CONTACT_US_EXAMPLE

  const sendTest = () => {
    setTesting(true)
    postTest(formId, example).then(
      (error) => {
        setTesting(false)
        if (error === null) {
          toast.success(t('testSent'))
          setTimeout(() => void fetchLast(formId).then(setLast, () => {}), 1500)
        } else toast.error(error || t('testFailed'))
      },
      () => {
        setTesting(false)
        toast.error(t('testFailed'))
      },
    )
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Section title={t('setupTitle')} description={t('setupDescription')}>
        <ol className="list-decimal space-y-1 ps-5 text-sm text-muted-foreground">
          <li>{t('steps.domains')}</li>
          <li>{t('steps.copy')}</li>
          <li>{t('steps.paste')}</li>
          <li>{t('steps.test')}</li>
        </ol>
      </Section>

      <Section title={t('siteTitle')}>
        <div className="space-y-1.5">
          <Label htmlFor={nameId}>{t('name')}</Label>
          <Input id={nameId} value={draft.title} maxLength={200} disabled={!canEdit} onChange={(e) => update({ title: e.target.value })} />
        </div>
        {canEdit ? (
          <OriginsEditor value={s.allowed_origins} onChange={(v) => set({ allowed_origins: v })} />
        ) : (
          <p className="text-sm text-muted-foreground">{s.allowed_origins.join(', ') || t('originsEmpty')}</p>
        )}
        <div className="flex items-start justify-between gap-4">
          <label htmlFor={captchaId} className="min-w-0 text-sm">
            <span className="block font-medium text-foreground">{t('captcha')}</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">{t('captchaHint')}</span>
          </label>
          <Switch id={captchaId} checked={s.require_captcha} disabled={!canEdit} onCheckedChange={(v) => set({ require_captcha: v })} />
        </div>
      </Section>

      <Section title={t('snippetTitle')} description={t('whereToPaste')}>
        <div className="space-y-1.5">
          <Label htmlFor={selectorId}>{t('selector')}</Label>
          <Input id={selectorId} value={selector} onChange={(e) => setSelector(e.target.value || 'form')} className="max-w-xs font-mono text-xs" />
          <p className="text-xs text-muted-foreground">{t('selectorHint')}</p>
        </div>
        <CodeBlock label={t('snippetA')} code={autoCaptureSnippet(origin, publicId, selector)} />
        <CodeBlock label={t('snippetB')} code={manualSnippet(origin, publicId, example)} />
        <p className="text-xs text-muted-foreground">{t('fieldsNote')}</p>
      </Section>

      <Section title={t('testTitle')}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm" role="status" aria-live="polite">
            <Radio className={last ? 'size-4 text-status-good' : 'size-4 text-muted-foreground'} aria-hidden />
            {last
              ? t(last.spam ? 'lastReceivedSpam' : 'lastReceived', {
                  when: format.relativeTime(new Date(last.at), now),
                  site: last.site ?? t('unknownSite'),
                })
              : t('nothingYet')}
          </p>
          {canEdit ? (
            <Button variant="outline" onClick={sendTest} disabled={testing}>
              {testing ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />} {t('sendTest')}
            </Button>
          ) : null}
        </div>
      </Section>

      {canEdit ? <CrmSettings settings={s} set={set} options={options} /> : null}
    </div>
  )
}
