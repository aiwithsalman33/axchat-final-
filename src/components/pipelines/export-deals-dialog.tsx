'use client';

import { useEffect, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ExportDateRange, ExportFormatChoice, ExportSelect, type ExportFormat } from '@/components/export/export-fields';
import { createClient } from '@/lib/data/client';
import { browserTimeZone, downloadExport } from '@/lib/export/download-client';
import type { Pipeline, PipelineStage } from '@/types';

export interface DealsExportDefaults {
  pipelineId: string;
  source: '' | 'form' | 'meta' | 'other';
  formId: string;
  q: string;
}

/**
 * "Export deals": pick the filters (pipeline, stage, status, source,
 * form, assignee, created dates, title search) and the format, then
 * download from /api/deals/export. Starts from the board's own filters.
 */
export function ExportDealsDialog({
  open,
  onOpenChange,
  pipelines,
  forms,
  defaults,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pipelines: Pipeline[];
  forms: { id: string; title: string }[];
  defaults: DealsExportDefaults;
}) {
  const t = useTranslations('Pipelines.exportDialog');
  const tx = useTranslations('Export');
  const db = createClient();

  const [pipelineId, setPipelineId] = useState(defaults.pipelineId);
  const [stageId, setStageId] = useState('');
  const [stages, setStages] = useState<PipelineStage[]>([]);
  const [status, setStatus] = useState('');
  const [source, setSource] = useState<DealsExportDefaults['source']>(defaults.source);
  const [formId, setFormId] = useState(defaults.formId);
  const [assigned, setAssigned] = useState('');
  const [members, setMembers] = useState<{ id: string; full_name: string | null }[]>([]);
  const [range, setRange] = useState({ from: '', to: '' });
  const [q, setQ] = useState(defaults.q);
  const [format, setFormat] = useState<ExportFormat>('xlsx');
  const [busy, setBusy] = useState(false);

  // Each time it opens, start again from the board's filters.
  useEffect(() => {
    if (!open) return;
    setPipelineId(defaults.pipelineId);
    setStageId('');
    setSource(defaults.source);
    setFormId(defaults.formId);
    setQ(defaults.q);
  }, [open, defaults.pipelineId, defaults.source, defaults.formId, defaults.q]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void db
      .from('profiles')
      .select('id, full_name')
      .order('full_name')
      .then(({ data }) => {
        if (!cancelled) setMembers((data ?? []) as { id: string; full_name: string | null }[]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, db]);

  useEffect(() => {
    if (!open || !pipelineId) {
      setStages([]);
      return;
    }
    let cancelled = false;
    void db
      .from('pipeline_stages')
      .select('*')
      .eq('pipeline_id', pipelineId)
      .order('position')
      .then(({ data }) => {
        if (!cancelled) setStages((data ?? []) as PipelineStage[]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, pipelineId, db]);

  async function download() {
    setBusy(true);
    try {
      const sp = new URLSearchParams({ format, tz: browserTimeZone() });
      if (pipelineId) sp.set('pipeline', pipelineId);
      if (pipelineId && stageId) sp.set('stage', stageId);
      if (status) sp.set('status', status);
      if (source) sp.set('source', source);
      if ((source === '' || source === 'form') && formId) sp.set('form', formId);
      if (assigned) sp.set('assigned', assigned);
      if (range.from) sp.set('from', range.from);
      if (range.to) sp.set('to', range.to);
      if (q.trim()) sp.set('q', q.trim());
      const r = await downloadExport(`/api/deals/export?${sp.toString()}`, `deals.${format}`);
      if (r.truncated) toast.warning(tx('truncated', { count: r.rows }));
      else toast.success(t('done', { count: r.rows }));
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : tx('failed'));
    } finally {
      setBusy(false);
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
            <ExportSelect
              label={t('pipeline')}
              value={pipelineId}
              onChange={(e) => {
                setPipelineId(e.target.value);
                setStageId('');
              }}
            >
              <option value="">{t('allPipelines')}</option>
              {pipelines.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </ExportSelect>
            <ExportSelect label={t('stage')} value={stageId} disabled={!pipelineId} onChange={(e) => setStageId(e.target.value)}>
              <option value="">{t('anyStage')}</option>
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </ExportSelect>
            <ExportSelect label={t('status')} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">{t('anyStatus')}</option>
              <option value="open">{t('statusOpen')}</option>
              <option value="won">{t('statusWon')}</option>
              <option value="lost">{t('statusLost')}</option>
            </ExportSelect>
            <ExportSelect
              label={t('source')}
              value={source}
              onChange={(e) => setSource(e.target.value as DealsExportDefaults['source'])}
            >
              <option value="">{t('anySource')}</option>
              <option value="form">{t('sourceForm')}</option>
              <option value="meta">{t('sourceMeta')}</option>
              <option value="other">{t('sourceOther')}</option>
            </ExportSelect>
            {(source === '' || source === 'form') && forms.length > 0 ? (
              <ExportSelect label={t('form')} value={formId} onChange={(e) => setFormId(e.target.value)}>
                <option value="">{t('anyForm')}</option>
                {forms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.title}
                  </option>
                ))}
              </ExportSelect>
            ) : null}
            <ExportSelect label={t('assigned')} value={assigned} onChange={(e) => setAssigned(e.target.value)}>
              <option value="">{t('anyone')}</option>
              <option value="me">{t('me')}</option>
              <option value="none">{t('unassigned')}</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name ?? m.id.slice(0, 8)}
                </option>
              ))}
            </ExportSelect>
          </div>
          <ExportDateRange from={range.from} to={range.to} onChange={setRange} fromLabel={t('createdFrom')} toLabel={t('createdTo')} />
          <div className="grid gap-1.5">
            <Label htmlFor="deals-export-q">{t('search')}</Label>
            <Input id="deals-export-q" value={q} maxLength={100} placeholder={t('searchPlaceholder')} onChange={(e) => setQ(e.target.value)} />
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
  );
}
