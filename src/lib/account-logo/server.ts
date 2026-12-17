/**
 * Workspace logo: storage and HTTP helpers. Server-only (uses the
 * service-role pool, which bypasses RLS: every query here is keyed by
 * account_id, and callers decide who may touch which account).
 *
 * Bytes live in public.account_logos (migration 0024);
 * accounts.logo_updated_at mirrors whether one exists and when it
 * last changed. The theme colour is accounts.brand_color. A workspace
 * changes either one through a single request a platform admin approves
 * (public.account_logo_requests, migrations 0025 and 0036).
 */
import { NextResponse } from 'next/server';
import type { Pool, PoolClient } from 'pg';

import { normalizeBrandColor } from '@/lib/brand-color';
import { readCappedBytes } from '@/lib/whatsapp/webhook-body';
import { LOGO_MAX_BYTES, type LogoErrorCode, type LogoMime } from './shared';

/** Multipart overhead allowed on top of the file itself. */
const ENVELOPE_BYTES = 64 * 1024;

export function logoError(code: LogoErrorCode, status: number): NextResponse {
  return NextResponse.json({ ok: false, code }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export type ImageMime = LogoMime | 'image/gif';

/**
 * The image type from the file's first bytes, or null when it is not a
 * PNG, JPEG, WebP or GIF. The declared Content-Type is never trusted.
 * SVG is never recognised (it can carry script).
 */
export function sniffImageMime(b: Uint8Array): ImageMime | null {
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 &&
      (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61) { // GIF87a / GIF89a
    return 'image/gif';
  }
  return sniffLogoMime(b);
}

/**
 * The image type from the file's first bytes, or null when it is not a
 * PNG, JPEG or WebP. The declared Content-Type is never trusted.
 */
export function sniffLogoMime(b: Uint8Array): LogoMime | null {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
      b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) {
    return 'image/png';
  }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 12 &&
      b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && // RIFF
      b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) { // WEBP
    return 'image/webp';
  }
  return null;
}

export type ParsedLogo =
  | { ok: true; bytes: Buffer; mime: LogoMime }
  | { ok: false; response: NextResponse };

export type ParsedImage<M extends ImageMime> =
  | { ok: true; bytes: Buffer; mime: M }
  | { ok: false; response: NextResponse };

/** Read and check a workspace logo upload (PNG/JPEG/WebP, ≤ 1 MB). */
export function readLogoUpload(request: Request): Promise<ParsedLogo> {
  return readImageUpload(request, { maxBytes: LOGO_MAX_BYTES, sniff: sniffLogoMime });
}

/**
 * Read and check a multipart upload with one `file` field: at most
 * `maxBytes`, and an image type `sniff` recognises from its bytes.
 */
export async function readImageUpload<M extends ImageMime>(
  request: Request,
  opts: { maxBytes: number; sniff: (b: Uint8Array) => M | null },
): Promise<ParsedImage<M>> {
  const form = await readUploadForm(request, opts.maxBytes);
  if (!form.ok) return form;
  const f = form.data.get('file');
  if (!(f instanceof File)) return { ok: false, response: logoError('invalid_body', 400) };
  return readImageFile(f, opts);
}

/** The multipart form itself, refused once it outgrows `maxBytes` plus its envelope. */
async function readUploadForm(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; data: FormData } | { ok: false; response: NextResponse }> {
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.startsWith('multipart/form-data')) {
    return { ok: false, response: logoError('invalid_body', 400) };
  }
  const raw = await readCappedBytes(request, maxBytes + ENVELOPE_BYTES);
  if (raw === null) return { ok: false, response: logoError('too_large', 413) };
  try {
    const data = await new Response(new Uint8Array(raw), {
      headers: { 'content-type': contentType },
    }).formData();
    return { ok: true, data };
  } catch {
    return { ok: false, response: logoError('invalid_body', 400) };
  }
}

async function readImageFile<M extends ImageMime>(
  file: File,
  opts: { maxBytes: number; sniff: (b: Uint8Array) => M | null },
): Promise<ParsedImage<M>> {
  if (file.size === 0) return { ok: false, response: logoError('empty', 400) };
  if (file.size > opts.maxBytes) return { ok: false, response: logoError('too_large', 413) };
  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = opts.sniff(bytes);
  if (!mime) return { ok: false, response: logoError('file_type', 415) };
  return { ok: true, bytes, mime };
}

/** What a workspace asks to change. A missing key leaves that part alone. */
export interface BrandingChange {
  /** A new logo, or 'remove' to go back to the product mark. */
  logo?: { bytes: Buffer; mime: LogoMime } | 'remove';
  /** `#rrggbb`, or null for the product default. */
  color?: string | null;
}

/**
 * Read a branding request (multipart): `file` is a new logo, `logo=remove`
 * takes the current one away, `color` is a hex colour or `default`. At
 * least one of them.
 */
export async function readBrandingRequest(
  request: Request,
): Promise<{ ok: true; change: BrandingChange } | { ok: false; response: NextResponse }> {
  const form = await readUploadForm(request, LOGO_MAX_BYTES);
  if (!form.ok) return form;
  const invalid = { ok: false as const, response: logoError('invalid_body', 400) };
  const change: BrandingChange = {};

  const file = form.data.get('file');
  if (file instanceof File) {
    const image = await readImageFile(file, { maxBytes: LOGO_MAX_BYTES, sniff: sniffLogoMime });
    if (!image.ok) return image;
    change.logo = { bytes: image.bytes, mime: image.mime };
  } else if (form.data.get('logo') === 'remove') {
    change.logo = 'remove';
  }

  const color = form.data.get('color');
  if (color !== null) {
    const hex = color === 'default' ? null : normalizeBrandColor(color);
    if (hex === null && color !== 'default') return invalid;
    change.color = hex;
  }

  if (change.logo === undefined && change.color === undefined) return invalid;
  return { ok: true, change };
}

type Db = Pick<Pool, 'query'> | Pick<PoolClient, 'query'>;

export interface StoredLogo {
  data: Buffer;
  mime: string;
  updated_at: string;
}

export async function loadLogo(db: Db, accountId: string): Promise<StoredLogo | null> {
  const { rows } = await db.query<StoredLogo>(
    'SELECT data, mime, updated_at FROM public.account_logos WHERE account_id = $1',
    [accountId],
  );
  return rows[0] ?? null;
}

/** Run `fn` in one transaction on a pooled connection. */
async function inTransaction<T>(pool: Pool, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Write the live logo inside an open transaction. Null: no such workspace. */
async function writeLogo(
  client: PoolClient,
  accountId: string,
  bytes: Buffer,
  mime: string,
  userId: string,
): Promise<string | null> {
  const { rows } = await client.query<{ logo_updated_at: string }>(
    `UPDATE public.accounts SET logo_updated_at = now(), updated_at = now()
      WHERE id = $1 RETURNING logo_updated_at`,
    [accountId],
  );
  if (!rows[0]) return null;
  await client.query(
    `INSERT INTO public.account_logos (account_id, data, mime, updated_by, updated_at)
     VALUES ($1, $2, $3, $4, now())
     ON CONFLICT (account_id) DO UPDATE
       SET data = EXCLUDED.data, mime = EXCLUDED.mime,
           updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`,
    [accountId, bytes, mime, userId],
  );
  return rows[0].logo_updated_at;
}

/**
 * Store (or replace) a workspace's live logo right away (platform
 * admins). Returns the new logo_updated_at, or null when the workspace
 * doesn't exist. Any open request is left alone.
 */
export async function saveLogo(
  pool: Pool,
  accountId: string,
  bytes: Buffer,
  mime: LogoMime,
  userId: string,
): Promise<string | null> {
  // No such workspace: writeLogo changes nothing and returns null.
  return inTransaction(pool, (client) => writeLogo(client, accountId, bytes, mime, userId));
}

// ------------------------------------------------- approval requests

export type BrandingRequestStatus = 'pending' | 'rejected';

/** What the workspace may see about its latest request (no bytes). */
export interface BrandingRequestInfo {
  status: BrandingRequestStatus;
  requested_at: string;
  reviewed_at: string | null;
  review_note: string | null;
  logo_change: 'set' | 'remove' | null;
  color_change: boolean;
  /** The colour asked for; null with color_change means the default. */
  brand_color: string | null;
}

const REQUEST_COLUMNS =
  'status, requested_at, reviewed_at, review_note, logo_change, color_change, brand_color';

export async function loadBrandingRequest(db: Db, accountId: string): Promise<BrandingRequestInfo | null> {
  const { rows } = await db.query<BrandingRequestInfo>(
    `SELECT ${REQUEST_COLUMNS} FROM public.account_logo_requests WHERE account_id = $1`,
    [accountId],
  );
  return rows[0] ?? null;
}

/** The image of a pending request, for previews. */
export async function loadPendingLogo(db: Db, accountId: string): Promise<StoredLogo | null> {
  const { rows } = await db.query<StoredLogo>(
    `SELECT data, mime, requested_at AS updated_at
       FROM public.account_logo_requests
      WHERE account_id = $1 AND status = 'pending' AND data IS NOT NULL`,
    [accountId],
  );
  return rows[0] ?? null;
}

/**
 * Ask for a new logo, a new colour or both (workspace admins). A request
 * that is still pending keeps the part this one doesn't mention, so the
 * platform admin always has a single request to decide on; a rejected
 * one is replaced. Returns the request, or null when the workspace
 * doesn't exist.
 */
export async function submitBrandingRequest(
  db: Db,
  accountId: string,
  change: BrandingChange,
  userId: string,
): Promise<BrandingRequestInfo | null> {
  const logo = change.logo;
  const image = logo && logo !== 'remove' ? logo : null;
  const { rows } = await db.query<BrandingRequestInfo>(
    `INSERT INTO public.account_logo_requests AS r
            (account_id, status, logo_change, data, mime, color_change, brand_color,
             requested_by, requested_at)
     SELECT a.id, 'pending', $2::text, $3::bytea, $4::text, $5::boolean, $6::text, $7::uuid, now()
       FROM public.accounts a WHERE a.id = $1
     ON CONFLICT (account_id) DO UPDATE SET
       logo_change = CASE WHEN $2::text IS NULL AND r.status = 'pending'
                          THEN r.logo_change ELSE EXCLUDED.logo_change END,
       data = CASE WHEN $2::text IS NULL AND r.status = 'pending' THEN r.data ELSE EXCLUDED.data END,
       mime = CASE WHEN $2::text IS NULL AND r.status = 'pending' THEN r.mime ELSE EXCLUDED.mime END,
       color_change = EXCLUDED.color_change OR (r.status = 'pending' AND r.color_change),
       brand_color = CASE WHEN NOT EXCLUDED.color_change AND r.status = 'pending'
                          THEN r.brand_color ELSE EXCLUDED.brand_color END,
       status = 'pending',
       requested_by = EXCLUDED.requested_by, requested_at = EXCLUDED.requested_at,
       reviewed_by = NULL, reviewed_at = NULL, review_note = NULL
     RETURNING ${REQUEST_COLUMNS}`,
    [
      accountId,
      logo === undefined ? null : logo === 'remove' ? 'remove' : 'set',
      image?.bytes ?? null,
      image?.mime ?? null,
      change.color !== undefined,
      change.color ?? null,
      userId,
    ],
  );
  return rows[0] ?? null;
}

/** Withdraw a pending request, or clear a rejection notice. */
export async function clearBrandingRequest(db: Db, accountId: string): Promise<boolean> {
  const { rowCount } = await db.query(
    'DELETE FROM public.account_logo_requests WHERE account_id = $1',
    [accountId],
  );
  return (rowCount ?? 0) > 0;
}

/** What an approval put live. */
export interface AppliedBranding {
  logo: 'set' | 'remove' | null;
  color: boolean;
}

/**
 * Approve the pending request: its logo and colour go live together.
 * `requestedAt` is the version the admin looked at; a request that was
 * changed since (or is gone) is left alone and this returns null.
 */
export async function approveBrandingRequest(
  pool: Pool,
  accountId: string,
  adminId: string,
  requestedAt: string,
): Promise<AppliedBranding | null> {
  return inTransaction(pool, async (client) => {
    const { rows } = await client.query<{
      logo_change: 'set' | 'remove' | null;
      data: Buffer | null;
      mime: string | null;
      color_change: boolean;
      brand_color: string | null;
      requested_by: string | null;
    }>(
      `SELECT logo_change, data, mime, color_change, brand_color, requested_by
         FROM public.account_logo_requests
        WHERE account_id = $1 AND status = 'pending'
          AND date_trunc('milliseconds', requested_at) = $2::timestamptz
        FOR UPDATE`,
      [accountId, requestedAt],
    );
    const req = rows[0];
    if (!req) return null;
    if (req.logo_change === 'set' && req.data && req.mime) {
      await writeLogo(client, accountId, req.data, req.mime, req.requested_by ?? adminId);
    } else if (req.logo_change === 'remove') {
      await deleteLogo(client, accountId);
    }
    if (req.color_change) {
      await client.query(
        'UPDATE public.accounts SET brand_color = $2, updated_at = now() WHERE id = $1',
        [accountId, req.brand_color],
      );
    }
    await client.query('DELETE FROM public.account_logo_requests WHERE account_id = $1', [accountId]);
    return { logo: req.logo_change, color: req.color_change };
  });
}

/**
 * Reject the pending request, logo and colour alike. Returns whether the
 * version the admin looked at was still the one waiting.
 */
export async function rejectBrandingRequest(
  db: Db,
  accountId: string,
  adminId: string,
  note: string | null,
  requestedAt: string,
): Promise<boolean> {
  const { rowCount } = await db.query(
    `UPDATE public.account_logo_requests
        SET status = 'rejected', data = NULL, mime = NULL,
            reviewed_by = $2, reviewed_at = now(), review_note = $3
      WHERE account_id = $1 AND status = 'pending'
        AND date_trunc('milliseconds', requested_at) = $4::timestamptz`,
    [accountId, adminId, note, requestedAt],
  );
  return (rowCount ?? 0) > 0;
}

export interface PendingBrandingRow {
  account_id: string;
  workspace_name: string;
  owner_user_id: string;
  owner_email: string | null;
  requested_by: string | null;
  requester_email: string | null;
  requester_name: string | null;
  requested_at: string;
  /** Size of the new image; null when the logo isn't being replaced. */
  size: number | null;
  logo_change: 'set' | 'remove' | null;
  color_change: boolean;
  /** The colour asked for, and the one in use now (null = default). */
  brand_color: string | null;
  current_color: string | null;
  logo_updated_at: string | null;
}

/** Every pending request, oldest first (admin console). */
export async function listPendingBrandingRequests(db: Db): Promise<PendingBrandingRow[]> {
  const { rows } = await db.query<PendingBrandingRow>(
    `SELECT r.account_id, a.name AS workspace_name, a.owner_user_id,
            o.email AS owner_email, r.requested_by,
            q.email AS requester_email, q.name AS requester_name,
            r.requested_at, octet_length(r.data)::int AS size,
            r.logo_change, r.color_change, r.brand_color,
            a.brand_color AS current_color, a.logo_updated_at
       FROM public.account_logo_requests r
       JOIN public.accounts a ON a.id = r.account_id
       LEFT JOIN auth.users o ON o.id = a.owner_user_id
       LEFT JOIN auth.users q ON q.id = r.requested_by
      WHERE r.status = 'pending'
      ORDER BY r.requested_at`,
  );
  return rows;
}

export async function countPendingBrandingRequests(db: Db): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM public.account_logo_requests WHERE status = 'pending'`,
  );
  return rows[0]?.n ?? 0;
}

/** Remove the live logo inside an open transaction. Returns whether there was one. */
async function deleteLogo(client: PoolClient, accountId: string): Promise<boolean> {
  const { rowCount } = await client.query(
    'DELETE FROM public.account_logos WHERE account_id = $1',
    [accountId],
  );
  await client.query(
    `UPDATE public.accounts SET logo_updated_at = NULL, updated_at = now()
      WHERE id = $1 AND logo_updated_at IS NOT NULL`,
    [accountId],
  );
  return (rowCount ?? 0) > 0;
}

/** Remove a workspace's logo right away (platform admins). Returns whether there was one. */
export async function removeLogo(pool: Pool, accountId: string): Promise<boolean> {
  return inTransaction(pool, (client) => deleteLogo(client, accountId));
}

/**
 * Serve a stored logo. URLs carry `?v=<updated time>`, so a versioned
 * request may be cached for good; an unversioned one is revalidated.
 */
export function logoResponse(logo: StoredLogo | null, versioned: boolean): Response {
  if (!logo) return logoError('not_found', 404);
  return new Response(new Uint8Array(logo.data), {
    status: 200,
    headers: {
      'Content-Type': logo.mime,
      'Content-Length': String(logo.data.length),
      'Cache-Control': versioned ? 'private, max-age=31536000, immutable' : 'private, no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}
