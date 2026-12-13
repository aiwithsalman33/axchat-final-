'use client'

import { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ExportDateRange, ExportFormatChoice, ExportSelect, type ExportFormat } from '@/components/export/export-fields'
import { browserTimeZone, downloadExport } from '@/lib/export/download-client'

/**
 * Forms page → "Download responses": every form's responses in one file
 * (or one form's), filtered by status, submitted dates and a search,
 * from /api/forms/export.
 */
export function ExportResponsesDialog({
  open,
  onOpenChange,
  forms,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  forms: { id: string; title: string }[]
}) {
  const t = useTranslations('Forms.exportAll')
  const tx = useTranslations('Export')
  const [formId, setFormId] = useState('')
  const [status, setStatus] = useState<'new' | 'spam' | 'all'>('new')
  const [range, setRange] = useState({ from: '', to: '' })
  const [q, setQ] = useState('')
  const [format, setFormat] = useState<ExportFormat>('xlsx')
  const [busy, setBusy] = useState(false)

  async function download() {
    setBusy(true)
    try {
      const sp = new URLSearchParams({ format, status, tz: browserTimeZone() })
      if (formId) sp.set('form', formId)
      if (range.from) sp.set('from', range.from)
      if (range.to) sp.set('to', range.to)
      if (q.trim()) sp.set('q', q.trim())
      const r = await downloadExport(`/api/forms/export?${sp.toString()}`, `responses.${format}`)
      if (r.truncated) toast.warning(tx('truncated', { count: r.rows }))
      else toast.success(t('done', { count: r.rows }))
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : tx('failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-1">
          <div className="grid gap-3 sm:grid-cols-2">
            <ExportSelect label={t('form')} value={formId} onChange={(e) => setFormId(e.target.value)}>
              <option value="">{t('allForms')}</option>
              {forms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.title}
                </option>
              ))}
            </ExportSelect>
            <ExportSelect label={t('status')} value={status} onChange={(e) => setStatus(e.target.value as 'new' | 'spam' | 'all')}>
              <option value="new">{t('statusNew')}</option>
              <option value="spam">{t('statusSpam')}</option>
              <option value="all">{t('statusAll')}</option>
            </ExportSelect>
          </div>
          <ExportDateRange from={range.from} to={range.to} onChange={setRange} fromLabel={t('submittedFrom')} toLabel={t('submittedTo')} />
          <div className="grid gap-1.5">
            <Label htmlFor="responses-export-q">{t('search')}</Label>
            <Input id="responses-export-q" value={q} maxLength={100} placeholder={t('searchPlaceholder')} onChange={(e) => setQ(e.target.value)} />
          </div>
          <ExportFormatChoice value={format} onChange={setFormat} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {tx('cancel')}
          </Button>
          <Button onClick={() => void download()} disabled={busy}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
            {busy ? tx('downloading') : tx('download')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
