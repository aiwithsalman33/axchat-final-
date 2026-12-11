// ============================================================
// /api/profile/avatar/<user_id> — a profile photo, for the user
// themselves, their workspace teammates and platform admins.
// URLs carry ?v=<ms> (see lib/avatars/server.ts), so they cache well.
// ============================================================

import { headers } from 'next/headers';

import { isPlatformAdmin } from '@/lib/auth/native/bootstrap';
import { getNativeSessionUser } from '@/lib/auth/native/session';
import { authPool } from '@/lib/auth/native/db';
import { isUuid } from '@/lib/admin/queries';
import { logoError, logoResponse } from '@/lib/account-logo/server';
import { canSeeAvatar, loadAvatar } from '@/lib/avatars/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ userId: string }> };

export async function GET(request: Request, { params }: Ctx) {
  const { userId } = await params;
  if (!isUuid(userId)) return logoError('not_found', 404);
  const viewer = await getNativeSessionUser(await headers()).catch(() => null);
  if (!viewer) return logoError('forbidden', 401);

  try {
    const pool = authPool();
    const allowed =
      (await canSeeAvatar(pool, viewer.id, userId)) || (await isPlatformAdmin(pool, viewer.id));
    // Same answer for "not allowed" and "no photo": don't confirm who exists.
    if (!allowed) return logoError('not_found', 404);
    const versioned = new URL(request.url).searchParams.has('v');
    return logoResponse(await loadAvatar(pool, userId), versioned);
  } catch (err) {
    console.error('[avatar] read failed:', err);
    return logoError('unexpected', 500);
  }
}
