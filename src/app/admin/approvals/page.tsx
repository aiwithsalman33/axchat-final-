// /admin/approvals: new accounts that confirmed their email and wait for a
// platform admin. They can't sign in until approved (auth.users.approved_at).
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { ApprovalTable } from '@/components/admin/approval-table';
import { Pagination } from '@/components/admin/filter-tabs';
import { SearchBox } from '@/components/admin/search-box';
import { EmptyState, PageHeader, Panel } from '@/components/admin/ui';
import { requireAdminPage } from '@/lib/admin/guard';
import { USERS_PAGE_SIZE, listUsers } from '@/lib/admin/queries';
import { authPool } from '@/lib/auth/native/db';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Account approvals' };

export default async function AdminApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();
  const sp = await searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]?.[0] : sp[k]) as string | undefined;
  const q = one('q') ?? '';
  const page = Math.max(1, Number(one('page')) || 1);
  const { rows, total } = await listUsers(authPool(), { q, filter: 'approval', page });

  return (
    <>
      <PageHeader
        title="Account approvals"
        description="New accounts can't sign in until you approve them. They get an email when you do."
      />

      <div className="flex justify-end">
        <Suspense fallback={null}>
          <SearchBox placeholder="Search by name or email" />
        </Suspense>
      </div>

      <Panel bodyClassName="p-0">
        {rows.length === 0 ? (
          <div className="p-4">
            <EmptyState>{q ? `No waiting accounts match “${q}”.` : 'No accounts are waiting for approval.'}</EmptyState>
          </div>
        ) : (
          <ApprovalTable
            rows={rows.map((r) => ({
              id: r.id,
              email: r.email,
              name: r.name,
              created_at: new Date(r.created_at).toISOString(),
              account_name: r.account_name,
            }))}
          />
        )}
      </Panel>

      <Pagination basePath="/admin/approvals" page={page} pageSize={USERS_PAGE_SIZE} total={total} params={{ q: q || undefined }} />
    </>
  );
}
