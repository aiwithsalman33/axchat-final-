// ============================================================
// /api/account/branding — the caller's workspace logo and theme colour
// request. Both wait for one platform admin decision in /admin/logos;
// nothing changes for the workspace until then.
//
//   GET           — { request: BrandingRequestInfo | null }. Any member.
//   GET ?image=1  — the pending logo itself, for a preview. Any member.
//   POST          — ask for a change (multipart): `file` a new logo,
//                   `logo=remove` the product mark again, `color` a hex
//                   colour or `default`. Admin+. Added to a request that
//                   is still pending.
//   DELETE        — withdraw a pending request, or dismiss a rejection.
//                   Admin+.
// ============================================================

import { NextResponse } from 'next/server';

import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account';
import { authPool } from '@/lib/auth/native/db';
import { isSameOrigin } from '@/lib/api/same-origin';
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit';
import {
  clearBrandingRequest,
  loadBrandingRequest,
  loadPendingLogo,
  logoError,
  logoResponse,
  readBrandingRequest,
  submitBrandingRequest,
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
    const req = await loadBrandingRequest(authPool(), ctx.accountId);
    return NextResponse.json({ request: req }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return logoError('forbidden', 403);
  try {
    const ctx = await requireRole('admin');
    const limit = checkRateLimit(`admin:logo:${ctx.userId}`, RATE_LIMITS.adminAction);
    if (!limit.success) return rateLimitResponse(limit);

    const parsed = await readBrandingRequest(request);
    if (!parsed.ok) return parsed.response;

    const req = await submitBrandingRequest(authPool(), ctx.accountId, parsed.change, ctx.userId);
    if (!req) return logoError('not_found', 404);
    return NextResponse.json({ ok: true, request: req });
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

    await clearBrandingRequest(authPool(), ctx.accountId);
    return NextResponse.json({ ok: true, request: null });
  } catch (err) {
    return toErrorResponse(err);
  }
}
