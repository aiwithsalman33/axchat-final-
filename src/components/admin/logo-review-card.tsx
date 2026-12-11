'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowRight, Check, Loader2, X } from 'lucide-react';

import { approveWorkspaceLogo, rejectWorkspaceLogo, type ActionResult } from '@/app/admin/actions';
import { BrandMark } from '@/components/brand-logo';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { adminLogoUrl } from '@/lib/account-logo/shared';

export interface LogoReviewItem {
  accountId: string;
  workspaceName: string;
  ownerUserId: string;
  ownerEmail: string | null;
  requester: string | null;
  requestedAt: string;
  requestedAgo: string;
  sizeKb: number;
  logoUpdatedAt: string | null;
}

function Preview({ src, label }: { src: string | null; label: string }) {
  return (
    <figure className="flex flex-col items-center gap-1.5">
      <div className="flex size-24 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- authenticated API route
          <img src={src} alt={label} className="size-full object-contain p-2" />
        ) : (
          <BrandMark className="size-12 opacity-50" />
        )}
      </div>
      <figcaption className="text-xs text-muted-foreground">{label}</figcaption>
    </figure>
  );
}

/** One workspace's pending logo: current vs requested, approve or reject. */
export function LogoReviewCard({ item }: { item: LogoReviewItem }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [rejectOpen, setRejectOpen] = useState(false);
  const [note, setNote] = useState('');

  const run = (fn: () => Promise<ActionResult>, onOk?: () => void) =>
    start(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(res.message);
        onOk?.();
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });

  const current = adminLogoUrl(item.accountId, item.logoUpdatedAt);
  const requested = `/api/admin/workspaces/${encodeURIComponent(item.accountId)}/logo?pending=1&v=${encodeURIComponent(
    new Date(item.requestedAt).getTime(),
  )}`;

  return (
    <li className="flex flex-col gap-4 px-4 py-4 md:flex-row md:items-center">
      <div className="flex items-center gap-3">
        <Preview src={current} label="Current" />
        <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <Preview src={requested} label="Requested" />
      </div>

      <div className="min-w-0 flex-1 text-sm">
        <p className="truncate font-semibold text-foreground">{item.workspaceName}</p>
        <p className="truncate text-muted-foreground">
          Owner:{' '}
          <Link href={`/admin/users/${item.ownerUserId}`} className="text-primary hover:underline">
            {item.ownerEmail ?? 'Owner'}
          </Link>
        </p>
        <p className="truncate text-xs text-muted-foreground" title={item.requestedAt}>
          Requested {item.requestedAgo}
          {item.requester ? ` by ${item.requester}` : ''} · {item.sizeKb} KB
        </p>
      </div>

      <div className="flex shrink-0 gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() => setRejectOpen(true)}
        >
          <X className="size-4" /> Reject
        </Button>
        <Button
          type="button"
          disabled={pending}
          onClick={() => run(() => approveWorkspaceLogo(item.accountId))}
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Approve
        </Button>
      </div>

      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject this logo?</DialogTitle>
            <DialogDescription>
              {item.workspaceName} keeps its current logo. They see your note in Settings and can upload another.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor={`note-${item.accountId}`}>Note for the workspace (optional)</Label>
            <Textarea
              id={`note-${item.accountId}`}
              value={note}
              maxLength={500}
              rows={3}
              placeholder="e.g. Please upload a clearer, square version of your logo."
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRejectOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={pending}
              onClick={() =>
                run(() => rejectWorkspaceLogo(item.accountId, note), () => {
                  setRejectOpen(false);
                  setNote('');
                })
              }
            >
              {pending ? <Loader2 className="size-4 animate-spin" /> : null} Reject logo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  );
}
