// ============================================================
// /api/account/logo/request — the caller's workspace logo request
// (uploads waiting for a platform admin's approval).
//
//   GET           — { request: { status, requested_at, reviewed_at,
//                   review_note } | null }. Any member.
//   GET ?image=1  — the pending image itself, for a preview. Any member.
//   DELETE        — withdraw a pending request, or dismiss a rejection.
//                   Admin+.
// ============================================================

import { NextResponse } from 'next/server';

import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account';
import { authPool } from '@/lib/auth/native/db';
import { isSameOrigin } from '@/lib/api/same-origin';
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit';
import {
  clearLogoRequest,
  loadLogoRequest,
  loadPendingLogo,
  logoError,
  logoResponse,
} from '@/lib/account-logo/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const ctx = await getCurrentAccount();
    const params = new URL(request.url).searchParams;
    if (params.has('image')) {
      return logoResponse(await loadPendingLogo(authPool(), ctx.accountId), params.has('v'));
    }
    const req = await loadLogoRequest(authPool(), ctx.accountId);
    return NextResponse.json({ request: req }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) return logoError('forbidden', 403);
  try {
    const ctx = await requireRole('admin');
    const limit = checkRateLimit(`admin:logo:${ctx.userId}`, RATE_LIMITS.adminAction);
    if (!limit.success) return rateLimitResponse(limit);

    await clearLogoRequest(authPool(), ctx.accountId);
    return NextResponse.json({ ok: true, request: null });
  } catch (err) {
    return toErrorResponse(err);
  }
}
