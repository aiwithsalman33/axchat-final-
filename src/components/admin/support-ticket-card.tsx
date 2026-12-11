'use client';

import { useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { CheckCircle2, Loader2, Mail, MessageCircle, PlayCircle, RotateCcw } from 'lucide-react';

import { setSupportTicketStatus } from '@/app/admin/actions';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type Status = 'open' | 'in_progress' | 'resolved';

export interface SupportTicketItem {
  id: string;
  number: number;
  status: Status;
  category: string;
  subject: string;
  message: string;
  name: string;
  email: string;
  phone: string | null;
  userId: string | null;
  workspaceName: string | null;
  page: string | null;
  createdAt: string;
  createdLabel: string;
  resolvedLabel: string | null;
}

const STATUS: Record<Status, { label: string; className: string }> = {
  open: { label: 'Open', className: 'bg-status-warning/15 text-status-warning' },
  in_progress: { label: 'In progress', className: 'bg-primary/12 text-primary' },
  resolved: { label: 'Resolved', className: 'bg-status-good/15 text-status-good' },
};

const CATEGORY: Record<string, string> = {
  problem: 'Something is not working',
  whatsapp: 'WhatsApp connection',
  billing: 'Billing & plans',
  feature: 'Feature request',
  other: 'Other',
};

/** wa.me link to reply to the person who raised the ticket, if they left a number. */
function replyOnWhatsApp(t: SupportTicketItem): string | null {
  const digits = t.phone?.replace(/\D/g, '') ?? '';
  if (digits.length < 8) return null;
  const text = `Hi ${t.name}, this is the Axxeler support team about your request #${t.number} ("${t.subject}").`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function SupportTicketCard({ ticket: t }: { ticket: SupportTicketItem }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  const move = (status: Status) =>
    start(async () => {
      const res = await setSupportTicketStatus(t.id, status);
      if (res.ok) {
        toast.success(res.message);
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });

  const wa = replyOnWhatsApp(t);
  const s = STATUS[t.status];

  return (
    <li className="space-y-3 px-4 py-4">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
        <span className="font-mono text-xs text-muted-foreground">#{t.number}</span>
        <h3 className="min-w-0 flex-1 text-sm font-semibold text-foreground">{t.subject}</h3>
        <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', s.className)}>{s.label}</span>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>{CATEGORY[t.category] ?? t.category}</span>
        <span title={t.createdAt}>{t.createdLabel}</span>
        {t.resolvedLabel ? <span>{t.resolvedLabel}</span> : null}
      </div>

      <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm whitespace-pre-line text-foreground">
        {t.message}
      </p>

      <dl className="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
        <div className="flex gap-1.5">
          <dt className="text-muted-foreground">From</dt>
          <dd className="min-w-0 truncate text-foreground">
            {t.userId ? (
              <Link href={`/admin/users/${t.userId}`} className="text-primary hover:underline">{t.name}</Link>
            ) : (
              t.name
            )}{' '}
            · {t.email}
          </dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="text-muted-foreground">Workspace</dt>
          <dd className="min-w-0 truncate text-foreground">{t.workspaceName ?? '—'}</dd>
        </div>
        {t.phone ? (
          <div className="flex gap-1.5">
            <dt className="text-muted-foreground">Phone</dt>
            <dd className="text-foreground">{t.phone}</dd>
          </div>
        ) : null}
        {t.page ? (
          <div className="flex gap-1.5">
            <dt className="text-muted-foreground">Page</dt>
            <dd className="min-w-0 truncate text-foreground">{t.page}</dd>
          </div>
        ) : null}
      </dl>

      <div className="flex flex-wrap gap-2">
        {wa ? (
          <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            <MessageCircle className="size-4" /> Reply on WhatsApp
          </a>
        ) : null}
        <a
          href={`mailto:${t.email}?subject=${encodeURIComponent(`Re: [#${t.number}] ${t.subject}`)}`}
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          <Mail className="size-4" /> Reply by email
        </a>
        <span className="flex-1" />
        {pending ? <Loader2 className="size-4 animate-spin self-center text-muted-foreground" /> : null}
        {t.status === 'open' ? (
          <Button variant="outline" size="sm" disabled={pending} onClick={() => move('in_progress')}>
            <PlayCircle className="size-4" /> Start
          </Button>
        ) : null}
        {t.status !== 'resolved' ? (
          <Button size="sm" disabled={pending} onClick={() => move('resolved')}>
            <CheckCircle2 className="size-4" /> Mark resolved
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled={pending} onClick={() => move('open')}>
            <RotateCcw className="size-4" /> Reopen
          </Button>
        )}
      </div>
    </li>
  );
}
