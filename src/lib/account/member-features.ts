/**
 * Server-only: set which features a workspace member can see
 * (account_members.allowed_features, migration 0038).
 *
 * Members can't write the column themselves (a trigger blocks it for the
 * app role), so this runs on the service-role pool after the route has
 * checked the caller is an owner or admin. The same rules as changing a
 * role apply: not your own access, not the owner's, and only in your own
 * workspace.
 */
import type { Pool } from 'pg';

export type SetFeaturesResult = 'ok' | 'self' | 'owner' | 'not_found';

export async function setMemberFeatures(
  pool: Pick<Pool, 'query'>,
  accountId: string,
  callerId: string,
  userId: string,
  features: readonly string[] | null
): Promise<SetFeaturesResult> {
  if (userId === callerId) return 'self';
  const { rows } = await pool.query<{ account_role: string; updated: boolean }>(
    `WITH target AS (
       SELECT user_id, account_role::text AS account_role
         FROM public.account_members
        WHERE account_id = $1 AND user_id = $2
     ), upd AS (
       UPDATE public.account_members m
          SET allowed_features = $3, updated_at = now()
         FROM target
        WHERE m.user_id = target.user_id AND m.account_id = $1
          AND target.account_role <> 'owner'
       RETURNING m.user_id
     )
     SELECT target.account_role, EXISTS (SELECT 1 FROM upd) AS updated FROM target`,
    [accountId, userId, features]
  );
  const row = rows[0];
  if (!row) return 'not_found';
  if (row.account_role === 'owner') return 'owner';
  return row.updated ? 'ok' : 'not_found';
}
