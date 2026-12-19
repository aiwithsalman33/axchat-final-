'use client'

import { useEffect, useId, useState, type ReactNode } from 'react'
import { useFormatter, useNow, useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Check, CircleCheck, CircleX, Copy, Globe, Plus, Radio, Server, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { copyText } from '@/components/forms/form-status'
import { EMBED_CAPTURE_MODES, MAX_ALLOWED_ORIGINS, type EmbedCaptureMode, type EmbedConnection } from '@/lib/forms/schema'
import {
  checkPageOrigin,
  EMBED_PLATFORMS,
  isBroadSelector,
  normalizeOrigin,
  originSuggestions,
  platformSnippet,
  type OriginCheck,
  type DetectedField,
  type EmbedPlatform,
} from '@/lib/forms/website-embed'

export function Section({ title, description, children, action }: { title: string; description?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <Card className="space-y-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          {description ? <p className="mt-0.5 text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </Card>
  )
}

export function CodeBlock({ code, label }: { code: string; label: string }) {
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

/**
 * "Test from this domain": paste a page's address, see the exact value the
 * browser sends (scheme://host[:port], never the path) and whether this
 * form accepts it; when not, why, with the entry to add.
 */
function OriginChecker({ allowed, onAdd }: { allowed: string[]; onAdd?: (origin: string) => void }) {
  const t = useTranslations('Forms.embed.check')
  const id = useId()
  const [url, setUrl] = useState('')
  const [result, setResult] = useState<OriginCheck | null>(null)
  const test = () => setResult(url.trim() ? checkPageOrigin(url, allowed) : null)
  const live = result && result.origin ? checkPageOrigin(result.origin, allowed) : result
  return (
    <div className="space-y-2 rounded-lg border border-dashed border-border p-3">
      <Label htmlFor={id}>{t('label')}</Label>
      <p className="text-xs text-muted-foreground">{t('hint')}</p>
      <div className="flex gap-2">
        <Input
          id={id}
          value={url}
          placeholder="https://www.example.com/contact"
          onChange={(e) => {
            setUrl(e.target.value)
            setResult(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              test()
            }
          }}
        />
        <Button variant="outline" onClick={test} disabled={!url.trim()}>
          {t('button')}
        </Button>
      </div>
      {live ? (
        <div className="space-y-1.5 text-xs" role="status" aria-live="polite">
          {live.origin ? (
            <p className="text-muted-foreground">
              {t('sends')} <code className="rounded-sm bg-muted px-1 py-0.5 font-mono text-foreground">{live.origin}</code>
            </p>
          ) : null}
          {live.ok ? (
            <p className="flex items-center gap-1.5 text-status-good-text">
              <CircleCheck className="size-3.5" aria-hidden /> {t('ok', { matched: live.matched })}
            </p>
          ) : (
            <p className="flex items-center gap-1.5 text-destructive">
              <CircleX className="size-3.5" aria-hidden /> {t(`why.${live.why}`)}
            </p>
          )}
          {!live.ok && live.origin && onAdd ? (
            <Button variant="outline" size="sm" onClick={() => onAdd(live.fix)}>
              <Plus aria-hidden /> {t('add', { origin: live.fix })}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/**
 * The sites list: what people type becomes scheme://host, or
 * scheme://*.domain for every subdomain. One-click chips add the www /
 * bare twin people forget; a "*." entry warns that the bare domain is not
 * included; "Test from this domain" checks a page's address.
 */
export function OriginsEditor({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const t = useTranslations('Forms.embed')
  const id = useId()
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const push = (origin: string): string | null => {
    if (value.includes(origin)) return t('originDuplicate')
    if (value.length >= MAX_ALLOWED_ORIGINS) return t('originTooMany', { max: MAX_ALLOWED_ORIGINS })
    onChange([...value, origin])
    return null
  }
  const add = () => {
    const origin = normalizeOrigin(text)
    if (!origin) return setError(t('originInvalid'))
    const problem = push(origin)
    if (problem) return setError(problem)
    setText('')
    setError(null)
  }
  const suggestions = originSuggestions(value)
  const wildcard = value.find((o) => o.includes('://*.'))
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
      {wildcard ? (
        <p className="text-xs text-muted-foreground">
          {t('originWildcardNote', { wildcard, bare: wildcard.replace('://*.', '://') })}
        </p>
      ) : null}
      {suggestions.length ? (
        <div className="flex flex-wrap gap-2">
          {suggestions.map((o) => (
            <Button key={o} variant="outline" size="sm" onClick={() => setError(push(o))}>
              <Plus aria-hidden /> {t('originSuggest', { origin: o })}
            </Button>
          ))}
        </div>
      ) : null}
      <OriginChecker allowed={value} onAdd={(o) => setError(push(o))} />
    </div>
  )
}

/** How the script finds the form: the data-axchat attribute (default), a CSS selector, or code. */
export function CaptureModePicker({
  mode,
  selector,
  onChange,
  disabled,
}: {
  mode: EmbedCaptureMode
  selector: string
  onChange: (patch: { embed_capture?: EmbedCaptureMode; embed_selector?: string }) => void
  disabled?: boolean
}) {
  const t = useTranslations('Forms.embed.capture')
  const selectorId = useId()
  return (
    <div className="space-y-3">
      <SegmentedControl
        aria-label={t('label')}
        value={mode}
        onValueChange={(v) => !disabled && onChange({ embed_capture: v })}
        options={EMBED_CAPTURE_MODES.map((m) => ({ value: m, label: t(`modes.${m}`), disabled }))}
      />
      <p className="text-xs text-muted-foreground">{t(`hints.${mode}`)}</p>
      {mode === 'selector' ? (
        <div className="space-y-1.5">
          <Label htmlFor={selectorId}>{t('selector')}</Label>
          <Input
            id={selectorId}
            value={selector}
            maxLength={200}
            disabled={disabled}
            placeholder="#contact-form"
            className="max-w-xs font-mono text-xs"
            onChange={(e) => onChange({ embed_selector: e.target.value.replace(/[<>"`{};]/g, '') })}
          />
          {isBroadSelector(selector) ? (
            <p className="rounded-lg bg-status-warning-bg px-3 py-2 text-xs text-status-warning">{t('broadWarning')}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/** The snippet for each kind of site, with the real public id. */
export function PlatformSnippets({
  origin,
  publicId,
  mode,
  selector,
  example,
}: {
  origin: string
  publicId: string
  mode: EmbedCaptureMode
  selector: string
  example: Record<string, string | number>
}) {
  const t = useTranslations('Forms.embed.platforms')
  const [platform, setPlatform] = useState<EmbedPlatform>('html')
  return (
    <div className="space-y-3">
      <SegmentedControl
        aria-label={t('label')}
        size="sm"
        value={platform}
        onValueChange={setPlatform}
        options={EMBED_PLATFORMS.map((p) => ({ value: p, label: t(`names.${p}`) }))}
      />
      <p className="text-xs text-muted-foreground">{t(`where.${platform}`)}</p>
      <CodeBlock label={t('snippet')} code={platformSnippet(platform, origin, publicId, mode, selector, example)} />
      {mode === 'manual' ? <p className="text-xs text-muted-foreground">{t('multiStep')}</p> : null}
    </div>
  )
}

// ── Live status ─────────────────────────────────────────────────────────

export interface EmbedStatus {
  detected: { at: string; origin: string | null } | null
  lastRejected: { at: string; reason: string | null } | null
  last: { via: 'script' | 'webhook'; at: string; site: string | null; spam: boolean; spam_reason: string | null; test: boolean } | null
  fields: DetectedField[]
  failures: { id: string; reference: string | null; error: string | null; gaveUp: boolean; at: string }[]
  quota: { used: number; limit: number }
  events: { action: string; actor_id: string | null; details: { keys?: string[]; target?: 'public_id' | 'secret' } | null; created_at: string }[]
  /** Admins only (empty for others). */
  rejections: { at: string; method: string; reason: string; origin: string | null }[]
  /** Admins only (null for others). */
  webhook: { hasSecret: boolean; createdAt: string | null } | null
}

async function fetchStatus(formId: string): Promise<EmbedStatus | null> {
  const res = await fetch(`/api/forms/${formId}/embed`, { cache: 'no-store' })
  if (!res.ok) return null
  return ((await res.json().catch(() => null)) as EmbedStatus | null) ?? null
}

/** The form's live status, refreshed every 15 seconds; `refresh` asks again now. */
export function useEmbedStatus(formId: string | null): { status: EmbedStatus | null; refresh: () => void } {
  const [status, setStatus] = useState<EmbedStatus | null>(null)
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    if (!formId) return
    let live = true
    const tick = () => {
      fetchStatus(formId).then(
        (v) => {
          if (live && v) setStatus(v)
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
  }, [formId, nonce])
  return { status, refresh: () => setNonce((n) => n + 1) }
}

/** "Script detected on … · Last submission …" (for a webhook: whether a secret is set). */
export function InstallStatus({ status, connection = 'script' }: { status: EmbedStatus | null; connection?: EmbedConnection }) {
  const t = useTranslations('Forms.embed')
  const format = useFormatter()
  const now = useNow({ updateInterval: 15_000 })
  const when = (at: string) => format.relativeTime(new Date(at), now)
  const detected = status?.detected
  const last = status?.last
  return (
    <div className="space-y-1.5 text-sm" role="status" aria-live="polite">
      {connection === 'webhook' ? (
        status?.webhook ? (
          <p className="flex items-center gap-2">
            <Server className={status.webhook.hasSecret ? 'size-4 text-status-good-text' : 'size-4 text-muted-foreground'} aria-hidden />
            {t(status.webhook.hasSecret ? 'webhookReady' : 'webhookNoSecret')}
          </p>
        ) : null
      ) : (
        <p className="flex items-center gap-2">
          <Radio className={detected ? 'size-4 text-status-good-text' : 'size-4 text-muted-foreground'} aria-hidden />
          {detected ? t('detected', { site: detected.origin ?? t('unknownSite'), when: when(detected.at) }) : t('notDetected')}
        </p>
      )}
      <p className="flex items-center gap-2 text-muted-foreground">
        <span className="size-4" aria-hidden />
        {last
          ? last.via === 'webhook' && !last.spam && !last.test
            ? t('lastReceivedWebhook', { when: when(last.at) })
            : t(last.spam ? 'lastReceivedSpam' : last.test ? 'lastReceivedTest' : 'lastReceived', {
                when: when(last.at),
                site: last.site ?? t('unknownSite'),
              })
          : t('nothingYet')}
      </p>
    </div>
  )
}

export async function postJson(url: string, body?: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = ((await res.json().catch(() => ({}))) ?? {}) as Record<string, unknown>
  return { ok: res.ok, data }
}

export function errorText(data: Record<string, unknown>, fallback: string): string {
  return typeof data.error === 'string' && data.error ? data.error : fallback
}
