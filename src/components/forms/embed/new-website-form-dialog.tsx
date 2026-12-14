'use client'

import { useEffect, useId, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { ArrowLeft, ArrowRight, Globe, Loader2, Send } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { CrmSettings } from '@/components/forms/editor/settings-tab'
import type { EditorOptions } from '@/components/forms/editor/form-editor'
import { appOrigin } from '@/components/forms/form-status'
import { defaultSettings, EMBED_PRESETS, type EmbedPreset, type FormSettings } from '@/lib/forms/schema'
import { PRESET_EXAMPLES } from '@/lib/forms/website-embed'
import { CaptureModePicker, errorText, InstallStatus, OriginsEditor, PlatformSnippets, postJson, useEmbedStatus } from './embed-parts'
import { ConnectionPicker, makeWebhookSecret, WebhookPanel } from './webhook-parts'

/** The browser script asks how to find the form; a server webhook has nothing to find. */
const SCRIPT_STEPS = ['basics', 'connection', 'crm', 'capture', 'install'] as const
const WEBHOOK_STEPS = ['basics', 'connection', 'crm', 'install'] as const
type Step = (typeof SCRIPT_STEPS)[number]

const RETENTION_DAYS = [30, 90, 180, 365, 730]

const selectClass =
  'h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

const EMPTY_OPTIONS: EditorOptions = { customFields: [], tags: [], members: [], pipelines: [] }

/** A website form's starting settings: no captcha (most sites have none); a quote form opens deals with its estimate as the value. */
function initialSettings(preset: EmbedPreset): FormSettings {
  return {
    ...defaultSettings(),
    require_captcha: false,
    embed_preset: preset,
    ...(preset === 'quote' ? { create_deal: true, deal_value_field: 'estimate_total' } : {}),
  }
}

async function fetchOptions(): Promise<EditorOptions> {
  const res = await fetch('/api/forms/options', { cache: 'no-store' })
  if (!res.ok) return EMPTY_OPTIONS
  return ((await res.json().catch(() => null)) as EditorOptions | null) ?? EMPTY_OPTIONS
}

/**
 * "New website form": a guided setup for a form that lives on the
 * business's own website. Name and kind; how the data is sent (the
 * browser script, with the sites it may come from, or a server webhook);
 * what each submission does in the CRM; how the script finds the form;
 * then (once created) the snippet for the site's platform, or the
 * webhook URL, its secret (shown once) and sample code; a test
 * submission and a live check.
 */
export function NewWebsiteFormDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: () => void
}) {
  const t = useTranslations('Forms.embed.new')
  const router = useRouter()
  const ids = { name: useId(), preset: useId(), captcha: useId(), consent: useId(), retention: useId() }
  const [step, setStep] = useState<Step>('basics')
  const [name, setName] = useState('')
  const [settings, setSettings] = useState<FormSettings>(() => initialSettings('other'))
  const [options, setOptions] = useState<EditorOptions>(EMPTY_OPTIONS)
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState<{ id: string; publicId: string } | null>(null)
  const [secret, setSecret] = useState<string | null>(null)
  const { status, refresh } = useEmbedStatus(created?.id ?? null)
  const set = (patch: Partial<FormSettings>) => setSettings((s) => ({ ...s, ...patch }))

  useEffect(() => {
    if (!open) return
    let live = true
    fetchOptions().then(
      (o) => {
        if (live) setOptions(o)
      },
      () => {},
    )
    return () => {
      live = false
    }
  }, [open])

  const reset = () => {
    setStep('basics')
    setName('')
    setSettings(initialSettings('other'))
    setCreated(null)
    setSecret(null)
  }

  const close = (o: boolean) => {
    if (busy || o) return
    onOpenChange(false)
    if (created) onCreated()
    reset()
  }

  const webhook = settings.embed_connection === 'webhook'
  const STEPS: readonly Step[] = webhook ? WEBHOOK_STEPS : SCRIPT_STEPS
  const index = STEPS.indexOf(step)
  const canNext = step === 'basics' ? Boolean(name.trim()) : true
  const createsHere = STEPS[index + 1] === 'install'

  const create = () => {
    setBusy(true)
    postJson('/api/forms', { kind: 'embed', title: name.trim(), settings }).then(
      ({ ok, data }) => {
        setBusy(false)
        if (!ok || typeof data.id !== 'string' || typeof data.public_id !== 'string') return toast.error(errorText(data, t('failed')))
        const form = { id: data.id, publicId: data.public_id }
        setCreated(form)
        setStep('install')
        // A webhook form gets its secret now, shown once on the next screen.
        if (webhook) makeWebhookSecret(form.id, t('secretFailed')).then((s) => s && setSecret(s))
      },
      () => {
        setBusy(false)
        toast.error(t('failed'))
      },
    )
  }

  const sendTest = () => {
    if (!created) return
    setBusy(true)
    postJson(`/api/forms/${created.id}/embed`, { method: settings.embed_connection }).then(
      ({ ok, data }) => {
        setBusy(false)
        if (!ok) return toast.error(errorText(data, t('testFailed')))
        toast.success(t('testSent'))
        setTimeout(refresh, 1500)
      },
      () => {
        setBusy(false)
        toast.error(t('testFailed'))
      },
    )
  }

  const openForm = () => {
    if (!created) return
    const id = created.id
    onOpenChange(false)
    onCreated()
    reset()
    router.push(`/forms/${id}/edit`)
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>
            {t('stepOf', { step: index + 1, total: STEPS.length })} · {t(`steps.${step}`)}
          </DialogDescription>
        </DialogHeader>

        {step === 'basics' ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{t('description')}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={ids.name}>{t('name')}</Label>
                <Input id={ids.name} value={name} maxLength={200} placeholder={t('namePlaceholder')} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={ids.preset}>{t('preset')}</Label>
                <select
                  id={ids.preset}
                  className={selectClass}
                  value={settings.embed_preset}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...initialSettings(e.target.value as EmbedPreset),
                      allowed_origins: s.allowed_origins,
                      embed_connection: s.embed_connection,
                    }))
                  }
                >
                  {EMBED_PRESETS.map((p) => (
                    <option key={p} value={p}>
                      {t(`presets.${p}`)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        ) : null}

        {step === 'connection' ? (
          <div className="space-y-4">
            <p className="text-sm font-medium text-foreground">{t('connectionIntro')}</p>
            <ConnectionPicker value={settings.embed_connection} onChange={(v) => set({ embed_connection: v })} />
            {webhook ? (
              <p className="text-xs text-muted-foreground">{t('webhookNote')}</p>
            ) : (
              <OriginsEditor value={settings.allowed_origins} onChange={(v) => set({ allowed_origins: v })} />
            )}
          </div>
        ) : null}

        {step === 'crm' ? (
          <div className="space-y-4">
            <CrmSettings settings={settings} set={set} options={options} />
            {webhook ? null : (
              <div className="flex items-start justify-between gap-4">
                <label htmlFor={ids.captcha} className="min-w-0 text-sm">
                  <span className="block font-medium text-foreground">{t('captcha')}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{t('captchaHint')}</span>
                </label>
                <Switch id={ids.captcha} checked={settings.require_captcha} onCheckedChange={(v) => set({ require_captcha: v })} />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor={ids.consent}>{t('consentText')}</Label>
              <Textarea
                id={ids.consent}
                rows={2}
                maxLength={500}
                value={settings.consent_text}
                placeholder={t('consentPlaceholder')}
                onChange={(e) => set({ consent_text: e.target.value })}
              />
              <p className="text-xs text-muted-foreground">{t('consentHint')}</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={ids.retention}>{t('retention')}</Label>
              <select
                id={ids.retention}
                className={selectClass}
                value={settings.retention_days ?? ''}
                onChange={(e) => set({ retention_days: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="">{t('keepForever')}</option>
                {RETENTION_DAYS.map((d) => (
                  <option key={d} value={d}>
                    {t('days', { days: d })}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : null}

        {step === 'capture' ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{t('captureIntro')}</p>
            <CaptureModePicker mode={settings.embed_capture} selector={settings.embed_selector} onChange={(patch) => set(patch)} />
          </div>
        ) : null}

        {step === 'install' && created ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{t(webhook ? 'installIntroWebhook' : 'installIntro')}</p>
            {webhook ? (
              <WebhookPanel
                // Remount when the secret arrives, so it's shown once.
                key={secret ? 'secret' : 'none'}
                formId={created.id}
                publicId={created.publicId}
                webhook={status?.webhook ?? { hasSecret: false, createdAt: null }}
                canEdit
                revealed={secret}
                onChanged={refresh}
              />
            ) : (
              <PlatformSnippets
                origin={appOrigin()}
                publicId={created.publicId}
                mode={settings.embed_capture}
                selector={settings.embed_selector}
                example={PRESET_EXAMPLES[settings.embed_preset]}
              />
            )}
            <div className="space-y-3 rounded-lg border border-border p-3">
              <p className="text-sm font-medium text-foreground">{t('verify')}</p>
              <InstallStatus status={status} connection={settings.embed_connection} />
              <Button variant="outline" size="sm" onClick={sendTest} disabled={busy}>
                {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />} {t('sendTest')}
              </Button>
              <p className="text-xs text-muted-foreground">{t('testHint')}</p>
            </div>
          </div>
        ) : null}

        <DialogFooter>
          {step === 'install' ? (
            <>
              <Button variant="outline" onClick={() => close(false)}>
                {t('done')}
              </Button>
              <Button onClick={openForm}>{t('openForm')}</Button>
            </>
          ) : (
            <>
              {index > 0 ? (
                <Button variant="outline" onClick={() => setStep(STEPS[index - 1])} disabled={busy}>
                  <ArrowLeft aria-hidden /> {t('back')}
                </Button>
              ) : (
                <Button variant="outline" onClick={() => close(false)} disabled={busy}>
                  {t('cancel')}
                </Button>
              )}
              {createsHere ? (
                <Button onClick={create} disabled={busy}>
                  {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Globe aria-hidden />} {t('create')}
                </Button>
              ) : (
                <Button onClick={() => setStep(STEPS[index + 1])} disabled={!canNext}>
                  {t('next')} <ArrowRight aria-hidden />
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
