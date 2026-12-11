// ============================================================
// /api/admin/workspaces/<accountId>/logo — any workspace's logo, for
// platform admins (the /admin console).
//
//   GET    — the live image; ?pending=1 for the one awaiting approval.
//   POST   — upload/replace (multipart, field `file`).
//   DELETE — remove it.
//
// Changes are written to auth.admin_audit_log against the workspace
// owner, so they show up in that user's admin history.
// ============================================================

import { NextResponse } from 'next/server';

import { getAdminSession } from '@/lib/admin/guard';
import { isUuid } from '@/lib/admin/queries';
import { authPool } from '@/lib/auth/native/db';
import { isSameOrigin } from '@/lib/api/same-origin';
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit';
import {
  loadLogo,
  loadPendingLogo,
  logoError,
  logoResponse,
  readLogoUpload,
  removeLogo,
  saveLogo,
} from '@/lib/account-logo/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

interface Workspace {
  id: string;
  name: string;
  owner_user_id: string;
  owner_email: string | null;
}

async function loadWorkspace(id: string): Promise<Workspace | null> {
  if (!isUuid(id)) return null;
  const { rows } = await authPool().query<Workspace>(
    `SELECT a.id, a.name, a.owner_user_id, u.email AS owner_email
       FROM public.accounts a
       LEFT JOIN auth.users u ON u.id = a.owner_user_id
      WHERE a.id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

async function audit(
  admin: { id: string; email: string },
  action: string,
  ws: Workspace,
) {
  await authPool().query(
    `INSERT INTO auth.admin_audit_log
       (admin_user_id, admin_email, action, target_user_id, target_email, details)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      admin.id,
      admin.email,
      action,
      ws.owner_user_id,
      ws.owner_email,
      JSON.stringify({ workspace_id: ws.id, workspace_name: ws.name }),
    ],
  );
}

export async function GET(request: Request, { params }: Ctx) {
  const { user, admin } = await getAdminSession();
  if (!user || !admin) return logoError('forbidden', 403);
  const { id } = await params;
  if (!isUuid(id)) return logoError('not_found', 404);
  try {
    const params = new URL(request.url).searchParams;
    const versioned = params.has('v');
    // ?pending=1: the image waiting for approval (/admin/logos).
    const logo = params.has('pending')
      ? await loadPendingLogo(authPool(), id)
      : await loadLogo(authPool(), id);
    return logoResponse(logo, versioned);
  } catch (err) {
    console.error('[admin] workspace logo read failed:', err);
    return logoError('unexpected', 500);
  }
}

export async function POST(request: Request, { params }: Ctx) {
  if (!isSameOrigin(request)) return logoError('forbidden', 403);
  const { user, admin } = await getAdminSession();
  if (!user || !admin) return logoError('forbidden', 403);
  const limit = checkRateLimit(`platform-admin:logo:${user.id}`, RATE_LIMITS.adminAction);
  if (!limit.success) return rateLimitResponse(limit);

  try {
    const ws = await loadWorkspace((await params).id);
    if (!ws) return logoError('not_found', 404);

    const parsed = await readLogoUpload(request);
    if (!parsed.ok) return parsed.response;

    const logoUpdatedAt = await saveLogo(authPool(), ws.id, parsed.bytes, parsed.mime, user.id);
    if (!logoUpdatedAt) return logoError('not_found', 404);
    await audit(user, 'workspace.logo_set', ws);
    return NextResponse.json({ ok: true, logo_updated_at: logoUpdatedAt });
  } catch (err) {
    console.error('[admin] workspace logo upload failed:', err);
    return logoError('unexpected', 500);
  }
}

export async function DELETE(request: Request, { params }: Ctx) {
  if (!isSameOrigin(request)) return logoError('forbidden', 403);
  const { user, admin } = await getAdminSession();
  if (!user || !admin) return logoError('forbidden', 403);
  const limit = checkRateLimit(`platform-admin:logo:${user.id}`, RATE_LIMITS.adminAction);
  if (!limit.success) return rateLimitResponse(limit);

  try {
    const ws = await loadWorkspace((await params).id);
    if (!ws) return logoError('not_found', 404);
    if (await removeLogo(authPool(), ws.id)) await audit(user, 'workspace.logo_remove', ws);
    return NextResponse.json({ ok: true, logo_updated_at: null });
  } catch (err) {
    console.error('[admin] workspace logo removal failed:', err);
    return logoError('unexpected', 500);
  }
}
