// ============================================================
// /api/account/logo — the caller's own live workspace logo (GET, any
// member). Changing it goes through /api/account/branding and a platform
// admin's approval; platform admins manage any workspace's logo directly
// through /api/admin/workspaces/<id>/logo.
// ============================================================

import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account';
import { authPool } from '@/lib/auth/native/db';
import { loadLogo, logoResponse } from '@/lib/account-logo/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const ctx = await getCurrentAccount();
    const versioned = new URL(request.url).searchParams.has('v');
    return logoResponse(await loadLogo(authPool(), ctx.accountId), versioned);
  } catch (err) {
    return toErrorResponse(err);
  }
}
