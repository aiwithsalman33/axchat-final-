// /admin/support: support tickets raised from Settings → Help & support.
// Each one also went to the support WhatsApp number; here they can be
// tracked (open → in progress → resolved) and answered.
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CheckCircle2, Inbox, LifeBuoy, PlayCircle } from 'lucide-react';

import { FilterTabs, Pagination } from '@/components/admin/filter-tabs';
import { SearchBox } from '@/components/admin/search-box';
import { SupportTicketCard } from '@/components/admin/support-ticket-card';
import { EmptyState, PageHeader, Panel, StatTile } from '@/components/admin/ui';
import { requireAdminPage } from '@/lib/admin/guard';
import { fmtDateTime, fmtRelative } from '@/lib/admin/format';
import { authPool } from '@/lib/auth/native/db';
import {
  listTickets,
  TICKET_FILTERS,
  TICKETS_PAGE_SIZE,
  type TicketFilter,
} from '@/lib/support/tickets';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Support' };

export default async function AdminSupportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();
  const sp = await searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]?.[0] : sp[k]) as string | undefined;
  const raw = one('filter');
  const filter: TicketFilter = (TICKET_FILTERS as readonly string[]).includes(raw ?? '')
    ? (raw as TicketFilter)
    : 'open';
  const q = one('q') ?? '';
  const page = Math.max(1, Number(one('page')) || 1);
  const params = { q: q || undefined, filter };

  const { rows, total, counts } = await listTickets(authPool(), { filter, q, page });

  return (
    <>
      <PageHeader
        title="Support"
        description="Requests from Settings → Help & support. Each one was also sent to the support WhatsApp number."
      />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Open" value={counts.open} icon={Inbox} tone="warning" />
        <StatTile label="In progress" value={counts.in_progress} icon={PlayCircle} tone="neutral" />
        <StatTile label="Resolved" value={counts.resolved} icon={CheckCircle2} tone="good" />
        <StatTile label="All tickets" value={counts.all} icon={LifeBuoy} tone="neutral" />
      </section>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FilterTabs
          basePath="/admin/support"
          current={filter}
          params={params}
          options={[
            { value: 'open', label: 'Open', count: counts.open },
            { value: 'in_progress', label: 'In progress', count: counts.in_progress },
            { value: 'resolved', label: 'Resolved', count: counts.resolved },
            { value: 'all', label: 'All', count: counts.all },
          ]}
        />
        <Suspense fallback={null}>
          <SearchBox placeholder="Search subject, name, email, workspace or #number" />
        </Suspense>
      </div>

      <Panel bodyClassName="p-0">
        {rows.length === 0 ? (
          <div className="p-4">
            <EmptyState>
              {filter === 'open' && !q ? 'No open tickets. Everyone is sorted.' : 'No tickets in this view.'}
            </EmptyState>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <SupportTicketCard
                key={r.id}
                ticket={{
                  id: r.id,
                  number: r.number,
                  status: r.status,
                  category: r.category,
                  subject: r.subject,
                  message: r.message,
                  name: r.name,
                  email: r.email,
                  phone: r.phone,
                  userId: r.user_id,
                  workspaceName: r.workspace_name,
                  page: r.page,
                  createdAt: fmtDateTime(r.created_at),
                  createdLabel: `Raised ${fmtRelative(r.created_at)}`,
                  resolvedLabel: r.resolved_at
                    ? `Resolved ${fmtRelative(r.resolved_at)}${r.resolved_by_email ? ` by ${r.resolved_by_email}` : ''}`
                    : null,
                }}
              />
            ))}
          </ul>
        )}
      </Panel>

      <Pagination basePath="/admin/support" page={page} pageSize={TICKETS_PAGE_SIZE} total={total} params={params} />
    </>
  );
}
