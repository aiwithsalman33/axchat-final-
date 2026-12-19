'use client';

import { useEffect, useState, useMemo, useRef } from 'react';
import Link from 'next/link';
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
import { useTranslations } from 'next-intl';
import { useDayFormat } from '@/hooks/use-day-format';
import { useWhatsAppNumber } from '@/hooks/use-whatsapp-number';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FilterPills } from '@/components/ui/filter-pills';
import { StatusPill } from '@/components/ui/status-pill';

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

const HEAD = 'h-13 px-4 text-xs font-semibold tracking-wider whitespace-nowrap text-muted-foreground uppercase';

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
  const [toDelete, setToDelete] = useState<Broadcast[]>([]);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const { day, dayTime } = useDayFormat();
  const from = useWhatsAppNumber();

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
    if (toDelete.length === 0) return;
    setDeleting(true);
    const { error: deleteError } = await createClient()
      .from('broadcasts')
      .delete()
      .in('id', toDelete.map((b) => b.id));
    setDeleting(false);
    setToDelete([]);
    if (deleteError) {
      toast.error(t('deleteFailed'));
      return;
    }
    setSelectedIds(new Set());
    toast.success(t('deletedCount', { count: toDelete.length }));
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
  // One that is sending can't be deleted. Only ticked rows on screen count.
  const selectable = visible.filter((b) => b.status !== 'sending');
  const selected = selectable.filter((b) => selectedIds.has(b.id));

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
            size="lg"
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
        <FilterPills
          look="box"
          label={t('viewsLabel')}
          value={view}
          onValueChange={setView}
          options={VIEWS.map((v) => ({
            value: v,
            label: v === 'all' ? t('viewAll') : tStatus(v),
            count: v === 'all' ? undefined : counts[v],
          }))}
        />
        {selected.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary-soft-2 bg-primary-soft/50 px-4 py-2.5">
            <span className="text-sm font-medium text-foreground tabular-nums">
              {t('selectedCount', { count: selected.length })}
            </span>
            <Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>
              {t('clearSelection')}
            </Button>
            <Button variant="destructive" size="sm" className="ml-auto" onClick={() => setToDelete(selected)}>
              <Trash2 aria-hidden />
              {t('delete')}
            </Button>
          </div>
        ) : null}
        <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-card">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/60 hover:bg-muted/60">
                <TableHead className={cn(HEAD, 'w-14 pl-5')}>
                  <Checkbox
                    checked={selectable.length > 0 && selected.length === selectable.length}
                    indeterminate={selected.length > 0 && selected.length < selectable.length}
                    disabled={!canCreate || selectable.length === 0}
                    onCheckedChange={(on) => setSelectedIds(new Set(on ? selectable.map((b) => b.id) : []))}
                    aria-label={t('selectAll')}
                  />
                </TableHead>
                <TableHead className={HEAD}>{t('table.name')}</TableHead>
                {from ? <TableHead className={cn(HEAD, 'hidden xl:table-cell')}>{t('table.from')}</TableHead> : null}
                <TableHead className={cn(HEAD, 'hidden sm:table-cell')}>{t('table.recipients')}</TableHead>
                <TableHead className={cn(HEAD, 'hidden lg:table-cell')}>{t('table.template')}</TableHead>
                <TableHead className={HEAD}>{t('table.status')}</TableHead>
                <TableHead className={cn(HEAD, 'hidden lg:table-cell')}>{t('table.delivery')}</TableHead>
                <TableHead className={cn(HEAD, 'hidden md:table-cell')}>{t('table.lastActivity')}</TableHead>
                <TableHead className={cn(HEAD, 'pr-5 text-right')}>{t('table.actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={9} className="p-0">
                    <EmptyState compact icon={Radio} title={t('noneInView')} />
                  </TableCell>
                </TableRow>
              ) : null}
              {visible.map((broadcast) => {
                const status = getBroadcastStatus(displayStatus(broadcast));
                return (
                  <TableRow
                    key={broadcast.id}
                    data-state={selectedIds.has(broadcast.id) ? 'selected' : undefined}
                    className="cursor-pointer border-0 transition-colors hover:bg-primary-soft/35 data-[state=selected]:bg-primary-soft/50"
                    onClick={() => router.push(`/broadcasts/${broadcast.id}`)}
                  >
                    {/* The row opens the broadcast; this cell only ticks it. */}
                    <TableCell className="pl-5" onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        checked={selectedIds.has(broadcast.id)}
                        disabled={!canCreate || broadcast.status === 'sending'}
                        onCheckedChange={(on) =>
                          setSelectedIds((prev) => {
                            const next = new Set(prev);
                            if (on) next.add(broadcast.id);
                            else next.delete(broadcast.id);
                            return next;
                          })
                        }
                        aria-label={t('selectLabel', { name: broadcast.name })}
                      />
                    </TableCell>
                    <TableCell className="px-4 py-4">
                      <Link
                        href={`/broadcasts/${broadcast.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="text-md font-semibold text-foreground hover:text-link"
                      >
                        {broadcast.name}
                      </Link>
                      <p className="mt-0.5 text-2sm text-muted-foreground">
                        {broadcast.template_name} · {day(broadcast.created_at)}
                      </p>
                    </TableCell>
                    {from ? (
                      <TableCell className="hidden px-4 whitespace-nowrap text-foreground/80 tabular-nums xl:table-cell">
                        {from}
                      </TableCell>
                    ) : null}
                    <TableCell className="hidden px-4 whitespace-nowrap text-foreground/80 tabular-nums sm:table-cell">
                      {t('contacts', { count: broadcast.total_recipients })}
                    </TableCell>
                    <TableCell className="hidden px-4 text-foreground/80 lg:table-cell">{broadcast.template_name}</TableCell>
                    <TableCell className="px-4">
                      <StatusPill classes={status.classes} pulse={status.pulse}>
                        {tStatus(status.label)}
                      </StatusPill>
                    </TableCell>
                    <TableCell className="hidden px-4 font-semibold whitespace-nowrap text-foreground tabular-nums lg:table-cell">
                      {broadcast.delivered_count.toLocaleString()}
                      <span className="ml-1.5 font-normal text-muted-foreground">
                        {percent(broadcast.delivered_count, broadcast.total_recipients)}%
                      </span>
                    </TableCell>
                    <TableCell className="hidden px-4 text-foreground/80 tabular-nums md:table-cell">
                      <span className="inline-flex items-center gap-2 whitespace-nowrap">
                        <Clock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        {dayTime(broadcast.updated_at ?? broadcast.created_at)}
                      </span>
                    </TableCell>
                    <TableCell className="pr-5 text-right" onClick={(e) => e.stopPropagation()}>
                      <GatedButton
                        variant="ghost"
                        size="icon"
                        canAct={canCreate}
                        gateReason={tGate('reasons.createBroadcasts')}
                        disabled={broadcast.status === 'sending'}
                        aria-label={t('deleteLabel', { name: broadcast.name })}
                        onClick={() => setToDelete([broadcast])}
                        className="text-status-critical-text hover:bg-status-critical-bg hover:text-status-critical-text"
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
        open={toDelete.length > 0}
        onOpenChange={(open) => !open && setToDelete([])}
        title={toDelete.length > 1 ? t('deleteManyTitle', { count: toDelete.length }) : t('deleteTitle')}
        description={toDelete.length > 0 ? t('deleteDesc', { name: toDelete.map((b) => b.name).join(', ') }) : undefined}
        confirmLabel={t('delete')}
        cancelLabel={t('cancel')}
        busy={deleting}
        onConfirm={handleDelete}
      />
    </div>
  );
}
