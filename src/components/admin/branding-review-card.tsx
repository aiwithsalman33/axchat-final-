'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ArrowRight, Check, Loader2, X } from 'lucide-react';

import { approveWorkspaceBranding, rejectWorkspaceBranding, type ActionResult } from '@/app/admin/actions';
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
import { DEFAULT_BRAND_COLOR } from '@/lib/brand-color';

export interface BrandingReviewItem {
  accountId: string;
  workspaceName: string;
  ownerUserId: string;
  ownerEmail: string | null;
  requester: string | null;
  requestedAt: string;
  requestedAgo: string;
  logoChange: 'set' | 'remove' | null;
  /** Size of the new image, when there is one. */
  sizeKb: number | null;
  logoUpdatedAt: string | null;
  colorChange: boolean;
  /** Null: the product's default colour. */
  requestedColor: string | null;
  currentColor: string | null;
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

function Swatch({ color, label }: { color: string | null; label: string }) {
  const hex = color ?? DEFAULT_BRAND_COLOR;
  return (
    <figure className="flex w-24 flex-col items-center gap-1.5">
      <div
        role="img"
        aria-label={`${label} colour ${hex}`}
        className="size-12 rounded-full border border-border"
        style={{ background: hex }}
      />
      <figcaption className="text-center text-xs text-muted-foreground">
        {label}
        <span className="block font-mono uppercase">{hex}</span>
        {color === null ? <span className="block">(default)</span> : null}
      </figcaption>
    </figure>
  );
}

/**
 * One workspace's pending request: current vs requested for whatever it
 * changes (logo, theme colour or both), approved or rejected as a whole.
 */
export function BrandingReviewCard({ item }: { item: BrandingReviewItem }) {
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
      <div className="flex flex-wrap gap-x-8 gap-y-4">
        {item.logoChange ? (
          <div>
            <p className="mb-1.5 text-xs font-medium text-foreground">Logo</p>
            <div className="flex items-center gap-3">
              <Preview src={current} label="Current" />
              <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <Preview
                src={item.logoChange === 'set' ? requested : null}
                label={item.logoChange === 'set' ? 'Requested' : 'Remove logo'}
              />
            </div>
          </div>
        ) : null}
        {item.colorChange ? (
          <div>
            <p className="mb-1.5 text-xs font-medium text-foreground">Theme colour</p>
            <div className="flex items-center gap-1">
              <Swatch color={item.currentColor} label="Current" />
              <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <Swatch color={item.requestedColor} label="Requested" />
            </div>
          </div>
        ) : null}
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
          {item.requester ? ` by ${item.requester}` : ''}
          {item.sizeKb ? ` · logo ${item.sizeKb} KB` : ''}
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
          onClick={() => run(() => approveWorkspaceBranding(item.accountId, item.requestedAt))}
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Approve
        </Button>
      </div>

      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject this request?</DialogTitle>
            <DialogDescription>
              {item.workspaceName} keeps its current logo and theme colour. They see your note in Settings and can send
              another request.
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
                run(() => rejectWorkspaceBranding(item.accountId, item.requestedAt, note), () => {
                  setRejectOpen(false);
                  setNote('');
                })
              }
            >
              {pending ? <Loader2 className="size-4 animate-spin" /> : null} Reject request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  );
}
