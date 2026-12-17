// ============================================================
// /admin layout: platform admin console (operators of this deployment).
//
// Gate: a valid session whose user is in auth.platform_admins; everyone
// else gets a plain 404 (the console's existence isn't advertised).
// Each page and every server action checks again (src/lib/admin/guard.ts):
// this layout is the first fence, not the only one.
// ============================================================
import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { AdminShell } from '@/components/admin/admin-shell';
import { IntlProvider } from '@/components/intl-provider';
import { countPendingBrandingRequests } from '@/lib/account-logo/server';
import { requireAdminPage } from '@/lib/admin/guard';
import { countAwaitingApproval } from '@/lib/admin/queries';
import { countOpenTickets } from '@/lib/support/tickets';
import { authPool } from '@/lib/auth/native/db';
import { brand } from '@/config/brand';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: { default: `Admin · ${brand.name}`, template: `%s · Admin · ${brand.name}` },
  robots: { index: false, follow: false, nocache: true },
};

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await requireAdminPage();
  const [{ rows }, pendingApprovals, pendingLogos, openTickets] = await Promise.all([
    authPool().query<{ n: number }>(
      'SELECT count(*)::int AS n FROM auth.users WHERE NOT email_verified AND disabled_at IS NULL'
    ),
    countAwaitingApproval(authPool()),
    countPendingBrandingRequests(authPool()),
    countOpenTickets(authPool()),
  ]);
  return (
    <IntlProvider>
      <AdminShell user={{ name: user.name, email: user.email }} pendingCount={rows[0]?.n ?? 0} pendingApprovals={pendingApprovals} pendingLogos={pendingLogos} openTickets={openTickets}>
        {children}
      </AdminShell>
    </IntlProvider>
  );
}
