'use client'

import { useState } from 'react'
import { useFormatter, useNow, useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Radio } from '@base-ui/react/radio'
import { RadioGroup } from '@base-ui/react/radio-group'
import { Code, Globe, KeyRound, Loader2, Plus, RotateCcw, Server, ShieldAlert } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { appOrigin, useRejectionLabel } from '@/components/forms/form-status'
import { cn } from '@/lib/utils'
import { EMBED_CONNECTIONS, type EmbedConnection } from '@/lib/forms/schema'
import { isAllowedOrigin } from '@/lib/forms/website-embed'
import { REJECTION_REASONS } from '@/lib/forms/rejection-reasons'
import { WEBHOOK_SAMPLES, webhookSample, webhookUrl, type WebhookSample } from '@/lib/forms/webhook-samples'
import { CodeBlock, errorText, postJson, type EmbedStatus } from './embed-parts'

const CONNECTION_ICON = { script: Globe, webhook: Server } as const

/** "How will the data be sent?": the browser script or a server webhook. */
export function ConnectionPicker({ value, onChange, disabled }: { value: EmbedConnection; onChange: (v: EmbedConnection) => void; disabled?: boolean }) {
  const t = useTranslations('Forms.embed.connection')
  return (
    <RadioGroup
      value={value}
      onValueChange={(v) => !disabled && onChange(v as EmbedConnection)}
      aria-label={t('label')}
      className="grid gap-3 sm:grid-cols-2"
    >
      {EMBED_CONNECTIONS.map((c) => {
        const Icon = CONNECTION_ICON[c]
        return (
          <Radio.Root
            key={c}
            value={c}
            disabled={disabled}
            className={cn(
              'flex flex-col items-start gap-1.5 rounded-lg border border-border bg-card p-4 text-left outline-none transition-colors',
              'hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-60',
              'data-checked:border-primary/50 data-checked:bg-primary-soft',
            )}
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Icon className="size-4" aria-hidden /> {t(`${c}.title`)}
            </span>
            <span className="text-xs text-muted-foreground">{t(`${c}.body`)}</span>
          </Radio.Root>
        )
      })}
    </RadioGroup>
  )
}

function ReplaceSecretDialog({ open, onOpenChange, onConfirm, busy }: { open: boolean; onOpenChange: (o: boolean) => void; onConfirm: () => void; busy: boolean }) {
  const t = useTranslations('Forms.embed.webhook')
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('rotateTitle')}</DialogTitle>
          <DialogDescription>{t('rotateDescription')}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {t('rotateCancel')}
          </Button>
          <Button variant="destructive" onClick={onConfirm} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <RotateCcw aria-hidden />} {t('rotateConfirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Ask the server for a new secret; resolves to it, or null (a toast says why). */
export function makeWebhookSecret(formId: string, failure: string): Promise<string | null> {
  return postJson(`/api/forms/${formId}/webhook-secret`).then(
    ({ ok, data }) => {
      if (ok && typeof data.secret === 'string') return data.secret
      toast.error(errorText(data, failure))
      return null
    },
    () => {
      toast.error(failure)
      return null
    },
  )
}

/**
 * The webhook URL, the secret (shown once, right after it is made; only
 * its hash is kept) with "Make secret" / "Rotate secret", and sample code
 * with the real URL and a placeholder secret.
 */
export function WebhookPanel({
  formId,
  publicId,
  webhook,
  canEdit,
  revealed: initialRevealed = null,
  onChanged,
}: {
  formId: string
  publicId: string
  /** null: not an admin (the secret's state isn't shown). */
  webhook: EmbedStatus['webhook'] | undefined
  canEdit: boolean
  /** A secret made a moment ago (the wizard), shown once. */
  revealed?: string | null
  onChanged?: () => void
}) {
  const t = useTranslations('Forms.embed.webhook')
  const format = useFormatter()
  const now = useNow({ updateInterval: 60_000 })
  const [revealed, setRevealed] = useState<string | null>(initialRevealed)
  const [busy, setBusy] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [sample, setSample] = useState<WebhookSample>('curl')
  const url = webhookUrl(appOrigin(), publicId)
  const hasSecret = Boolean(revealed) || Boolean(webhook?.hasSecret)

  const make = () => {
    setBusy(true)
    makeWebhookSecret(formId, t('failed')).then((secret) => {
      setBusy(false)
      setConfirmOpen(false)
      if (!secret) return
      setRevealed(secret)
      toast.success(t('created'))
      onChanged?.()
    })
  }

  return (
    <div className="space-y-4">
      <CodeBlock label={t('url')} code={url} />

      {canEdit && webhook !== null ? (
        <div className="space-y-2 rounded-lg border border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-sm font-medium text-foreground">
              <KeyRound className="size-4 text-muted-foreground" aria-hidden /> {t('secret')}
            </span>
            <Button variant="outline" size="sm" onClick={() => (hasSecret ? setConfirmOpen(true) : make())} disabled={busy}>
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : hasSecret ? <RotateCcw aria-hidden /> : <Plus aria-hidden />}{' '}
              {t(hasSecret ? 'rotate' : 'create')}
            </Button>
          </div>
          {revealed ? (
            <div className="space-y-2">
              <p className="rounded-lg bg-status-warning-bg px-3 py-2 text-xs text-status-warning">{t('shownOnce')}</p>
              <CodeBlock label={t('secretLabel')} code={revealed} />
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              {webhook?.hasSecret && webhook.createdAt
                ? t('secretSet', { when: format.relativeTime(new Date(webhook.createdAt), now) })
                : t('secretNone')}
            </p>
          )}
        </div>
      ) : null}

      <div className="space-y-3">
        <span className="flex items-center gap-2 text-sm font-medium text-foreground">
          <Code className="size-4 text-muted-foreground" aria-hidden /> {t('samplesLabel')}
        </span>
        <SegmentedControl
          aria-label={t('samplesLabel')}
          size="sm"
          value={sample}
          onValueChange={setSample}
          options={WEBHOOK_SAMPLES.map((s) => ({ value: s, label: t(`samples.${s}`) }))}
        />
        <p className="text-xs text-muted-foreground">{t(`sampleHints.${sample}`)}</p>
        <CodeBlock label={t(`samples.${sample}`)} code={webhookSample(sample, url)} />
        <p className="text-xs text-muted-foreground">{t('placeholderNote')}</p>
        <p className="text-xs text-muted-foreground">{t('replies')}</p>
      </div>

      <ReplaceSecretDialog open={confirmOpen} onOpenChange={setConfirmOpen} onConfirm={make} busy={busy} />
    </div>
  )
}

/**
 * "Blocked requests": what this form refused lately and how to fix each.
 * A refused site can be added to the allowed list in one click.
 */
export function BlockedRequests({
  rejections,
  allowed,
  onAddOrigin,
}: {
  rejections: EmbedStatus['rejections']
  allowed: readonly string[]
  onAddOrigin?: (origin: string) => void
}) {
  const t = useTranslations('Forms.embed.blocked')
  const format = useFormatter()
  const now = useNow({ updateInterval: 60_000 })
  const label = useRejectionLabel()
  if (!rejections.length) return null
  // One fix per reason (and per site for a refused website), newest first.
  const seen = new Set<string>()
  const fixes = rejections.filter((r) => {
    const key = `${r.reason}|${r.reason === 'origin_not_allowed' ? (r.origin ?? '') : ''}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {fixes.map((r) => (
          <li key={`${r.reason}-${r.origin ?? ''}`} className="rounded-lg border border-border px-3 py-2 text-sm">
            <p className="flex flex-wrap items-center gap-2 font-medium text-foreground">
              <ShieldAlert className="size-4 text-status-warning" aria-hidden /> {label(r.reason)}
              {r.origin ? <span className="font-mono text-xs font-normal text-muted-foreground">{r.origin}</span> : null}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{t(`fixes.${(REJECTION_REASONS as readonly string[]).includes(r.reason) ? r.reason : 'invalid_body'}`)}</p>
            {r.reason === 'origin_not_allowed' && r.origin && onAddOrigin && !isAllowedOrigin(r.origin, allowed) ? (
              <Button variant="outline" size="sm" className="mt-2" onClick={() => onAddOrigin(r.origin!)}>
                <Plus aria-hidden /> {t('addOrigin', { origin: r.origin })}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <details className="text-xs">
        <summary className="cursor-pointer text-muted-foreground">{t('all', { count: rejections.length })}</summary>
        <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
          {rejections.map((r, i) => (
            <li key={`${r.at}-${i}`} className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-1.5">
              <span>
                {label(r.reason)} · {t(`via.${r.method === 'webhook' ? 'webhook' : 'script'}`)}
                {r.origin ? <span className="font-mono text-muted-foreground"> · {r.origin}</span> : null}
              </span>
              <span className="text-muted-foreground">{format.relativeTime(new Date(r.at), now)}</span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  )
}
