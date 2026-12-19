'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { createClient } from '@/lib/data/client';
import { fetchAllPages } from '@/lib/data/paged-query';
import { Broadcast, BroadcastRecipient, MessageTemplate, RecipientStatus } from '@/types';
import { cn } from '@/lib/utils';
import { Button, buttonVariants } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FilterPills } from '@/components/ui/filter-pills';
import { StatusPill } from '@/components/ui/status-pill';
import { PageHeader } from '@/components/layout/page-header';
import { PhonePreview } from '@/components/templates/phone-preview';
import { useAuth } from '@/hooks/use-auth';
import { useCan } from '@/hooks/use-can';
import { useDayFormat } from '@/hooks/use-day-format';
import { useWhatsAppNumber } from '@/hooks/use-whatsapp-number';
import { campaignTimes } from '@/lib/broadcast-repeat';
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
  CalendarClock,
  CheckCheck,
  CircleCheck,
  Download,
  Eye,
  FileText,
  Loader2,
  MessageCircle,
  Phone,
  PlayCircle,
  Repeat,
  RotateCw,
  Send,
  Trash2,
  TriangleAlert,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  displayStatus,
  getBroadcastStatus,
  getRecipientStatus,
} from '@/lib/broadcast-status';
import { isBroadcastDeliveryInFlight } from '@/lib/whatsapp/broadcast-delivery-lease';
import { useFormatter, useTranslations } from 'next-intl';

const CARD = 'rounded-2xl border border-border bg-card shadow-card';
const HEAD = 'h-11 px-5 text-xs font-semibold tracking-wider whitespace-nowrap text-muted-foreground uppercase';
const CELL = 'px-5 py-3.5';

/** One figure: a tinted icon square, its name and the number in the same colour. */
function StatCard({
  label,
  value,
  icon: Icon,
  tint,
  valueClass = 'text-foreground',
  className,
  action,
}: {
  label: string;
  value: number;
  icon: LucideIcon;
  tint: string;
  valueClass?: string;
  className?: string;
  action?: ReactNode;
}) {
  return (
    <div className={cn(CARD, 'flex min-h-32 items-center gap-4 p-5', className)}>
      <span className={cn('flex size-13 shrink-0 items-center justify-center rounded-xl', tint)}>
        <Icon className="size-6" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold tracking-wider text-muted-foreground uppercase">{label}</p>
        <p className={cn('text-[1.875rem] leading-10 font-bold tabular-nums', valueClass)}>{value.toLocaleString()}</p>
        {action}
      </div>
    </div>
  );
}

/** "Campaign started" / "Campaign completed". */
function MomentCard({
  label,
  value,
  note,
  icon: Icon,
  tint,
}: {
  label: string;
  value: string;
  note?: string;
  icon: LucideIcon;
  tint: string;
}) {
  return (
    <div className={cn(CARD, 'flex items-center gap-4 px-5 py-6')}>
      <span className={cn('flex size-12 shrink-0 items-center justify-center rounded-xl', tint)}>
        <Icon className="size-5.5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{label}</p>
        <p className="mt-0.5 text-h3 text-foreground tabular-nums">{value}</p>
        {note ? <p className="text-2sm text-muted-foreground tabular-nums">{note}</p> : null}
      </div>
    </div>
  );
}

function Detail({ label, icon: Icon, children }: { label: string; icon?: LucideIcon; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{label}</dt>
      <dd className="mt-1.5 flex min-w-0 items-center gap-2 text-md text-foreground">
        {Icon ? <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden /> : null}
        <span className="truncate">{children}</span>
      </dd>
    </div>
  );
}

function Tag({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span className={cn('inline-flex rounded-md border px-2.5 py-0.5 text-2sm font-semibold', className)}>{children}</span>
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
    <div className="mt-8 border-t border-border pt-6">
      <h3 className="mb-5 text-md font-semibold text-foreground">{t('funnel')}</h3>
      <div className="space-y-4">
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

/** The recipient filters. "Delivered" includes those who read or replied. */
const FILTERS = {
  all: null,
  sent: ['sent'],
  delivered: ['delivered', 'read', 'replied'],
  failed: ['failed'],
  pending: ['pending'],
} as const satisfies Record<string, readonly RecipientStatus[] | null>;
type RecipientFilter = keyof typeof FILTERS;

const inFilter = (status: RecipientStatus, filter: RecipientFilter) =>
  (FILTERS[filter] as readonly RecipientStatus[] | null)?.includes(status) ?? true;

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
  const tPage = useTranslations('Broadcasts.page');
  const tTemplates = useTranslations('Settings.templates');
  const broadcastId = params.id as string;

  const [broadcast, setBroadcast] = useState<Broadcast | null>(null);
  const [templatePreview, setTemplatePreview] = useState<MessageTemplate | null>(null);
  const [recipients, setRecipients] = useState<BroadcastRecipient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<RecipientFilter>('all');
  const recipientsRef = useRef<HTMLDivElement>(null);
  const { day, time, dayTime } = useDayFormat();
  const format = useFormatter();
  const from = useWhatsAppNumber();
  const { account } = useAuth();
  const canCreate = useCan('send-messages');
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
          .eq('name', bc.template_name);
        // The same name can exist in several languages.
        const rows = (tpl ?? []) as MessageTemplate[];
        setTemplatePreview(rows.find((r) => r.language === bc.template_language) ?? rows[0] ?? null);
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
    () => recipients.filter((r) => inFilter(r.status, statusFilter)),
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

  const status = getBroadcastStatus(displayStatus(broadcast));

  const pendingCount = recipients.filter((r) => r.status === 'pending').length;
  const retryableCount = recipients.filter((r) => r.status === 'failed').length;

  const funnelSteps: FunnelStep[] = [
    { label: t('stats.sent'), value: broadcast.sent_count, color: 'bg-primary' },
    { label: t('stats.delivered'), value: broadcast.delivered_count, color: 'bg-primary' },
    { label: t('stats.read'), value: broadcast.read_count, color: 'bg-primary' },
    { label: t('stats.replied'), value: broadcast.replied_count, color: 'bg-primary' },
  ];

  const { startedAt, completedAt, left } = campaignTimes(recipients);
  const seconds = startedAt && completedAt ? Math.round((Date.parse(completedAt) - Date.parse(startedAt)) / 1000) : null;
  const durationText =
    seconds == null
      ? undefined
      : t('duration', {
          time:
            seconds < 60
              ? format.number(seconds, { style: 'unit', unit: 'second' })
              : format.number(Math.round(seconds / 60), { style: 'unit', unit: 'minute' }),
        });
  const moment = (iso: string) => `${day(iso)} · ${time(iso)}`;

  const showRecipients = (filter: RecipientFilter) => {
    setStatusFilter(filter);
    recipientsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        back={
          <Link href="/broadcasts" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
            <ArrowLeft aria-hidden />
            {t('back')}
          </Link>
        }
        title={
          <>
            <span className="break-all">{broadcast.name}</span>
            <StatusPill classes={status.classes} pulse={status.pulse}>
              {tStatus(status.label)}
            </StatusPill>
          </>
        }
        description={t('created', { date: day(broadcast.created_at) })}
        actions={
          <>
            {/* Mid-send broadcasts can't be deleted: in-flight messages
                would lose the row their results belong to. */}
            <Button
              variant="outline"
              size="lg"
              disabled={!canCreate || broadcast.status === 'sending'}
              onClick={() => setConfirmDelete(true)}
              title={broadcast.status === 'sending' ? t('cannotDeleteSending') : t('deleteHover')}
              className="text-status-critical-text hover:bg-status-critical-bg hover:text-status-critical-text"
            >
              <Trash2 aria-hidden />
              {t('delete')}
            </Button>
            <Button
              size="lg"
              disabled={!canCreate || broadcast.status === 'sending'}
              title={broadcast.status === 'sending' ? t('repeatNotSending') : undefined}
              onClick={() => router.push(`/broadcasts/new?repeat=${broadcast.id}`)}
            >
              <Repeat aria-hidden />
              {t('repeat')}
            </Button>
          </>
        }
      />
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t('deletePrompt')}
        description={tPage('deleteDesc', { name: broadcast.name })}
        confirmLabel={deleting ? t('deleting') : t('delete')}
        cancelLabel={t('cancel')}
        busy={deleting}
        onConfirm={handleDelete}
      />

      {/* Resume (issue #472): only while some recipients are still
          pending. Retrying failed ones is in the recipients table. */}
      {!deliveryInFlight && pendingCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
          <div className="text-sm">
            <p className="font-medium text-foreground">
              {t('resumeStalledTitle')}
            </p>
            <p className="mt-0.5 text-muted-foreground">
              {t('resumeStalledHint', { count: pendingCount })}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => handleResume('pending')} disabled={resumingScope !== null}>
              {resumingScope === 'pending' ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <PlayCircle className="size-4" />
              )}
              {t('resumePending', { count: pendingCount })}
            </Button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 2xl:grid-cols-6">
        <StatCard label={t('recipientsLabel')} value={broadcast.total_recipients} icon={Users} tint="bg-muted text-foreground/70" />
        <StatCard label={t('stats.sent')} value={broadcast.sent_count} icon={Send} tint="bg-blue-50 text-blue-600" valueClass="text-blue-600" />
        <StatCard
          label={t('stats.delivered')}
          value={broadcast.delivered_count}
          icon={CircleCheck}
          tint="bg-status-good-bg text-status-good-text"
          valueClass="text-status-good-text"
        />
        <StatCard label={t('stats.read')} value={broadcast.read_count} icon={Eye} tint="bg-teal-50 text-teal-700" valueClass="text-teal-700" />
        <StatCard label={t('stats.replied')} value={broadcast.replied_count} icon={MessageCircle} tint="bg-primary-soft text-primary" valueClass="text-primary" />
        <StatCard
          label={t('stats.failed')}
          value={broadcast.failed_count}
          icon={TriangleAlert}
          tint="bg-status-critical-bg text-status-critical-text"
          valueClass={broadcast.failed_count > 0 ? 'text-status-critical-text' : undefined}
          className={broadcast.failed_count > 0 ? 'border-status-critical/45' : undefined}
          action={
            broadcast.failed_count > 0 ? (
              <button
                type="button"
                onClick={() => showRecipients('failed')}
                className="text-2sm font-semibold whitespace-nowrap text-status-critical-text hover:underline"
              >
                {t('viewFailed')} →
              </button>
            ) : null
          }
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <MomentCard
          label={t('startedLabel')}
          value={startedAt ? moment(startedAt) : t('notStarted')}
          icon={CalendarClock}
          tint="bg-blue-50 text-blue-600"
        />
        <MomentCard
          label={t('completedLabel')}
          value={completedAt ? moment(completedAt) : startedAt ? t('inProgress', { count: left }) : t('notStarted')}
          note={durationText}
          icon={CheckCheck}
          tint="bg-status-good-bg text-status-good-text"
        />
      </div>

      {/* Details beside the message as the customer sees it. */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <section className={cn(CARD, 'p-6')}>
          <h2 className="text-h3 text-foreground">{t('detailsTitle')}</h2>
          <dl className="mt-5 grid grid-cols-1 gap-x-6 gap-y-6 sm:grid-cols-2">
            {from ? (
              <Detail label={t('fromLabel')} icon={Phone}>
                {from}
              </Detail>
            ) : null}
            <Detail label={t('templateLabel')} icon={FileText}>
              {broadcast.template_name}
            </Detail>
            <Detail label={t('recipientsLabel')} icon={Users}>
              {t('contacts', { count: broadcast.total_recipients })}
            </Detail>
            <Detail label={t('createdLabel')}>{dayTime(broadcast.created_at)}</Detail>
            {from ? null : (
              <Detail label={t('lastActivityLabel')}>{dayTime(broadcast.updated_at ?? broadcast.created_at)}</Detail>
            )}
          </dl>
          <FunnelChart steps={funnelSteps} />
        </section>

        <section>
          <p className="mb-3 text-center text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            {t('templatePreview')}
          </p>
          <PhonePreview
            template={templatePreview ?? { body_text: broadcast.template_name }}
            businessName={account?.name || tTemplates('phone.business')}
          />
        </section>
      </div>

      <section className={cn(CARD, 'overflow-hidden')}>
        <div className="flex items-center justify-between gap-3 px-6 py-5">
          <h2 className="text-h3 text-foreground">{t('activityLog')}</h2>
          <p className="text-sm text-muted-foreground">{t('entries', { count: startedAt ? 1 : 0 })}</p>
        </div>
        <Table>
          <TableHeader>
            <TableRow className="border-t bg-muted/60 hover:bg-muted/60">
              <TableHead className={HEAD}>{t('log.action')}</TableHead>
              <TableHead className={HEAD}>{t('log.sentTo')}</TableHead>
              <TableHead className={HEAD}>{t('log.status')}</TableHead>
              <TableHead className={HEAD}>{t('log.sentAt')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow className="hover:bg-transparent">
              {startedAt ? (
                <>
                  <TableCell className={CELL}>
                    <Tag className="border-primary-soft-2 bg-primary-soft text-primary-soft-foreground uppercase">
                      {t('log.broadcast')}
                    </Tag>
                  </TableCell>
                  <TableCell className={CELL}>{t('contacts', { count: broadcast.total_recipients })}</TableCell>
                  <TableCell className={CELL}>
                    <Tag className="border-border bg-muted text-foreground/80">{tStatus(status.label)}</Tag>
                  </TableCell>
                  <TableCell className={cn(CELL, 'whitespace-nowrap tabular-nums')}>{dayTime(startedAt)}</TableCell>
                </>
              ) : (
                <TableCell colSpan={4} className={cn(CELL, 'text-center text-muted-foreground')}>
                  {t('notStarted')}
                </TableCell>
              )}
            </TableRow>
          </TableBody>
        </Table>
      </section>

      <section ref={recipientsRef} className={cn(CARD, 'scroll-mt-20 overflow-hidden')}>
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-5">
          <h2 className="flex items-baseline gap-3 text-h3 text-foreground">
            {t('recipientsTitle')}
            <span className="text-sm font-normal text-muted-foreground">{t('contacts', { count: recipients.length })}</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2.5">
            {!deliveryInFlight && retryableCount > 0 ? (
              <Button onClick={() => handleResume('failed')} disabled={resumingScope !== null}>
                {resumingScope === 'failed' ? <Loader2 className="animate-spin" aria-hidden /> : <RotateCw aria-hidden />}
                {t('retryFailed', { count: retryableCount })}
              </Button>
            ) : null}
            <Button variant="outline" onClick={handleExport} disabled={recipients.length === 0}>
              <Download aria-hidden />
              {t('exportCsv')}
            </Button>
          </div>
        </div>
        <FilterPills
          look="soft"
          label={t('filterLabel')}
          className="border-t border-border px-6 py-4"
          value={statusFilter}
          onValueChange={setStatusFilter}
          options={(Object.keys(FILTERS) as RecipientFilter[])
            .map((value) => ({
              value,
              label: value === 'all' ? tPage('viewAll') : tStatus(value),
              count: recipients.filter((r) => inFilter(r.status, value)).length,
            }))
            // "Sent" is a passing state: listed only while someone is in it.
            .filter((o) => o.value !== 'sent' || o.count > 0 || statusFilter === 'sent')}
        />
        <div className="max-h-[40rem] overflow-y-auto border-t border-border">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/60 hover:bg-muted/60">
                <TableHead className={HEAD}>{t('table.contact')}</TableHead>
                <TableHead className={HEAD}>{t('table.status')}</TableHead>
                <TableHead className={cn(HEAD, 'w-1/2')}>{t('table.details')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRecipients.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={3} className="py-12 text-center text-muted-foreground">
                    {recipients.length === 0 ? t('noRecipients') : t('noRecipientsFilter')}
                  </TableCell>
                </TableRow>
              ) : (
                filteredRecipients.map((r) => {
                  const rStatus = getRecipientStatus(r.status);
                  const at = r.read_at ?? r.delivered_at ?? r.sent_at;
                  return (
                    <TableRow key={r.id} className="border-0">
                      <TableCell className={CELL}>
                        <p className="text-md font-medium text-foreground">{r.contact?.name || t('unknownContact')}</p>
                        <p className="text-2sm text-muted-foreground tabular-nums">{r.contact?.phone ?? '—'}</p>
                      </TableCell>
                      <TableCell className={CELL}>
                        <Tag className={rStatus.classes}>{tStatus(rStatus.label)}</Tag>
                      </TableCell>
                      <TableCell className={cn(CELL, 'whitespace-normal')}>
                        {r.error_message ? (
                          <span className="text-status-critical-text">{r.error_message}</span>
                        ) : (
                          <span className="text-foreground/80 tabular-nums">{at ? dayTime(at) : '—'}</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}
