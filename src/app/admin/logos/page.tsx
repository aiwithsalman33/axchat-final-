// /admin/logos: workspace logos waiting for approval. A workspace admin's
// upload only goes live once a platform admin approves it here.
import type { Metadata } from 'next';

import { LogoReviewCard } from '@/components/admin/logo-review-card';
import { EmptyState, PageHeader, Panel } from '@/components/admin/ui';
import { listPendingLogoRequests } from '@/lib/account-logo/server';
import { requireAdminPage } from '@/lib/admin/guard';
import { fmtRelative } from '@/lib/admin/format';
import { authPool } from '@/lib/auth/native/db';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Logo approvals' };

const iso = (v: string | Date | null): string | null =>
  v == null ? null : v instanceof Date ? v.toISOString() : String(v);

export default async function AdminLogosPage() {
  await requireAdminPage();
  const rows = await listPendingLogoRequests(authPool());

  return (
    <>
      <PageHeader
        title="Logo approvals"
        description="Workspaces' new logos wait here. Approve one to make it live, or reject it with a note."
      />
      <Panel
        title={`Waiting for approval (${rows.length})`}
        description="Oldest first."
        bodyClassName="p-0"
      >
        {rows.length === 0 ? (
          <div className="p-4">
            <EmptyState>No logos are waiting for approval.</EmptyState>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <LogoReviewCard
                key={r.account_id}
                item={{
                  accountId: r.account_id,
                  workspaceName: r.workspace_name,
                  ownerUserId: r.owner_user_id,
                  ownerEmail: r.owner_email,
                  requester: r.requester_name || r.requester_email,
                  requestedAt: iso(r.requested_at)!,
                  requestedAgo: fmtRelative(r.requested_at),
                  sizeKb: Math.max(1, Math.round(r.size / 1024)),
                  logoUpdatedAt: iso(r.logo_updated_at),
                }}
              />
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
