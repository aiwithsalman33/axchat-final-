'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Ban, UserCheck } from 'lucide-react';

import { approveUsers, setUserDisabled, type ActionResult } from '@/app/admin/actions';
import { UserAvatar } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { fmtDateTime, fmtRelative } from '@/lib/admin/format';

export interface ApprovalRow {
  id: string;
  email: string;
  name: string;
  created_at: string;
  account_name: string | null;
}

export function ApprovalTable({ rows }: { rows: ApprovalRow[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  // The list refreshes by itself: only count rows that are still shown.
  const selected = rows.filter((r) => picked.has(r.id)).map((r) => r.id);
  const allSelected = selected.length === rows.length;

  const run = (id: string | null, fn: () => Promise<ActionResult>) => {
    setBusyId(id);
    start(async () => {
      const res = await fn();
      setBusyId(null);
      if (res.ok) {
        toast.success(res.message);
        setPicked(new Set());
        router.refresh();
      } else toast.error(res.error);
    });
  };

  const toggle = (id: string, on: boolean) =>
    setPicked((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <Checkbox
            checked={allSelected}
            indeterminate={!allSelected && selected.length > 0}
            onCheckedChange={(v) => setPicked(v === true ? new Set(rows.map((r) => r.id)) : new Set())}
            aria-label="Select all accounts on this page"
          />
          {selected.length > 0 ? `${selected.length} selected` : 'Select all'}
        </label>
        <Button size="sm" disabled={pending || selected.length === 0} onClick={() => run(null, () => approveUsers(selected))}>
          <UserCheck /> Approve selected
        </Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="w-10 px-4 py-2.5"><span className="sr-only">Select</span></th>
              <th className="px-4 py-2.5 font-medium">User</th>
              <th className="hidden px-4 py-2.5 font-medium md:table-cell">Signed up</th>
              <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Workspace</th>
              <th className="px-4 py-2.5 text-right font-medium">Decision</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-muted/30">
                <td className="px-4 py-3">
                  <Checkbox
                    className="flex"
                    checked={picked.has(r.id)}
                    onCheckedChange={(v) => toggle(r.id, v === true)}
                    aria-label={`Select ${r.email}`}
                  />
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <UserAvatar name={r.name} email={r.email} size="sm" />
                    <div className="min-w-0">
                      <Link href={`/admin/users/${r.id}`} className="block truncate font-medium text-foreground hover:underline">
                        {r.name || r.email}
                      </Link>
                      <span className="block truncate text-xs text-muted-foreground">{r.email}</span>
                    </div>
                  </div>
                </td>
                <td className="hidden px-4 py-3 whitespace-nowrap text-muted-foreground md:table-cell" title={fmtDateTime(r.created_at)}>
                  {fmtRelative(r.created_at)}
                </td>
                <td className="hidden max-w-48 truncate px-4 py-3 text-muted-foreground lg:table-cell">{r.account_name ?? '—'}</td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={pending}
                      onClick={() => run(r.id, () => setUserDisabled(r.id, true))}
                      title="Blocks sign-in. You can enable the user again on their page."
                    >
                      <Ban /> <span className="hidden sm:inline">Reject</span>
                    </Button>
                    <Button size="sm" disabled={pending} onClick={() => run(r.id, () => approveUsers([r.id]))}>
                      <UserCheck /> {busyId === r.id ? 'Working…' : 'Approve'}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
