// /admin/logos: workspaces' logo and theme colour requests. A workspace
// admin's change only goes live once a platform admin approves it here;
// one decision covers the logo and the colour.
import type { Metadata } from 'next';

import { BrandingReviewCard } from '@/components/admin/branding-review-card';
import { EmptyState, PageHeader, Panel } from '@/components/admin/ui';
import { listPendingBrandingRequests } from '@/lib/account-logo/server';
import { requireAdminPage } from '@/lib/admin/guard';
import { fmtRelative } from '@/lib/admin/format';
import { authPool } from '@/lib/auth/native/db';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Logo & theme approvals' };

const iso = (v: string | Date | null): string | null =>
  v == null ? null : v instanceof Date ? v.toISOString() : String(v);

export default async function AdminLogosPage() {
  await requireAdminPage();
  const rows = await listPendingBrandingRequests(authPool());

  return (
    <>
      <PageHeader
        title="Logo & theme approvals"
        description="Workspaces' new logos and theme colours wait here. One approval puts the whole request live; or reject it with a note."
      />
      <Panel
        title={`Waiting for approval (${rows.length})`}
        description="Oldest first."
        bodyClassName="p-0"
      >
        {rows.length === 0 ? (
          <div className="p-4">
            <EmptyState>No logo or theme changes are waiting for approval.</EmptyState>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <BrandingReviewCard
                key={r.account_id}
                item={{
                  accountId: r.account_id,
                  workspaceName: r.workspace_name,
                  ownerUserId: r.owner_user_id,
                  ownerEmail: r.owner_email,
                  requester: r.requester_name || r.requester_email,
                  requestedAt: iso(r.requested_at)!,
                  requestedAgo: fmtRelative(r.requested_at),
                  logoChange: r.logo_change,
                  sizeKb: r.size == null ? null : Math.max(1, Math.round(r.size / 1024)),
                  logoUpdatedAt: iso(r.logo_updated_at),
                  colorChange: r.color_change,
                  requestedColor: r.brand_color,
                  currentColor: r.current_color,
                }}
              />
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
