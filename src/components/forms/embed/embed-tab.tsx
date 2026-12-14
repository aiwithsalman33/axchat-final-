'use client'

import { useId, useState } from 'react'
import { useFormatter, useNow, useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Loader2, Pause, Play, RefreshCw, RotateCcw, Send } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { CrmSettings } from '@/components/forms/editor/settings-tab'
import type { EditorOptions } from '@/components/forms/editor/form-editor'
import type { Draft } from '@/components/forms/editor/use-form-draft'
import { appOrigin, WebsiteFormStatusBadge } from '@/components/forms/form-status'
import { useCan } from '@/hooks/use-can'
import { EMBED_PRESETS, type EmbedPreset, type FormSettings } from '@/lib/forms/schema'
import type { FormStatus } from '@/lib/forms/forms-api'
import { PRESET_EXAMPLES } from '@/lib/forms/website-embed'
import {
  CaptureModePicker,
  errorText,
  InstallStatus,
  OriginsEditor,
  PlatformSnippets,
  postJson,
  Section,
  useEmbedStatus,
  type EmbedStatus,
} from './embed-parts'
import { FieldMapping } from './field-mapping'
import { BlockedRequests, ConnectionPicker, WebhookPanel } from './webhook-parts'

type Update = (patch: Partial<Draft> | ((d: Draft) => Partial<Draft>)) => void

const selectClass =
  'h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50'

function RotateDialog({ open, onOpenChange, onConfirm, busy }: { open: boolean; onOpenChange: (o: boolean) => void; onConfirm: () => void; busy: boolean }) {
  const t = useTranslations('Forms.embed.rotate')
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {t('cancel')}
          </Button>
          <Button variant="destructive" onClick={onConfirm} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <RotateCcw aria-hidden />} {t('confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Failures({ formId, failures, onDone }: { formId: string; failures: EmbedStatus['failures']; onDone: () => void }) {
  const t = useTranslations('Forms.embed.failures')
  const format = useFormatter()
  const canRetry = useCan('send-messages')
  const [busy, setBusy] = useState(false)
  if (!failures.length) return null
  const retry = () => {
    setBusy(true)
    postJson(`/api/forms/${formId}/retry`).then(
      ({ ok, data }) => {
        setBusy(false)
        if (!ok) return toast.error(errorText(data, t('retryFailed')))
        toast.success(t('retried', { count: Number(data.retried) || 0 }))
        setTimeout(onDone, 2000)
      },
      () => {
        setBusy(false)
        toast.error(t('retryFailed'))
      },
    )
  }
  return (
    <Section
      title={t('title')}
      description={t('description')}
      action={
        canRetry ? (
          <Button variant="outline" size="sm" onClick={retry} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />} {t('retry')}
          </Button>
        ) : null
      }
    >
      <ul className="divide-y divide-border rounded-lg border border-border text-sm">
        {failures.map((f) => (
          <li key={f.id} className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2">
            <span className="font-mono text-xs">{f.reference ?? f.id.slice(0, 8)}</span>
            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{f.error}</span>
            <span className="text-xs text-muted-foreground">
              {format.dateTime(new Date(f.at), { dateStyle: 'medium', timeStyle: 'short' })}
              {f.gaveUp ? ` · ${t('gaveUp')}` : ''}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  )
}

function Activity({ events, members }: { events: EmbedStatus['events']; members: EditorOptions['members'] }) {
  const t = useTranslations('Forms.embed.activity')
  const format = useFormatter()
  const now = useNow({ updateInterval: 60_000 })
  if (!events.length) return null
  const nameOf = (id: string | null) => (id ? (members.find((m) => m.userId === id)?.name ?? t('someone')) : t('someone'))
  const known = ['create', 'edit', 'publish', 'pause', 'resume', 'rotate', 'delete', 'retry']
  const key = (e: EmbedStatus['events'][number]) =>
    e.action === 'rotate' && e.details?.target === 'secret' ? 'rotateSecret' : known.includes(e.action) ? e.action : 'edit'
  return (
    <Section title={t('title')}>
      <ul className="space-y-1.5 text-sm">
        {events.map((e, i) => (
          <li key={`${e.created_at}-${i}`} className="flex flex-wrap items-baseline justify-between gap-2">
            <span>
              {t(`actions.${key(e)}`, { who: nameOf(e.actor_id) })}
              {e.details?.keys?.length ? <span className="text-xs text-muted-foreground"> · {e.details.keys.join(', ')}</span> : null}
            </span>
            <span className="text-xs text-muted-foreground">{format.relativeTime(new Date(e.created_at), now)}</span>
          </li>
        ))}
      </ul>
    </Section>
  )
}

/**
 * The "Embed on website" tab of a website form: live status (script
 * detected or webhook secret set, last submission, pause), how the data
 * is sent (browser script or server webhook), the sites it accepts or the
 * webhook URL, secret and samples, the field mapping, blocked requests,
 * failed CRM steps, its activity log, and what each submission does in
 * the CRM. Mapping, deals, tags, assignee and pause work the same for
 * both ways.
 */
export function EmbedTab({
  formId,
  publicId,
  status: formStatus,
  draft,
  update,
  options,
  canEdit,
  onFormChange,
}: {
  formId: string
  publicId: string
  status: FormStatus
  draft: Draft
  update: Update
  options: EditorOptions
  canEdit: boolean
  /** After pause/resume or a new public id: load the form again. */
  onFormChange: () => void
}) {
  const t = useTranslations('Forms.embed')
  const s = draft.settings
  const set = (patch: Partial<FormSettings>) => update((d) => ({ settings: { ...d.settings, ...patch } }))
  const { status, refresh } = useEmbedStatus(formId)
  const [busy, setBusy] = useState<'test' | 'pause' | 'rotate' | null>(null)
  const [rotateOpen, setRotateOpen] = useState(false)
  const ids = { name: useId(), captcha: useId(), consent: useId(), preset: useId() }
  const paused = formStatus === 'closed'
  const connection = s.embed_connection

  const run = (kind: 'test' | 'pause' | 'rotate', url: string, body: unknown, success: string, failure: string, then?: () => void) => {
    setBusy(kind)
    postJson(url, body).then(
      ({ ok, data }) => {
        setBusy(null)
        if (!ok) return toast.error(errorText(data, failure))
        toast.success(success)
        then?.()
      },
      () => {
        setBusy(null)
        toast.error(failure)
      },
    )
  }

  const sendTest = () =>
    run('test', `/api/forms/${formId}/embed`, { method: connection }, t('testSent'), t('testFailed'), () => setTimeout(refresh, 1500))
  const togglePause = () =>
    run('pause', `/api/forms/${formId}/status`, { action: paused ? 'reopen' : 'close' }, t(paused ? 'resumed' : 'paused'), t('statusFailed'), onFormChange)
  const rotate = () =>
    run('rotate', `/api/forms/${formId}/rotate`, undefined, t('rotate.done'), t('rotate.failed'), () => {
      setRotateOpen(false)
      onFormChange()
      refresh()
    })

  const fields = status?.fields ?? []
  const valueFields = fields.length
    ? [
        ...fields.map((f) => ({ id: f.key, label: f.label === f.key ? f.key : `${f.label} (${f.key})` })),
        ...(s.deal_value_field && !fields.some((f) => f.key === s.deal_value_field) ? [{ id: s.deal_value_field, label: s.deal_value_field }] : []),
      ]
    : undefined

  const rotateButton = canEdit ? (
    <Button variant="ghost" size="sm" onClick={() => setRotateOpen(true)} disabled={busy !== null}>
      <RotateCcw aria-hidden /> {t('rotate.button')}
    </Button>
  ) : null

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Section
        title={t('statusTitle')}
        action={
          <WebsiteFormStatusBadge
            status={formStatus}
            connection={connection}
            lastSeenAt={status?.detected?.at}
            lastResponseAt={status?.last?.at}
            lastRejectedAt={status?.lastRejected?.at}
            lastRejectedReason={status?.lastRejected?.reason}
          />
        }
      >
        <InstallStatus status={status} connection={connection} />
        {paused ? <p className="rounded-lg bg-status-warning-bg px-3 py-2 text-xs text-status-warning">{t('pausedNote')}</p> : null}
        {status ? (
          <p className="text-xs text-muted-foreground">
            {t('quota', { used: status.quota.used, limit: status.quota.limit })}
          </p>
        ) : null}
        {canEdit ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={sendTest} disabled={busy !== null || paused}>
              {busy === 'test' ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />} {t('sendTest')}
            </Button>
            <Button variant="outline" onClick={togglePause} disabled={busy !== null}>
              {busy === 'pause' ? <Loader2 className="animate-spin" aria-hidden /> : paused ? <Play aria-hidden /> : <Pause aria-hidden />}{' '}
              {t(paused ? 'resume' : 'pause')}
            </Button>
          </div>
        ) : null}
        {canEdit ? <p className="text-xs text-muted-foreground">{t('testHint')}</p> : null}
      </Section>

      <Section title={t('connection.label')} description={t('connection.description')}>
        <ConnectionPicker value={connection} onChange={(v) => set({ embed_connection: v })} disabled={!canEdit} />
      </Section>

      {canEdit && status?.rejections.length ? (
        <Section title={t('blocked.title')} description={t('blocked.description')}>
          <BlockedRequests
            rejections={status.rejections}
            allowed={s.allowed_origins}
            onAddOrigin={(o) => !s.allowed_origins.includes(o) && set({ allowed_origins: [...s.allowed_origins, o] })}
          />
        </Section>
      ) : null}

      <Section title={t('siteTitle')}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={ids.name}>{t('name')}</Label>
            <Input id={ids.name} value={draft.title} maxLength={200} disabled={!canEdit} onChange={(e) => update({ title: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={ids.preset}>{t('preset')}</Label>
            <select
              id={ids.preset}
              className={selectClass}
              value={s.embed_preset}
              disabled={!canEdit}
              onChange={(e) => set({ embed_preset: e.target.value as EmbedPreset })}
            >
              {EMBED_PRESETS.map((p) => (
                <option key={p} value={p}>
                  {t(`presets.${p}`)}
                </option>
              ))}
            </select>
          </div>
        </div>
        {connection === 'script' ? (
          <>
            {canEdit ? (
              <OriginsEditor value={s.allowed_origins} onChange={(v) => set({ allowed_origins: v })} />
            ) : (
              <p className="text-sm text-muted-foreground">{s.allowed_origins.join(', ') || t('originsEmpty')}</p>
            )}
            <div className="flex items-start justify-between gap-4">
              <label htmlFor={ids.captcha} className="min-w-0 text-sm">
                <span className="block font-medium text-foreground">{t('captcha')}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{t('captchaHint')}</span>
              </label>
              <Switch id={ids.captcha} checked={s.require_captcha} disabled={!canEdit} onCheckedChange={(v) => set({ require_captcha: v })} />
            </div>
          </>
        ) : null}
        <div className="space-y-1.5">
          <Label htmlFor={ids.consent}>{t('consentText')}</Label>
          <Textarea
            id={ids.consent}
            rows={2}
            maxLength={500}
            value={s.consent_text}
            disabled={!canEdit}
            placeholder={t('consentPlaceholder')}
            onChange={(e) => set({ consent_text: e.target.value })}
          />
          <p className="text-xs text-muted-foreground">{t('consentHint')}</p>
        </div>
      </Section>

      {connection === 'webhook' ? (
        <Section title={t('webhook.title')} description={t('webhook.description')} action={rotateButton}>
          <WebhookPanel formId={formId} publicId={publicId} webhook={status?.webhook} canEdit={canEdit} onChanged={refresh} />
        </Section>
      ) : (
        <Section title={t('installTitle')} description={t('installDescription')} action={rotateButton}>
          <CaptureModePicker
            mode={s.embed_capture}
            selector={s.embed_selector}
            disabled={!canEdit}
            onChange={(patch) => set(patch)}
          />
          <PlatformSnippets
            origin={appOrigin()}
            publicId={publicId}
            mode={s.embed_capture}
            selector={s.embed_selector}
            example={PRESET_EXAMPLES[s.embed_preset]}
          />
        </Section>
      )}

      <Section title={t('mapping.title')} description={t('mapping.description')}>
        <FieldMapping
          fields={fields}
          mapping={s.embed_mapping}
          onChange={(embed_mapping) => set({ embed_mapping })}
          customFields={options.customFields}
          canEdit={canEdit}
        />
      </Section>

      {status ? <Failures formId={formId} failures={status.failures} onDone={refresh} /> : null}

      {canEdit ? <CrmSettings settings={s} set={set} options={options} valueFields={valueFields} /> : null}

      {canEdit && status ? <Activity events={status.events} members={options.members} /> : null}

      <RotateDialog open={rotateOpen} onOpenChange={setRotateOpen} onConfirm={rotate} busy={busy === 'rotate'} />
    </div>
  )
}
