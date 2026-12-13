'use client'

import { useId, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Globe, Loader2, Sparkles } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { gameOnSeed, newEmbedFormBody, type EmbedFormBody } from '@/lib/forms/embed-seed'
import { normalizeOrigin } from '@/lib/forms/website-embed'

async function createForm(body: EmbedFormBody): Promise<string> {
  const res = await fetch('/api/forms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const json = (await res.json().catch(() => ({}))) as { id?: string; error?: unknown }
  if (!res.ok || !json.id) throw new Error(typeof json.error === 'string' ? json.error : '')
  return json.id
}

async function createAll(bodies: EmbedFormBody[]): Promise<string[]> {
  const ids: string[] = []
  for (const b of bodies) ids.push(await createForm(b))
  return ids
}

/**
 * "New website form": a form that lives on the business's own website.
 * A name and (optionally) the site's address; the snippet comes next, in
 * the form's "Embed on website" tab. Also seeds GameOn's two forms.
 */
export function NewWebsiteFormDialog({
  open,
  onOpenChange,
  onSeeded,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSeeded: () => void
}) {
  const t = useTranslations('Forms.embed.new')
  const router = useRouter()
  const nameId = useId()
  const siteId = useId()
  const [name, setName] = useState('')
  const [site, setSite] = useState('')
  const [busy, setBusy] = useState<'create' | 'seed' | null>(null)

  const origin = site.trim() ? normalizeOrigin(site) : null
  const siteError = site.trim() && !origin ? t('siteInvalid') : null
  const origins = origin ? [origin] : []

  const fail = (err: unknown) => {
    toast.error(err instanceof Error && err.message ? err.message : t('failed'))
    setBusy(null)
  }

  const create = () => {
    if (!name.trim() || siteError) return
    setBusy('create')
    createForm(newEmbedFormBody(name.trim(), origins)).then((id) => {
      onOpenChange(false)
      router.push(`/forms/${id}/edit`)
    }, fail)
  }

  const seed = () => {
    if (siteError) return
    setBusy('seed')
    createAll(gameOnSeed(origins)).then(() => {
      setBusy(null)
      toast.success(t('seeded'))
      onOpenChange(false)
      onSeeded()
    }, fail)
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={nameId}>{t('name')}</Label>
            <Input id={nameId} value={name} maxLength={200} placeholder={t('namePlaceholder')} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={siteId}>{t('site')}</Label>
            <Input id={siteId} value={site} placeholder="https://www.example.com" onChange={(e) => setSite(e.target.value)} />
            {siteError ? (
              <p className="text-xs text-destructive">{siteError}</p>
            ) : (
              <p className="text-xs text-muted-foreground">{origin ? t('siteWillBe', { origin }) : t('siteHint')}</p>
            )}
          </div>
          <div className="rounded-lg border border-dashed border-border p-3">
            <p className="text-sm font-medium text-foreground">{t('seedTitle')}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{t('seedHint')}</p>
            <Button variant="outline" size="sm" className="mt-2" onClick={seed} disabled={busy !== null || Boolean(siteError)}>
              {busy === 'seed' ? <Loader2 className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />} {t('seed')}
            </Button>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy !== null}>
            {t('cancel')}
          </Button>
          <Button onClick={create} disabled={busy !== null || !name.trim() || Boolean(siteError)}>
            {busy === 'create' ? <Loader2 className="animate-spin" aria-hidden /> : <Globe aria-hidden />} {t('create')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
