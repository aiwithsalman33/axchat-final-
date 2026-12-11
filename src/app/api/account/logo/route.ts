// ============================================================
// /api/account/logo — the caller's own workspace logo.
//
//   GET    — the live image. Any member of the workspace.
//   POST   — ask for a new logo (multipart, field `file`). Admin+.
//            Nothing changes until a platform admin approves it in
//            /admin/logos; see /api/account/logo/request for its state.
//   DELETE — remove the live logo (no approval needed). Admin+.
//
// Platform admins manage any workspace's logo directly through
// /api/admin/workspaces/<id>/logo.
// ============================================================

import { NextResponse } from 'next/server';

import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account';
import { authPool } from '@/lib/auth/native/db';
import { isSameOrigin } from '@/lib/api/same-origin';
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit';
import {
  loadLogo,
  logoError,
  logoResponse,
  readLogoUpload,
  removeLogo,
  submitLogoRequest,
} from '@/lib/account-logo/server';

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

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return logoError('forbidden', 403);
  try {
    const ctx = await requireRole('admin');
    const limit = checkRateLimit(`admin:logo:${ctx.userId}`, RATE_LIMITS.adminAction);
    if (!limit.success) return rateLimitResponse(limit);

    const parsed = await readLogoUpload(request);
    if (!parsed.ok) return parsed.response;

    const req = await submitLogoRequest(authPool(), ctx.accountId, parsed.bytes, parsed.mime, ctx.userId);
    if (!req) return logoError('not_found', 404);
    return NextResponse.json({ ok: true, pending: true, request: req });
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

    await removeLogo(authPool(), ctx.accountId);
    return NextResponse.json({ ok: true, logo_updated_at: null });
  } catch (err) {
    return toErrorResponse(err);
  }
}
