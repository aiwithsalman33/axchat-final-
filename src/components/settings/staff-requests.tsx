'use client';

// ============================================================
// Settings → Team members → "Waiting for your approval".
//
// People who signed up with one of this workspace's invite links. They
// can't sign in until an owner or admin approves them here; approving
// adds them to the team with the invite's role, rejecting removes the
// sign-up (migration 0037, src/lib/auth/native/staff.ts). Admin+ only:
// the caller renders it inside <RequireRole min="admin">.
// ============================================================

import { useCallback, useEffect, useState } from 'react';
import { Check, Clock, Loader2, X } from 'lucide-react';
import { useFormatter, useNow, useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { isAccountRole } from '@/lib/auth/roles';
import type { Feature } from '@/lib/auth/features';
import { useFeatureSummary } from './feature-picker';
import { MemberAccessDialog } from './member-access-dialog';

interface StaffRequest {
  invitation_id: string;
  user_id: string;
  name: string;
  email: string;
  email_verified: boolean;
  role: string;
  label: string | null;
  claimed_at: string;
  /** Features chosen on the invite; null = all. */
  allowed_features: string[] | null;
}

export function StaffRequests({ onApproved }: { onApproved: () => void }) {
  const t = useTranslations('Settings.members.requests');
  const tRoles = useTranslations('Settings.roles');
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const [requests, setRequests] = useState<StaffRequest[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<StaffRequest | null>(null);
  const [approving, setApproving] = useState<StaffRequest | null>(null);
  const tAccess = useTranslations('Settings.members.access');
  const featureSummary = useFeatureSummary();

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/account/members/requests', { cache: 'no-store' });
      if (!res.ok) return;
      setRequests(((await res.json()) as { requests: StaffRequest[] }).requests);
    } catch {
      // The list is shown again on the next visit.
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** Resolves when done; rejects (after telling the user) on failure. */
  async function decide(req: StaffRequest, action: 'approve' | 'reject', features?: Feature[] | null) {
    setBusy(req.invitation_id);
    try {
      const res = await fetch(`/api/account/members/requests/${req.invitation_id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(features === undefined ? { action } : { action, features }),
      });
      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(payload.error || t('failed'));
        if (res.status === 404) void load();
        throw new Error('request failed');
      }
      const name = req.name || req.email;
      toast.success(action === 'approve' ? t('approvedToast', { name }) : t('rejectedToast', { name }));
      setRequests((prev) => prev.filter((r) => r.invitation_id !== req.invitation_id));
      setRejecting(null);
      if (action === 'approve') onApproved();
    } catch (err) {
      if (!(err instanceof Error && err.message === 'request failed')) toast.error(t('failed'));
      throw err;
    } finally {
      setBusy(null);
    }
  }

  if (requests.length === 0) return null;

  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <Clock className="size-4 text-status-warning" />
        <h3 className="text-sm font-semibold text-foreground">{t('title')}</h3>
        <Badge className="border-status-warning/30 bg-status-warning-bg text-status-warning">{requests.length}</Badge>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">{t('hint')}</p>
      <Card className="border-status-warning/30">
        <CardContent className="p-0">
          <ul className="divide-y divide-border">
            {requests.map((req) => (
              <li key={req.invitation_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="truncate text-sm font-medium text-foreground">{req.name || req.email}</p>
                  <p className="truncate text-xs text-muted-foreground">{req.email}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {t('meta', {
                      role: isAccountRole(req.role) ? tRoles(req.role) : req.role,
                      time: format.relativeTime(new Date(req.claimed_at), now),
                    })}
                    {req.label ? ` · ${req.label}` : ''}
                    {req.email_verified ? '' : ` · ${t('emailNotConfirmed')}`}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    <span className="text-foreground/70">{tAccess('canSee')}</span>{' '}
                    {featureSummary(req.allowed_features)}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => setRejecting(req)}
                  >
                    <X className="size-4" />
                    {t('reject')}
                  </Button>
                  <Button size="sm" disabled={busy !== null} onClick={() => setApproving(req)}>
                    {busy === req.invitation_id ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                    {t('approve')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <MemberAccessDialog
        open={approving !== null}
        onOpenChange={(open) => !open && setApproving(null)}
        mode="approve"
        name={approving?.name || approving?.email || ''}
        initial={approving?.allowed_features ?? null}
        onSubmit={(features) => (approving ? decide(approving, 'approve', features) : Promise.resolve())}
      />

      <Dialog open={rejecting !== null} onOpenChange={(open) => !open && setRejecting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('rejectTitle')}</DialogTitle>
            <DialogDescription>
              {t('rejectDesc', { name: rejecting?.name || rejecting?.email || '' })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejecting(null)} disabled={busy !== null}>
              {t('cancel')}
            </Button>
            <Button
              variant="destructive"
              disabled={busy !== null}
              onClick={() => rejecting && void decide(rejecting, 'reject').catch(() => {})}
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : null}
              {t('rejectConfirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
