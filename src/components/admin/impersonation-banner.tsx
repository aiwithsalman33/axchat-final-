// Shown across the user panel while a platform admin is viewing as a user.
import { cookies } from 'next/headers';
import { Eye } from 'lucide-react';

import { stopImpersonating } from '@/app/admin/impersonate-actions';

export async function ImpersonationBanner() {
  const jar = await cookies();
  if (!jar.get('wacrm.admin_return')) return null;
  const raw = jar.get('wacrm.impersonating')?.value ?? '';
  let email = raw;
  try {
    email = decodeURIComponent(raw);
  } catch {}

  return (
    <div className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-3 bg-status-warning-bg px-4 py-2 text-sm text-status-warning">
      <Eye className="size-4" />
      <span>
        Admin view: you are signed in as <strong>{email || 'a user'}</strong>.
      </span>
      <form action={stopImpersonating}>
        <button type="submit" className="rounded-md border border-current px-2.5 py-0.5 text-xs font-semibold hover:bg-background/40">
          Return to admin
        </button>
      </form>
    </div>
  );
}
