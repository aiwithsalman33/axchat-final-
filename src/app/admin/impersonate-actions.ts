'use server';

/**
 * "View as user": a platform admin opens the user panel signed in as
 * someone else, then returns to the console.
 *
 * How it works:
 *   - A real session is created for the target user (Better Auth's
 *     internal adapter, so the Redis cache stays in step).
 *   - The admin's own session cookie is parked, unchanged, in an
 *     httpOnly cookie (RETURN_COOKIE); the session cookie is replaced by
 *     a signed cookie for the new session.
 *   - stopImpersonating() deletes the impersonation session and puts the
 *     admin's cookie back.
 * Both directions are written to auth.admin_audit_log.
 */
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { requireAdminAction } from '@/lib/admin/guard';
import { isUuid } from '@/lib/admin/queries';
import { nativeAuth } from '@/lib/auth/native/auth';
import { authPool } from '@/lib/auth/native/db';

const RETURN_COOKIE = 'wacrm.admin_return';
const LABEL_COOKIE = 'wacrm.impersonating';
/** Impersonation sessions are short-lived: one hour. */
const MAX_AGE = 60 * 60;

async function signCookieValue(value: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  const b64 = btoa(String.fromCharCode(...new Uint8Array(sig)));
  // Next encodes cookie values itself when setting them.
  return `${value}.${b64}`;
}

/** Session token from a signed cookie value ("token.signature", URL-encoded). */
function tokenOf(cookieValue: string): string {
  const raw = cookieValue;
  const dot = raw.lastIndexOf('.');
  return dot > 0 ? raw.slice(0, dot) : raw;
}

export async function impersonateUser(userId: string): Promise<{ ok: false; error: string } | void> {
  const admin = await requireAdminAction().catch(() => null);
  if (!admin) return { ok: false, error: 'Admins only.' };
  if (typeof userId !== 'string' || !isUuid(userId)) return { ok: false, error: 'Unknown user.' };
  if (userId === admin.id) return { ok: false, error: "You're already signed in as yourself." };

  const { rows } = await authPool().query<{ email: string; disabled_at: string | null }>(
    'SELECT email, disabled_at FROM auth.users WHERE id = $1',
    [userId]
  );
  const target = rows[0];
  if (!target) return { ok: false, error: 'This user no longer exists.' };
  if (target.disabled_at) return { ok: false, error: 'Enable this account before viewing as them.' };

  const ctx = await nativeAuth().$context;
  const jar = await cookies();
  const sessionCookie = ctx.authCookies.sessionToken;
  const adminCookie = jar.get(sessionCookie.name)?.value;
  if (!adminCookie) return { ok: false, error: 'Your session cookie was not found. Sign in again.' };
  if (jar.get(RETURN_COOKIE)) return { ok: false, error: 'Return to your admin session first.' };

  let session;
  try {
    session = await ctx.internalAdapter.createSession(userId, true, {
      expiresAt: new Date(Date.now() + MAX_AGE * 1000),
    });
  } catch {
    return { ok: false, error: "This user can't sign in yet (not verified or not approved)." };
  }
  if (!session) return { ok: false, error: 'Could not start a session for this user.' };

  const opts = {
    httpOnly: true,
    secure: sessionCookie.attributes.secure,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: MAX_AGE,
  };
  jar.set(RETURN_COOKIE, adminCookie, opts);
  jar.set(LABEL_COOKIE, target.email, opts);
  jar.set(sessionCookie.name, await signCookieValue(session.token, ctx.secret), opts);
  jar.delete(ctx.authCookies.sessionData.name);

  await authPool().query(
    `INSERT INTO auth.admin_audit_log
       (admin_user_id, admin_email, action, target_user_id, target_email, details)
     VALUES ($1, $2, 'user.impersonate', $3, $4, '{}')`,
    [admin.id, admin.email, userId, target.email]
  );
  redirect('/dashboard');
}

export async function stopImpersonating(): Promise<void> {
  const ctx = await nativeAuth().$context;
  const jar = await cookies();
  const sessionCookie = ctx.authCookies.sessionToken;
  const back = jar.get(RETURN_COOKIE)?.value;
  const current = jar.get(sessionCookie.name)?.value;

  if (current && back) {
    await ctx.internalAdapter.deleteSession(tokenOf(current)).catch(() => {});
  }
  jar.delete(RETURN_COOKIE);
  jar.delete(LABEL_COOKIE);
  jar.delete(ctx.authCookies.sessionData.name);
  if (!back) redirect('/login');

  jar.set(sessionCookie.name, back, {
    httpOnly: true,
    secure: sessionCookie.attributes.secure,
    sameSite: 'lax',
    path: '/',
    maxAge: sessionCookie.attributes.maxAge,
  });
  redirect('/admin/users');
}
