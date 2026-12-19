'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { createClient } from '@/lib/data/client';
import { fetchAllPages } from '@/lib/data/paged-query';
import { Broadcast, BroadcastRecipient, MessageTemplate, RecipientStatus } from '@/types';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  ArrowLeft,
  Loader2,
  Users,
  Send,
  CheckCheck,
  Eye,
  AlertCircle,
  MessageCircle,
  Download,
  Trash2,
  PlayCircle,
  RotateCcw,
  Calendar,
  FileText,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  getBroadcastStatus,
  getRecipientStatus,
} from '@/lib/broadcast-status';
import { isBroadcastDeliveryInFlight } from '@/lib/whatsapp/broadcast-delivery-lease';
import { useTranslations } from 'next-intl';

interface StatCardProps {
  label: string;
  value: number;
  total: number;
  icon: React.ReactNode;
  iconBg: string;
  valueClass?: string;
  highlight?: boolean;
  action?: React.ReactNode;
}

function StatCard({ label, value, total, icon, iconBg, valueClass = 'text-foreground', highlight, action }: StatCardProps) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <div
      className={cn(
        'flex items-start gap-3 rounded-2xl border bg-card p-4 shadow-card transition-all',
        highlight ? 'border-status-critical/45 bg-status-critical-bg/30' : 'border-border hover:border-primary-soft-2',
      )}
    >
      <div className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl', iconBg)}>
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
        <div className="mt-0.5 flex items-baseline gap-1.5">
          <p className={cn('text-2xl font-bold tabular-nums leading-tight', valueClass)}>{value.toLocaleString()}</p>
          <span className="text-2xs font-medium text-muted-foreground tabular-nums">{pct}%</span>
        </div>
        {action ? <div className="mt-1">{action}</div> : null}
      </div>
    </div>
  );
}

interface FunnelStep {
  label: string;
  value: number;
  color: string;
}

/**
 * Pure-CSS funnel chart: decreasing-width rounded-sm bars.
 * Width is relative to the largest step (typically Sent) so we
 * always render a full bar at the top and proportional tails.
 */
function FunnelChart({ steps }: { steps: FunnelStep[] }) {
  const t = useTranslations('Broadcasts.detail');
  const max = Math.max(...steps.map((s) => s.value), 1);
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
      <h3 className="mb-4 text-sm font-medium text-foreground">{t('funnel')}</h3>
      <div className="space-y-2">
        {steps.map((step) => {
          const pctOfMax = Math.max(5, Math.round((step.value / max) * 100));
          const pctOfSent =
            steps[0].value > 0
              ? Math.round((step.value / steps[0].value) * 100)
              : 0;
          return (
            <div key={step.label} className="flex items-center gap-3">
              <span className="w-20 shrink-0 text-xs text-muted-foreground">
                {step.label}
              </span>
              {/* Slim bar; the numbers sit beside it on the card surface
                  (inside a coloured bar they lost contrast). */}
              <div className="relative h-2.5 flex-1 rounded-full bg-muted">
                <div
                  className={`h-2.5 rounded-full ${step.color} transition-[width] duration-150`}
                  style={{ width: `${pctOfMax}%` }}
                />
              </div>
              <span className="w-24 shrink-0 text-right text-xs font-medium text-foreground tabular-nums">
                {step.value.toLocaleString()}
                <span className="ml-1.5 text-muted-foreground">({pctOfSent}%)</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const RECIPIENT_STATUSES: readonly RecipientStatus[] = [
  'pending',
  'sent',
  'delivered',
  'read',
  'replied',
  'failed',
];

/**
 * CSV export helper — RFC 4180 quoting. Quote every field so
 * commas/newlines/quotes round-trip cleanly.
 */
function toCsv(rows: string[][]): string {
  const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
  return rows.map((r) => r.map(escape).join(',')).join('\n');
}

function downloadBlob(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function BroadcastDetailPage() {
  const params = useParams();
  const router = useRouter();
  const t = useTranslations('Broadcasts.detail');
  const tStatus = useTranslations('Broadcasts.status');
  const broadcastId = params.id as string;

  const [broadcast, setBroadcast] = useState<Broadcast | null>(null);
  const [templatePreview, setTemplatePreview] = useState<MessageTemplate | null>(null);
  const [recipients, setRecipients] = useState<BroadcastRecipient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<RecipientStatus | 'all'>(
    'all',
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deliveryInFlight, setDeliveryInFlight] = useState(false);
  const [resumingScope, setResumingScope] = useState<
    'pending' | 'failed' | null
  >(null);

  const fetchData = useCallback(async () => {
    try {
      const db = createClient();

      const { data: bc, error: bcError } = await db
        .from('broadcasts')
        .select('*')
        .eq('id', broadcastId)
        .single();

      if (bcError) throw bcError;
      setBroadcast(bc);
      setDeliveryInFlight(await isBroadcastDeliveryInFlight(db, broadcastId));

      if (bc?.template_name) {
        const { data: tpl } = await db
          .from('message_templates')
          .select('*')
          .eq('name', bc.template_name)
          .limit(1)
          .maybeSingle();
        if (tpl) setTemplatePreview(tpl as MessageTemplate);
      }

      const recs = await fetchAllPages<BroadcastRecipient>((from, to) =>
        db
          .from('broadcast_recipients')
          .select('*, contact:contacts(*)')
          .eq('broadcast_id', broadcastId)
          .order('created_at', { ascending: false })
          .order('id')
          .range(from, to),
      );
      setRecipients(recs);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('notFound'));
    } finally {
      setLoading(false);
    }
  }, [broadcastId, t]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const filteredRecipients = useMemo(
    () =>
      statusFilter === 'all'
        ? recipients
        : recipients.filter((r) => r.status === statusFilter),
    [recipients, statusFilter],
  );

  function handleExport() {
    if (!broadcast) return;
    const header = [
      t('table.contact'),
      t('table.phone'),
      t('table.status'),
      t('table.sent'),
      t('table.delivered'),
      t('table.read'),
      t('table.error'),
    ];
    const rows = recipients.map((r) => [
      r.contact?.name ?? '',
      r.contact?.phone ?? '',
      r.status,
      r.sent_at ?? '',
      r.delivered_at ?? '',
      r.read_at ?? '',
      r.error_message ?? '',
    ]);
    const csv = toCsv([header, ...rows]);
    const safeName = broadcast.name.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase();
    downloadBlob(`broadcast-${safeName}-${broadcastId.slice(0, 8)}.csv`, csv);
  }

  /**
   * Hand the leftovers to the server (issue #472).
   *
   * The wizard's send loop lives in the tab that started the campaign,
   * so navigating away strands the rest as 'pending' with the broadcast
   * stuck 'sending'. This is the recovery, and the same call retries
   * failed recipients.
   */
  async function handleResume(scope: 'pending' | 'failed') {
    setResumingScope(scope);
    try {
      const res = await fetch(`/api/whatsapp/broadcast/${broadcastId}/resume`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope }),
      });
      const payload = await res.json().catch(() => ({}));

      if (!res.ok) {
        toast.error(
          t('toastResumeFailed', {
            error: payload?.error || `HTTP ${res.status}`,
          }),
        );
        return;
      }

      toast.success(
        payload.remaining > 0
          ? t('toastResumeStartedCapped', {
              count: payload.resuming,
              remaining: payload.remaining,
            })
          : t('toastResumeStarted', { count: payload.resuming }),
      );
      // Delivery runs server-side after the 202, so the counts here are
      // a snapshot — reload to pick up the first of it.
      await fetchData();
    } catch (err) {
      toast.error(
        t('toastResumeFailed', {
          error: err instanceof Error ? err.message : t('unknownError'),
        }),
      );
    } finally {
      setResumingScope(null);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    const db = createClient();
    // broadcast_recipients cascades on broadcasts.id (migration 001), so a
    // single delete is sufficient — the aggregate trigger in migration 003
    // is defined on broadcast_recipients but fires only on its own row
    // changes, not on a cascaded drop of the parent row.
    const { error: delErr } = await db
      .from('broadcasts')
      .delete()
      .eq('id', broadcastId);
    setDeleting(false);
    if (delErr) {
      toast.error(t('toastFailedDelete', { error: delErr.message }));
      return;
    }
    toast.success(t('toastDeleted'));
    router.push('/broadcasts');
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="size-6 animate-spin text-link" />
      </div>
    );
  }

  if (error || !broadcast) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-2">
        <p className="text-sm text-status-critical-text">{error ?? t('notFound')}</p>
        <Button variant="outline" onClick={() => router.push('/broadcasts')}>
          {t('backToBroadcasts')}
        </Button>
      </div>
    );
  }

  const status = getBroadcastStatus(broadcast.status);

  const pendingCount = recipients.filter((r) => r.status === 'pending').length;
  const retryableCount = recipients.filter((r) => r.status === 'failed').length;
  // A campaign whose tab went away sits in 'sending' with recipients
  // still pending and nothing left to move them. Name that state rather
  // than leaving a permanently pulsing "sending" badge.
  const isStalled = broadcast.status === 'sending' && pendingCount > 0;

  const funnelSteps: FunnelStep[] = [
    { label: t('stats.sent'), value: broadcast.sent_count, color: 'bg-primary' },
    { label: t('stats.delivered'), value: broadcast.delivered_count, color: 'bg-teal-500' },
    { label: t('stats.read'), value: broadcast.read_count, color: 'bg-blue-500' },
    { label: t('stats.replied'), value: broadcast.replied_count, color: 'bg-indigo-500' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-4">
          <Button
            variant="outline"
            size="icon"
            onClick={() => router.push('/broadcasts')}
          >
            <ArrowLeft className="size-4" />
          </Button>
          <div>
            <div className="flex items-center gap-3">
              <h2 className="text-2xl font-semibold text-foreground">{broadcast.name}</h2>
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${status.classes}`}
              >
                {tStatus(status.label)}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-3 text-sm text-muted-foreground">
              <span>{t('template', { name: broadcast.template_name })}</span>
              <span>-</span>
              <span>
                {t('createdAt', { date: new Date(broadcast.created_at).toLocaleDateString() })}
              </span>
            </div>
          </div>
        </div>

        {/* Delete — inline-confirm pattern matches the pipeline-settings
            "Delete Pipeline" flow. Mid-send broadcasts can't be deleted
            because orphaning in-flight Meta messages would leave the
            funnel inconsistent. */}
        {confirmDelete ? (
          <div className="flex items-center gap-2 rounded-md border border-status-critical/30 bg-status-critical-bg px-3 py-1.5 text-sm">
            <span className="text-status-critical-text">{t('deletePrompt')}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setConfirmDelete(false)}
              disabled={deleting}
              className="h-7"
            >
              {t('cancel')}
            </Button>
            <Button
              size="sm"
              onClick={handleDelete}
              disabled={deleting}
              className="h-7 bg-status-critical text-white hover:bg-destructive-solid/90"
            >
              {deleting ? t('deleting') : t('confirm')}
            </Button>
          </div>
        ) : (
          <Button
            variant="outline"
            size="sm"
            disabled={broadcast.status === 'sending'}
            onClick={() => setConfirmDelete(true)}
            title={
              broadcast.status === 'sending'
                ? t('cannotDeleteSending')
                : t('deleteHover')
            }
            className="border-status-critical/30 text-status-critical-text hover:bg-status-critical-bg disabled:opacity-40"
          >
            <Trash2 className="size-4" />
            {t('delete')}
          </Button>
        )}
      </div>

      {/* Resume / retry (issue #472). Only rendered when there is
          actually something outstanding. */}
      {!deliveryInFlight && (pendingCount > 0 || retryableCount > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
          <div className="text-sm">
            <p className="font-medium text-foreground">
              {isStalled ? t('resumeStalledTitle') : t('resumeTitle')}
            </p>
            <p className="mt-0.5 text-muted-foreground">
              {isStalled
                ? t('resumeStalledHint', { count: pendingCount })
                : t('resumeHint', { count: retryableCount })}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {pendingCount > 0 && (
              <Button
                size="sm"
                onClick={() => handleResume('pending')}
                disabled={resumingScope !== null}
              >
                {resumingScope === 'pending' ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <PlayCircle className="size-4" />
                )}
                {t('resumePending', { count: pendingCount })}
              </Button>
            )}
            {retryableCount > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleResume('failed')}
                disabled={resumingScope !== null}
              >
                {resumingScope === 'failed' ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <RotateCcw className="size-4" />
                )}
                {t('retryFailed', { count: retryableCount })}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Stats — 6 cards: Total / Sent / Delivered / Read / Replied / Failed */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label={t('stats.totalRecipients')}
          value={broadcast.total_recipients}
          total={broadcast.total_recipients}
          icon={<Users className="size-4.5" />}
          iconBg="bg-muted text-muted-foreground"
        />
        <StatCard
          label={t('stats.sent')}
          value={broadcast.sent_count}
          total={broadcast.total_recipients}
          icon={<Send className="size-4.5" />}
          iconBg="bg-status-info-bg text-status-info"
          valueClass="text-status-info"
        />
        <StatCard
          label={t('stats.delivered')}
          value={broadcast.delivered_count}
          total={broadcast.total_recipients}
          icon={<CheckCheck className="size-4.5" />}
          iconBg="bg-status-good-bg text-status-good-text"
          valueClass="text-status-good-text"
        />
        <StatCard
          label={t('stats.read')}
          value={broadcast.read_count}
          total={broadcast.total_recipients}
          icon={<Eye className="size-4.5" />}
          iconBg="bg-primary-soft text-primary-soft-foreground"
          valueClass="text-primary"
        />
        <StatCard
          label={t('stats.replied')}
          value={broadcast.replied_count}
          total={broadcast.total_recipients}
          icon={<MessageCircle className="size-4.5" />}
          iconBg="bg-primary-soft text-primary"
          valueClass="text-primary-soft-foreground"
        />
        <StatCard
          label={t('stats.failed')}
          value={broadcast.failed_count}
          total={broadcast.total_recipients}
          icon={<AlertCircle className="size-4.5" />}
          iconBg="bg-status-critical-bg text-status-critical-text"
          valueClass="text-status-critical-text"
          highlight={broadcast.failed_count > 0}
          action={
            broadcast.failed_count > 0 ? (
              <button
                type="button"
                onClick={() => setStatusFilter('failed')}
                className="text-xs font-semibold text-status-critical-text hover:underline"
              >
                {t('viewFailed')} →
              </button>
            ) : null
          }
        />
      </div>

      {/* Broadcast Details + Template Preview phone frame */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.45fr)_320px]">
        <div className="space-y-5">
          <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
            <h3 className="text-md font-semibold text-foreground">{t('detailsTitle')}</h3>
            <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-border/70 bg-muted/35 p-3.5">
                <dt className="flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <FileText className="size-3.5" aria-hidden />
                  {t('templateLabel')}
                </dt>
                <dd className="mt-1 truncate text-sm font-semibold text-foreground font-mono">
                  {broadcast.template_name}
                </dd>
              </div>
              <div className="rounded-xl border border-border/70 bg-muted/35 p-3.5">
                <dt className="flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <Users className="size-3.5" aria-hidden />
                  {t('recipientsLabel')}
                </dt>
                <dd className="mt-1 text-sm font-semibold text-foreground tabular-nums">
                  {broadcast.total_recipients.toLocaleString()}
                </dd>
              </div>
              <div className="rounded-xl border border-border/70 bg-muted/35 p-3.5 sm:col-span-2">
                <dt className="flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <Calendar className="size-3.5" aria-hidden />
                  {t('createdLabel')}
                </dt>
                <dd className="mt-1 text-sm font-medium text-foreground">
                  {new Date(broadcast.created_at).toLocaleString()}
                </dd>
              </div>
            </dl>
          </div>
          <FunnelChart steps={funnelSteps} />
        </div>

        {/* Template Preview in phone frame */}
        <div className="flex flex-col items-center gap-2.5">
          <p className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t('templatePreview')}
          </p>
          <div className="w-full max-w-[300px] rounded-[2.2rem] bg-zinc-900 p-2.5 shadow-pop">
            <div className="overflow-hidden rounded-[1.7rem] bg-chat">
              <div className="flex items-center gap-2.5 bg-primary px-4 py-3 text-primary-foreground">
                <span className="flex size-7 items-center justify-center rounded-full bg-primary-foreground/20 text-xs font-bold">
                  {broadcast.name.charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold">{broadcast.template_name}</p>
                  <p className="text-2xs opacity-80">{tStatus(status.label)}</p>
                </div>
              </div>
              <div className="min-h-[220px] space-y-2 p-3.5">
                <div className="overflow-hidden rounded-xl border border-border bg-card shadow-soft">
                  {templatePreview?.header_content ? (
                    <p className="px-3 pt-2.5 text-xs font-semibold text-foreground">
                      {templatePreview.header_content}
                    </p>
                  ) : null}
                  <p className="whitespace-pre-wrap px-3 py-2.5 text-2sm leading-relaxed text-foreground">
                    {templatePreview?.body_text ?? broadcast.template_name}
                  </p>
                  {templatePreview?.footer_text ? (
                    <p className="px-3 pb-2 text-2xs text-muted-foreground">
                      {templatePreview.footer_text}
                    </p>
                  ) : null}
                  {templatePreview?.buttons && templatePreview.buttons.length > 0 ? (
                    <div className="divide-y divide-border border-t border-border">
                      {templatePreview.buttons.slice(0, 3).map((btn, i) => (
                        <p key={i} className="py-2 text-center text-xs font-semibold text-primary">
                          {btn.text}
                        </p>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Recipients Table */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-md font-semibold text-foreground">
              {statusFilter !== 'all'
                ? t('recipientsHeader', { filtered: filteredRecipients.length, total: recipients.length })
                : t('recipientsHeaderAll', { total: recipients.length })}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!deliveryInFlight && retryableCount > 0 ? (
              <Button
                size="sm"
                onClick={() => handleResume('failed')}
                disabled={resumingScope !== null}
              >
                {resumingScope === 'failed' ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <RotateCcw className="size-4" />
                )}
                {t('retryFailed', { count: retryableCount })}
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              disabled={recipients.length === 0}
            >
              <Download className="size-4" />
              {t('exportCsv')}
            </Button>
          </div>
        </div>

        {/* Pill filter bar */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-border/70 bg-muted/25 px-5 py-3">
          {(['all', ...RECIPIENT_STATUSES] as const).map((s) => {
            const active = statusFilter === s;
            const cnt = s === 'all' ? recipients.length : recipients.filter((r) => r.status === s).length;
            const label = s === 'all' ? t('allStatuses') : tStatus(getRecipientStatus(s).label);
            return (
              <button
                key={s}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusFilter(s)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                  active
                    ? 'border-primary bg-primary-soft text-primary-soft-foreground font-semibold'
                    : 'border-border bg-card text-muted-foreground hover:border-primary-soft-2 hover:text-foreground',
                )}
              >
                <span>{label}</span>
                <span className="tabular-nums opacity-80">({cnt})</span>
              </button>
            );
          })}
        </div>

        {filteredRecipients.length === 0 ? (
          <div className="flex h-32 items-center justify-center">
            <p className="text-sm text-muted-foreground">
              {recipients.length === 0
                ? t('noRecipients')
                : t('noRecipientsFilter')}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">{t('table.contact')}</TableHead>
                  <TableHead className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">{t('table.status')}</TableHead>
                  <TableHead className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">{t('table.sent')}</TableHead>
                  <TableHead className="hidden text-2xs font-semibold uppercase tracking-wider text-muted-foreground md:table-cell">{t('table.delivered')}</TableHead>
                  <TableHead className="hidden text-2xs font-semibold uppercase tracking-wider text-muted-foreground lg:table-cell">{t('table.read')}</TableHead>
                  <TableHead className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">{t('table.error')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRecipients.map((recipient) => {
                  const rStatus = getRecipientStatus(recipient.status);
                  return (
                    <TableRow key={recipient.id}>
                      <TableCell>
                        <p className="font-semibold text-foreground">
                          {recipient.contact?.name ?? t('unknownContact')}
                        </p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {recipient.contact?.phone ?? '-'}
                        </p>
                      </TableCell>
                      <TableCell>
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${rStatus.classes}`}
                        >
                          {tStatus(rStatus.label)}
                        </span>
                      </TableCell>
                      <TableCell className="text-2sm text-muted-foreground tabular-nums">
                        {recipient.sent_at
                          ? new Date(recipient.sent_at).toLocaleString()
                          : '-'}
                      </TableCell>
                      <TableCell className="hidden text-2sm text-muted-foreground tabular-nums md:table-cell">
                        {recipient.delivered_at
                          ? new Date(recipient.delivered_at).toLocaleString()
                          : '-'}
                      </TableCell>
                      <TableCell className="hidden text-2sm text-muted-foreground tabular-nums lg:table-cell">
                        {recipient.read_at
                          ? new Date(recipient.read_at).toLocaleString()
                          : '-'}
                      </TableCell>
                      <TableCell className="max-w-xs truncate text-xs text-status-critical-text">
                        {recipient.error_message ?? '-'}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
}
