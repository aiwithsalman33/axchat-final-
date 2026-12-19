'use client';

import { useEffect, useState, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/data/client';
import { Broadcast } from '@/types';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Clock, Plus, Radio, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { PageHeader } from '@/components/layout/page-header';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { SkeletonRow } from '@/components/ui/skeleton';
import { useCan } from '@/hooks/use-can';
import { GatedButton } from '@/components/ui/gated-button';
import { cn } from '@/lib/utils';
import { displayStatus, getBroadcastStatus } from '@/lib/broadcast-status';
import { useFormatter, useNow, useTranslations } from 'next-intl';

/**
 * Poll cadence while any broadcast is sending. Kept modest so we don't
 * beat on the database — the aggregate trigger in migration 003 keeps
 * counts consistent; we just need to surface the freshest snapshot.
 */
const POLL_INTERVAL_MS = 5_000;

/**
 * Status views. No "Scheduled": broadcasts can't be scheduled yet (they
 * send from the wizard straight away); add it when scheduling exists.
 */
const VIEWS = ['all', 'draft', 'sending', 'sent', 'partial', 'failed'] as const;
type View = (typeof VIEWS)[number];

function percent(numerator: number, denominator: number): number {
  if (!denominator) return 0;
  return Math.round((numerator / denominator) * 100);
}

function RateCell({
  value,
  total,
  color,
}: {
  value: number;
  total: number;
  /** Tailwind bg class for the fill, e.g. "bg-primary" */
  color: string;
}) {
  const pct = percent(value, total);
  return (
    <div className="flex items-center gap-2">
      <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">
        {pct}%
      </span>
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
        <div
          className={`h-1.5 rounded-full ${color}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function BroadcastsPage() {
  const router = useRouter();
  const t = useTranslations('Broadcasts.page');
  const tStatus = useTranslations('Broadcasts.status');
  const tGate = useTranslations('GatedButton');
  const canCreate = useCan('send-messages');
  const [broadcasts, setBroadcasts] = useState<Broadcast[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>('all');
  const [toDelete, setToDelete] = useState<Broadcast | null>(null);
  const [deleting, setDeleting] = useState(false);
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });

  // Used to kick off polling only while something is actively sending.
  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  async function fetchBroadcasts() {
    try {
      const db = createClient();
      const { data, error: fetchError } = await db
        .from('broadcasts')
        .select('*')
        .order('created_at', { ascending: false });

      if (fetchError) throw fetchError;
      setBroadcasts(data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errorLoad'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchBroadcasts();
  }, []);

  // Recipients go with the broadcast (cascade), as on the detail page.
  async function handleDelete() {
    if (!toDelete) return;
    setDeleting(true);
    const { error: deleteError } = await createClient().from('broadcasts').delete().eq('id', toDelete.id);
    setDeleting(false);
    setToDelete(null);
    if (deleteError) {
      toast.error(t('deleteFailed'));
      return;
    }
    toast.success(t('deleted'));
    await fetchBroadcasts();
  }

  const anySending = useMemo(
    () => broadcasts.some((b) => b.status === 'sending'),
    [broadcasts],
  );

  useEffect(() => {
    function startPolling() {
      if (pollTimer.current) return;
      pollTimer.current = setInterval(fetchBroadcasts, POLL_INTERVAL_MS);
    }
    function stopPolling() {
      if (!pollTimer.current) return;
      clearInterval(pollTimer.current);
      pollTimer.current = null;
    }

    // Pause polling while the tab is hidden — keeps the database quiet when
    // the user is away, and ensures a fresh fetch the moment they
    // refocus so they don't see stale data on return.
    function handleVisibilityChange() {
      if (!anySending) return;
      if (document.visibilityState === 'hidden') {
        stopPolling();
      } else {
        fetchBroadcasts();
        startPolling();
      }
    }

    if (anySending && document.visibilityState === 'visible') {
      startPolling();
    } else {
      stopPolling();
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      stopPolling();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [anySending]);

  const counts = useMemo(() => {
    const c: Record<View, number> = { all: broadcasts.length, draft: 0, sending: 0, sent: 0, partial: 0, failed: 0 };
    for (const b of broadcasts) {
      const status = displayStatus(b);
      if (status in c) c[status as View] += 1;
    }
    return c;
  }, [broadcasts]);
  const visible = view === 'all' ? broadcasts : broadcasts.filter((b) => displayStatus(b) === view);

  if (loading) {
    return (
      <div className="space-y-5" aria-busy="true">
        <span className="sr-only">{t('title')}</span>
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          {Array.from({ length: 5 }, (_, i) => (
            <SkeletonRow key={i} className="border-b border-border last:border-0" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <ErrorState
        title={t('errorLoad')}
        description={error}
        onRetry={() => {
          setError(null);
          setLoading(true);
          fetchBroadcasts();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Top indeterminate progress bar: only visible while a broadcast
          is mid-send. Pure CSS animation so no extra deps. */}
      {anySending && (
        <div
          role="progressbar"
          aria-label={t('broadcastInProgress')}
          className="broadcast-indeterminate fixed inset-x-0 top-0 z-40 h-0.5 overflow-hidden bg-muted"
        >
          <div className="broadcast-indeterminate-bar h-0.5 bg-primary" />
          <style jsx>{`
            .broadcast-indeterminate-bar {
              width: 33%;
              transform: translateX(-100%);
              animation: broadcast-slide 1.6s cubic-bezier(0.4, 0, 0.2, 1)
                infinite;
            }
            @keyframes broadcast-slide {
              0% {
                transform: translateX(-100%);
              }
              100% {
                transform: translateX(400%);
              }
            }
          `}</style>
        </div>
      )}

      <PageHeader
        description={t('subtitle')}
        actions={
          <GatedButton
            canAct={canCreate}
            gateReason={tGate('reasons.createBroadcasts')}
            onClick={() => router.push('/broadcasts/new')}
          >
            <Plus className="size-4" />
            {t('newBroadcast')}
          </GatedButton>
        }
      />

      {broadcasts.length === 0 ? (
        <EmptyState
          icon={Radio}
          title={t('noBroadcastsYet')}
          description={t('createFirst')}
          action={
            <GatedButton
              canAct={canCreate}
              gateReason={tGate('reasons.createBroadcasts')}
              onClick={() => router.push('/broadcasts/new')}
            >
              <Plus className="size-4" />
              {t('newBroadcast')}
            </GatedButton>
          }
        />
      ) : (
        <div className="space-y-4">
        <div
          role="group"
          aria-label={t('viewsLabel')}
          className="flex flex-wrap items-center gap-2"
        >
          {VIEWS.map((v) => {
            const active = view === v;
            return (
              <button
                key={v}
                type="button"
                aria-pressed={active}
                onClick={() => setView(v)}
                className={cn(
                  'inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-all',
                  active
                    ? 'border-primary bg-primary text-primary-foreground shadow-soft'
                    : 'border-border bg-card text-foreground/80 hover:border-primary-soft-2 hover:bg-primary-soft/40 hover:text-foreground',
                )}
              >
                <span>{v === 'all' ? t('viewAll') : tStatus(v)}</span>
                <span
                  className={cn(
                    'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums',
                    active
                      ? 'bg-primary-foreground/20 text-primary-foreground'
                      : 'bg-primary-soft text-primary-soft-foreground',
                  )}
                >
                  {counts[v]}
                </span>
              </button>
            );
          })}
        </div>
        <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-card">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead className="text-2xs font-semibold tracking-wider uppercase text-muted-foreground">{t('table.name')}</TableHead>
                <TableHead className="hidden text-2xs font-semibold tracking-wider uppercase text-muted-foreground md:table-cell">{t('table.template')}</TableHead>
                <TableHead className="hidden text-2xs font-semibold tracking-wider uppercase text-muted-foreground sm:table-cell">
                  {t('table.recipients')}
                </TableHead>
                <TableHead className="hidden text-2xs font-semibold tracking-wider uppercase text-muted-foreground lg:table-cell">{t('table.delivery')}</TableHead>
                <TableHead className="hidden text-2xs font-semibold tracking-wider uppercase text-muted-foreground lg:table-cell">{t('table.read')}</TableHead>
                <TableHead className="text-2xs font-semibold tracking-wider uppercase text-muted-foreground">{t('table.status')}</TableHead>
                <TableHead className="hidden text-2xs font-semibold tracking-wider uppercase text-muted-foreground sm:table-cell">{t('table.lastActivity')}</TableHead>
                <TableHead className="w-12">
                  <span className="sr-only">{t('table.actions')}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={8} className="p-0">
                    <EmptyState compact icon={Radio} title={t('noneInView')} />
                  </TableCell>
                </TableRow>
              ) : null}
              {visible.map((broadcast) => {
                const status = getBroadcastStatus(displayStatus(broadcast));
                return (
                  <TableRow
                    key={broadcast.id}
                    className="cursor-pointer transition-colors hover:bg-primary-soft/35"
                    onClick={() => router.push(`/broadcasts/${broadcast.id}`)}
                  >
                    <TableCell className="py-3.5">
                      <p className="font-semibold text-foreground">{broadcast.name}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {t('createdOn', {
                          date: format.dateTime(new Date(broadcast.created_at), { dateStyle: 'medium' }),
                        })}
                      </p>
                    </TableCell>
                    <TableCell className="hidden font-mono text-xs text-muted-foreground md:table-cell">
                      {broadcast.template_name}
                    </TableCell>
                    <TableCell className="hidden text-2sm font-medium text-foreground tabular-nums sm:table-cell">
                      {t('contacts', { count: broadcast.total_recipients })}
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      <RateCell
                        value={broadcast.delivered_count}
                        total={broadcast.total_recipients}
                        color="bg-primary"
                      />
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      <RateCell
                        value={broadcast.read_count}
                        total={broadcast.total_recipients}
                        color="bg-chart-2"
                      />
                    </TableCell>
                    <TableCell>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${status.classes}`}
                      >
                        <span
                          aria-hidden
                          className={cn(
                            'size-1.5 rounded-full bg-current',
                            status.pulse && 'animate-pulse',
                          )}
                        />
                        {tStatus(status.label)}
                      </span>
                    </TableCell>
                    <TableCell className="hidden text-2sm text-muted-foreground tabular-nums sm:table-cell">
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <Clock className="size-3.5 shrink-0" aria-hidden />
                        {format.relativeTime(new Date(broadcast.updated_at ?? broadcast.created_at), now)}
                      </span>
                    </TableCell>
                    {/* The row opens the broadcast; this cell only deletes it. */}
                    <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                      <GatedButton
                        variant="ghost"
                        size="icon"
                        canAct={canCreate}
                        gateReason={tGate('reasons.createBroadcasts')}
                        disabled={broadcast.status === 'sending'}
                        aria-label={t('deleteLabel', { name: broadcast.name })}
                        onClick={() => setToDelete(broadcast)}
                        className="text-muted-foreground hover:bg-status-critical-bg hover:text-status-critical-text"
                      >
                        <Trash2 className="size-4" />
                      </GatedButton>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        </div>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => !open && setToDelete(null)}
        title={t('deleteTitle')}
        description={toDelete ? t('deleteDesc', { name: toDelete.name }) : undefined}
        confirmLabel={t('delete')}
        cancelLabel={t('cancel')}
        busy={deleting}
        onConfirm={handleDelete}
      />
    </div>
  );
}
