/**
 * Staff accounts: approved by their own workspace, not by the platform.
 *
 * Someone who signs up through a workspace's invite link claims the
 * invitation right away (claimInvitation, from the sign-up hook in
 * auth.ts). They can't sign in until an owner or admin of that workspace
 * approves them in Settings → Team members (approveStaffRequest), which
 * also makes them a member with the invitation's role. They never appear
 * in the platform admin's approval queue (migration 0037).
 *
 * Server-only. Every function takes the service-role pool (authPool) and
 * scopes its writes to the workspace the caller manages.
 */
import type { Pool, PoolClient } from 'pg';

import { hashInviteToken } from '@/lib/auth/invitations';

type Db = Pick<Pool, 'query'> | Pick<PoolClient, 'query'>;

/**
 * The invite token in a sign-up's callbackURL (`/login?verified=1&invite=…`,
 * set by the sign-up page), or null.
 */
export function inviteTokenFromCallback(callbackURL: unknown): string | null {
  if (typeof callbackURL !== 'string' || !callbackURL) return null;
  try {
    const token = new URL(callbackURL, 'http://localhost').searchParams.get('invite');
    return token && token.length <= 200 ? token : null;
  } catch {
    return null;
  }
}

/**
 * Claim an invitation for a user who just signed up with it. Only a
 * valid, unused, unclaimed invitation, and only one per user. Returns the
 * workspace id, or null when nothing was claimed (they are then an
 * ordinary new account, approved by a platform admin).
 */
export async function claimInvitation(
  db: Db,
  userId: string,
  token: string
): Promise<string | null> {
  const { rows } = await db.query<{ account_id: string }>(
    `UPDATE public.account_invitations i
        SET claimed_by_user_id = $1, claimed_at = now()
      WHERE i.token_hash = $2
        AND i.accepted_at IS NULL
        AND i.claimed_by_user_id IS NULL
        AND i.expires_at > now()
        AND NOT EXISTS (
          SELECT 1 FROM public.account_invitations o
           WHERE o.claimed_by_user_id = $1 AND o.accepted_at IS NULL)
        AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = $1 AND u.approved_at IS NULL)
      RETURNING i.account_id`,
    [userId, hashInviteToken(token)]
  );
  return rows[0]?.account_id ?? null;
}

/** Someone waiting for a workspace to approve them. */
export interface StaffRequest {
  invitation_id: string;
  user_id: string;
  name: string;
  email: string;
  email_verified: boolean;
  role: string;
  label: string | null;
  claimed_at: string;
  /** Features they get when approved; null = all (migration 0038). */
  allowed_features: string[] | null;
}

/** The workspace's open requests, oldest first. */
export async function listStaffRequests(db: Db, accountId: string): Promise<StaffRequest[]> {
  const { rows } = await db.query<StaffRequest>(
    `SELECT i.id AS invitation_id, u.id AS user_id, u.name, u.email, u.email_verified,
            i.role::text AS role, i.label, i.claimed_at, i.allowed_features
       FROM public.account_invitations i
       JOIN auth.users u ON u.id = i.claimed_by_user_id
      WHERE i.account_id = $1 AND i.accepted_at IS NULL AND u.disabled_at IS NULL
      ORDER BY i.claimed_at, i.id`,
    [accountId]
  );
  return rows;
}

async function inTransaction<T>(pool: Pool, fn: (c: PoolClient) => Promise<T>): Promise<T> {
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

interface OpenClaim {
  token_hash: string;
  user_id: string;
  email: string;
  name: string;
}

async function lockClaim(c: PoolClient, accountId: string, invitationId: string): Promise<OpenClaim | null> {
  const { rows } = await c.query<OpenClaim>(
    `SELECT i.token_hash, u.id AS user_id, u.email, u.name
       FROM public.account_invitations i
       JOIN auth.users u ON u.id = i.claimed_by_user_id
      WHERE i.id = $1 AND i.account_id = $2 AND i.accepted_at IS NULL
        AND u.disabled_at IS NULL
      FOR UPDATE OF i, u`,
    [invitationId, accountId]
  );
  return rows[0] ?? null;
}

/**
 * Approve a request: the person joins the workspace with the invitation's
 * role (redeem_invitation, run as them) and can sign in. `features`, when
 * given, replaces the features chosen on the invitation (null = all);
 * redeeming hands them to the new member (migration 0038). Returns who
 * was approved, or null when the request no longer exists.
 */
export async function approveStaffRequest(
  pool: Pool,
  accountId: string,
  invitationId: string,
  features?: readonly string[] | null
): Promise<{ user_id: string; email: string; name: string } | null> {
  return inTransaction(pool, async (c) => {
    const claim = await lockClaim(c, accountId, invitationId);
    if (!claim) return null;
    if (features !== undefined) {
      await c.query('UPDATE public.account_invitations SET allowed_features = $2 WHERE id = $1', [
        invitationId,
        features,
      ]);
    }
    await c.query(`SELECT set_config('app.user_id', $1, true)`, [claim.user_id]);
    await c.query('SELECT public.redeem_invitation($1)', [claim.token_hash]);
    await c.query(`SELECT set_config('app.user_id', '', true)`);
    await c.query(
      `UPDATE auth.users SET approved_at = coalesce(approved_at, now()), updated_at = now() WHERE id = $1`,
      [claim.user_id]
    );
    return { user_id: claim.user_id, email: claim.email, name: claim.name };
  });
}

/**
 * Reject a request: the sign-up is removed (the person never got in, so
 * there is nothing of theirs to keep) along with the invitation. They can
 * be invited again. Returns whether there was a request.
 */
export async function rejectStaffRequest(
  pool: Pool,
  accountId: string,
  invitationId: string
): Promise<boolean> {
  return inTransaction(pool, async (c) => {
    const claim = await lockClaim(c, accountId, invitationId);
    if (!claim) return false;
    await c.query('DELETE FROM public.account_invitations WHERE id = $1', [invitationId]);
    // Only a sign-up that was never let in: not approved, not a platform
    // admin, owning nothing but the empty personal workspace sign-up made.
    const { rows } = await c.query<{ deletable: boolean }>(
      `SELECT (u.approved_at IS NULL
               AND NOT EXISTS (SELECT 1 FROM auth.platform_admins p WHERE p.user_id = u.id)
               AND NOT EXISTS (SELECT 1 FROM public.account_members m
                                WHERE m.user_id = u.id AND m.account_role <> 'owner')
               AND NOT EXISTS (SELECT 1 FROM public.account_members m
                                JOIN public.accounts a ON a.id = m.account_id
                               WHERE a.owner_user_id = u.id AND m.user_id <> u.id)) AS deletable
         FROM auth.users u WHERE u.id = $1`,
      [claim.user_id]
    );
    if (rows[0]?.deletable) {
      await c.query('DELETE FROM public.accounts WHERE owner_user_id = $1', [claim.user_id]);
      await c.query('DELETE FROM auth.users WHERE id = $1', [claim.user_id]);
    }
    return true;
  });
}
