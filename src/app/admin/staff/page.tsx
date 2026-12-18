// /admin/staff: staff users, i.e. people a main user invited into their
// workspace (and approved, or is still to approve). Kept apart from main
// users. ?owner=<user id> narrows the list to one main user's staff.
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ChevronRight, X } from 'lucide-react';

import { FilterTabs, Pagination } from '@/components/admin/filter-tabs';
import { SearchBox } from '@/components/admin/search-box';
import {
  EmptyState,
  PageHeader,
  Panel,
  RolePill,
  StatusPill,
  UserAvatar,
} from '@/components/admin/ui';
import { requireAdminPage } from '@/lib/admin/guard';
import { fmtDate, fmtRelative } from '@/lib/admin/format';
import {
  USERS_PAGE_SIZE,
  isUuid,
  listStaff,
  parseStaffFilter,
  type StaffFilter,
} from '@/lib/admin/queries';
import { authPool } from '@/lib/auth/native/db';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Staff users' };

const LABELS: Record<StaffFilter, string> = {
  all: 'All',
  active: 'Active',
  waiting: 'Waiting for main user',
  disabled: 'Disabled',
};

export default async function AdminStaffPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();
  const sp = await searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]?.[0] : sp[k]) as string | undefined;
  const q = one('q') ?? '';
  const filter = parseStaffFilter(one('filter'));
  const page = Math.max(1, Number(one('page')) || 1);
  const ownerParam = one('owner');
  const owner = ownerParam && isUuid(ownerParam) ? ownerParam : null;

  const pool = authPool();
  const [{ rows, total, counts }, ownerRow] = await Promise.all([
    listStaff(pool, { q, filter, page, mainUserId: owner }),
    owner
      ? pool
          .query<{ name: string; email: string }>('SELECT name, email FROM auth.users WHERE id = $1', [owner])
          .then((r) => r.rows[0] ?? null)
      : Promise.resolve(null),
  ]);
  const params = { q: q || undefined, filter, owner: owner ?? undefined };

  return (
    <>
      <PageHeader
        title="Staff users"
        description="People a main user invited into their workspace. The main user approves them and chooses what they can see; you can still verify, disable or delete them here."
      />

      {owner ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Staff of</span>
          <Link href={`/admin/users/${owner}`} className="font-medium text-foreground hover:underline">
            {ownerRow ? ownerRow.name || ownerRow.email : 'unknown user'}
          </Link>
          {ownerRow?.name ? <span className="text-muted-foreground">{ownerRow.email}</span> : null}
          <Link
            href="/admin/staff"
            className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-3" /> Show all staff
          </Link>
        </div>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FilterTabs
          basePath="/admin/staff"
          current={filter}
          params={params}
          options={(Object.keys(LABELS) as StaffFilter[]).map((f) => ({ value: f, label: LABELS[f], count: counts[f] }))}
        />
        <Suspense fallback={null}>
          <SearchBox />
        </Suspense>
      </div>

      <Panel bodyClassName="p-0">
        {rows.length === 0 ? (
          <div className="p-4">
            <EmptyState>{q ? `No staff match “${q}”.` : 'No staff users in this view.'}</EmptyState>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Staff user</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="hidden px-4 py-2.5 font-medium md:table-cell">Main user</th>
                  <th className="hidden px-4 py-2.5 font-medium md:table-cell">Workspace</th>
                  <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Role</th>
                  <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Last active</th>
                  <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Joined</th>
                  <th className="w-8 px-2 py-2.5"><span className="sr-only">Open</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((u) => (
                  <tr key={u.id} className="group relative transition-colors hover:bg-muted/40">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <UserAvatar name={u.name} email={u.email} />
                        <div className="min-w-0">
                          <Link
                            href={`/admin/users/${u.id}`}
                            className="block truncate font-medium text-foreground after:absolute after:inset-0 after:content-[''] focus-visible:outline-none group-focus-within:underline"
                          >
                            {u.name || u.email}
                          </Link>
                          <span className="block truncate text-xs text-muted-foreground">{u.email}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill verified={u.email_verified} approved={u.approved} disabled={!!u.disabled_at} teamApproval={!!u.requested_workspace} />
                    </td>
                    <td className="hidden max-w-52 px-4 py-3 md:table-cell">
                      {u.main_user_id ? (
                        <Link href={`/admin/users/${u.main_user_id}`} className="relative z-10 block truncate text-foreground hover:underline" title={u.main_user_email ?? undefined}>
                          {u.main_user_name || u.main_user_email}
                          <span className="block truncate text-xs text-muted-foreground">{u.main_user_email}</span>
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="hidden max-w-44 px-4 py-3 text-muted-foreground md:table-cell">
                      <span className="block truncate">{u.staff_workspace ?? '—'}</span>
                    </td>
                    <td className="hidden px-4 py-3 sm:table-cell">
                      <RolePill role={u.requested_workspace ? null : u.account_role} />
                    </td>
                    <td className="hidden px-4 py-3 whitespace-nowrap text-muted-foreground lg:table-cell">{fmtRelative(u.last_seen_at)}</td>
                    <td className="hidden px-4 py-3 whitespace-nowrap text-muted-foreground lg:table-cell">{fmtDate(u.created_at)}</td>
                    <td className="px-2 py-3 text-muted-foreground"><ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Pagination basePath="/admin/staff" page={page} pageSize={USERS_PAGE_SIZE} total={total} params={params} />
    </>
  );
}
