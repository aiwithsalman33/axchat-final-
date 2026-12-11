/**
 * Workspace logo: storage and HTTP helpers. Server-only (uses the
 * service-role pool, which bypasses RLS: every query here is keyed by
 * account_id, and callers decide who may touch which account).
 *
 * Bytes live in public.account_logos (migration 0024);
 * accounts.logo_updated_at mirrors whether one exists and when it
 * last changed.
 */
import { NextResponse } from 'next/server';
import type { Pool, PoolClient } from 'pg';

import { readCappedBytes } from '@/lib/whatsapp/webhook-body';
import { LOGO_MAX_BYTES, type LogoErrorCode, type LogoMime } from './shared';

/** Multipart overhead allowed on top of the file itself. */
const ENVELOPE_BYTES = 64 * 1024;

export function logoError(code: LogoErrorCode, status: number): NextResponse {
  return NextResponse.json({ ok: false, code }, { status, headers: { 'Cache-Control': 'no-store' } });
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

/** Read and check a multipart upload with one `file` field. */
export async function readLogoUpload(request: Request): Promise<ParsedLogo> {
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.startsWith('multipart/form-data')) {
    return { ok: false, response: logoError('invalid_body', 400) };
  }
  const raw = await readCappedBytes(request, LOGO_MAX_BYTES + ENVELOPE_BYTES);
  if (raw === null) return { ok: false, response: logoError('too_large', 413) };

  let file: File;
  try {
    const data = await new Response(new Uint8Array(raw), {
      headers: { 'content-type': contentType },
    }).formData();
    const f = data.get('file');
    if (!(f instanceof File)) return { ok: false, response: logoError('invalid_body', 400) };
    file = f;
  } catch {
    return { ok: false, response: logoError('invalid_body', 400) };
  }

  if (file.size === 0) return { ok: false, response: logoError('empty', 400) };
  if (file.size > LOGO_MAX_BYTES) return { ok: false, response: logoError('too_large', 413) };
  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = sniffLogoMime(bytes);
  if (!mime) return { ok: false, response: logoError('file_type', 415) };
  return { ok: true, bytes, mime };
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

/**
 * Store (or replace) a workspace's logo. Returns the new
 * logo_updated_at, or null when the workspace doesn't exist.
 */
export async function saveLogo(
  pool: Pool,
  accountId: string,
  bytes: Buffer,
  mime: LogoMime,
  userId: string,
): Promise<string | null> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{ logo_updated_at: string }>(
      `UPDATE public.accounts SET logo_updated_at = now(), updated_at = now()
        WHERE id = $1 RETURNING logo_updated_at`,
      [accountId],
    );
    if (!rows[0]) {
      await client.query('ROLLBACK');
      return null;
    }
    await client.query(
      `INSERT INTO public.account_logos (account_id, data, mime, updated_by, updated_at)
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (account_id) DO UPDATE
         SET data = EXCLUDED.data, mime = EXCLUDED.mime,
             updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at`,
      [accountId, bytes, mime, userId],
    );
    await client.query('COMMIT');
    return rows[0].logo_updated_at;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Remove a workspace's logo. Returns whether there was one. */
export async function removeLogo(pool: Pool, accountId: string): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rowCount } = await client.query(
      'DELETE FROM public.account_logos WHERE account_id = $1',
      [accountId],
    );
    await client.query(
      `UPDATE public.accounts SET logo_updated_at = NULL, updated_at = now()
        WHERE id = $1 AND logo_updated_at IS NOT NULL`,
      [accountId],
    );
    await client.query('COMMIT');
    return (rowCount ?? 0) > 0;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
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
