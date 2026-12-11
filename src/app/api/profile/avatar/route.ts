// ============================================================
// /api/profile/avatar — the signed-in user's own profile photo.
//
//   POST   — upload/replace (multipart, field `file`): PNG, JPEG, WebP
//            or GIF up to 2 MB. Answers { ok, avatar_url }.
//   DELETE — remove it.
//
// The image itself is served by /api/profile/avatar/<user_id>.
// ============================================================

import { NextResponse } from 'next/server';
import { headers } from 'next/headers';

import { isSameOrigin } from '@/lib/api/same-origin';
import { getNativeSessionUser } from '@/lib/auth/native/session';
import { authPool } from '@/lib/auth/native/db';
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit';
import { logoError, readImageUpload, sniffImageMime } from '@/lib/account-logo/server';
import { AVATAR_MAX_BYTES, removeAvatar, saveAvatar } from '@/lib/avatars/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function signedIn() {
  return getNativeSessionUser(await headers()).catch(() => null);
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return logoError('forbidden', 403);
  const user = await signedIn();
  if (!user) return logoError('forbidden', 401);
  const limit = checkRateLimit(`avatar:${user.id}`, RATE_LIMITS.adminAction);
  if (!limit.success) return rateLimitResponse(limit);

  const parsed = await readImageUpload(request, { maxBytes: AVATAR_MAX_BYTES, sniff: sniffImageMime });
  if (!parsed.ok) return parsed.response;

  try {
    const url = await saveAvatar(authPool(), user.id, parsed.bytes, parsed.mime);
    return NextResponse.json({ ok: true, avatar_url: url }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('[avatar] upload failed:', err);
    return logoError('unexpected', 500);
  }
}

export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) return logoError('forbidden', 403);
  const user = await signedIn();
  if (!user) return logoError('forbidden', 401);
  const limit = checkRateLimit(`avatar:${user.id}`, RATE_LIMITS.adminAction);
  if (!limit.success) return rateLimitResponse(limit);

  try {
    await removeAvatar(authPool(), user.id);
    return NextResponse.json({ ok: true, avatar_url: null }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('[avatar] removal failed:', err);
    return logoError('unexpected', 500);
  }
}
