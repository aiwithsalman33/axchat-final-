/**
 * Profile photos (migration 0027). Server-only: runs on the service-role
 * pool, which bypasses RLS, so callers decide whose photo they touch.
 *
 * The photo's URL (/api/profile/avatar/<user_id>?v=<ms>) is written to
 * account_members.avatar_url, which every avatar in the UI already reads.
 */
import type { Pool, PoolClient } from 'pg';

import type { ImageMime } from '@/lib/account-logo/server';

type Db = Pick<Pool, 'query'> | Pick<PoolClient, 'query'>;

/** Largest accepted photo (matches the DB check and the profile form). */
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;

export function avatarUrl(userId: string, updatedAt: Date | string): string {
  return `/api/profile/avatar/${encodeURIComponent(userId)}?v=${new Date(updatedAt).getTime()}`;
}

export interface StoredAvatar {
  data: Buffer;
  mime: string;
  updated_at: string;
}

export async function loadAvatar(db: Db, userId: string): Promise<StoredAvatar | null> {
  const { rows } = await db.query<StoredAvatar>(
    'SELECT data, mime, updated_at FROM public.profile_avatars WHERE user_id = $1',
    [userId],
  );
  return rows[0] ?? null;
}

/** Store (or replace) a user's photo; returns its new URL. */
export async function saveAvatar(pool: Pool, userId: string, bytes: Buffer, mime: ImageMime): Promise<string> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{ updated_at: Date }>(
      `INSERT INTO public.profile_avatars (user_id, data, mime, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (user_id) DO UPDATE
         SET data = EXCLUDED.data, mime = EXCLUDED.mime, updated_at = EXCLUDED.updated_at
       RETURNING updated_at`,
      [userId, bytes, mime],
    );
    const url = avatarUrl(userId, rows[0].updated_at);
    await client.query(
      'UPDATE public.account_members SET avatar_url = $2, updated_at = now() WHERE user_id = $1',
      [userId, url],
    );
    await client.query('COMMIT');
    return url;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Remove a user's photo. */
export async function removeAvatar(pool: Pool, userId: string): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM public.profile_avatars WHERE user_id = $1', [userId]);
    await client.query(
      'UPDATE public.account_members SET avatar_url = NULL, updated_at = now() WHERE user_id = $1',
      [userId],
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** True when `viewerId` may see `userId`'s photo: themselves or a teammate. */
export async function canSeeAvatar(db: Db, viewerId: string, userId: string): Promise<boolean> {
  if (viewerId === userId) return true;
  const { rows } = await db.query<{ ok: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM public.account_members v
         JOIN public.account_members u ON u.account_id = v.account_id
        WHERE v.user_id = $1 AND u.user_id = $2
     ) AS ok`,
    [viewerId, userId],
  );
  return rows[0]?.ok === true;
}
