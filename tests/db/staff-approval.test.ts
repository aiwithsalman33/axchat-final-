/**
 * Staff sign-ups are approved by the workspace that invited them, not by
 * a platform admin (migration 0037, src/lib/auth/native/staff.ts).
 *
 * Drives the real Better Auth handler like auth.native.test.ts: the
 * invite is claimed by the sign-up hook, the sign-in gate answers with
 * the team code, and the workspace approves or rejects. Commits rows;
 * everything it creates is removed in afterAll.
 */
import { randomUUID } from 'node:crypto';
import { Client, type Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SecondaryStorage } from 'better-auth';
import type { EmailMessage, Mailer } from '@/lib/email/mailer';
import {
  ACCOUNT_PENDING_TEAM_APPROVAL_CODE,
  createNativeAuth,
} from '@/lib/auth/native/auth';
import { createAuthPool } from '@/lib/auth/native/db';
import { generateInviteToken } from '@/lib/auth/invitations';
import {
  approveStaffRequest,
  inviteTokenFromCallback,
  listStaffRequests,
  rejectStaffRequest,
} from '@/lib/auth/native/staff';
import { countAwaitingApproval, listStaff, listUsers } from '@/lib/admin/queries';
import { setMemberFeatures } from '@/lib/account/member-features';
import { DATABASE_URL, PRIVILEGE_ERROR, selectedAdapter } from './harness';

type AuthJson = { code?: string; message?: string } & Record<string, unknown>;

const isApp = selectedAdapter().name === 'app';
const ORIGIN = 'http://localhost:3000';
const AUTHENTICATOR_URL =
  process.env.TEST_AUTHENTICATOR_DATABASE_URL ??
  'postgresql://wacrm_authenticator:authpw@127.0.0.1:54340/wacrm';
const PASSWORD = 'S3cure-pass';

function memoryStorage(): SecondaryStorage {
  const m = new Map<string, { v: string; exp: number | null }>();
  const live = (k: string) => {
    const e = m.get(k);
    if (e && e.exp !== null && e.exp < Date.now()) m.delete(k);
    return m.get(k);
  };
  return {
    get: (k) => live(k)?.v ?? null,
    getAndDelete: (k) => {
      const v = live(k)?.v ?? null;
      m.delete(k);
      return v;
    },
    increment: (k, ttl) => {
      const e = live(k);
      const n = e ? Number(e.v) + 1 : 1;
      m.set(k, { v: String(n), exp: e ? e.exp : Date.now() + ttl * 1000 });
      return n;
    },
    set: (k, v, ttl) => void m.set(k, { v, exp: ttl ? Date.now() + ttl * 1000 : null }),
    delete: (k) => void m.delete(k),
  };
}

describe('inviteTokenFromCallback', () => {
  it('reads the invite from the sign-up callback URL', () => {
    expect(inviteTokenFromCallback('/login?verified=1&invite=abc')).toBe('abc');
    expect(inviteTokenFromCallback('/login?verified=1')).toBeNull();
    expect(inviteTokenFromCallback(undefined)).toBeNull();
    expect(inviteTokenFromCallback(`/login?invite=${'x'.repeat(201)}`)).toBeNull();
  });
});

describe.runIf(isApp)('staff approval by the inviting workspace', () => {
  let pool: Pool;
  let admin: Client;
  let auth: ReturnType<typeof createNativeAuth>;
  const outbox: EmailMessage[] = [];
  const createdEmails: string[] = [];
  let ipSeq = 0;
  let owner: { id: string; email: string; accountId: string };

  const mailer: Mailer = { send: async (m) => void outbox.push(m) };
  const email = (tag: string) => {
    const e = `${tag}.${randomUUID().slice(0, 8)}@staff.test`;
    createdEmails.push(e);
    return e;
  };

  async function call(path: string, body?: unknown, method = body ? 'POST' : 'GET') {
    const headers = new Headers({
      'x-real-ip': `10.8.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`,
      origin: ORIGIN,
    });
    if (body) headers.set('content-type', 'application/json');
    const res = await auth.handler(
      new Request(`${ORIGIN}/api/auth${path}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      })
    );
    let json: AuthJson | null = null;
    try {
      json = (await res.clone().json()) as AuthJson;
    } catch {
      /* not JSON */
    }
    return { status: res.status, json };
  }

  async function signUp(tag: string, callbackURL?: string) {
    const addr = email(tag);
    const up = await call('/sign-up/email', { email: addr, password: PASSWORD, name: tag, callbackURL });
    expect(up.status, JSON.stringify(up.json)).toBe(200);
    const msg = [...outbox].reverse().find((m) => m.to === addr);
    const link = new URL(msg!.text.match(/https?:\/\/\S+/)![0]);
    const opened = await call(`${link.pathname.replace(/^\/api\/auth/, '')}${link.search}`, undefined, 'GET');
    expect([200, 302]).toContain(opened.status);
    const { rows } = await admin.query<{ id: string }>('SELECT id FROM auth.users WHERE email = $1', [addr]);
    return { id: rows[0].id, email: addr };
  }

  const signIn = (addr: string) => call('/sign-in/email', { email: addr, password: PASSWORD });

  async function invite(role = 'agent', features: string[] | null = null) {
    const { token, hash } = generateInviteToken();
    const { rows } = await admin.query<{ id: string }>(
      `INSERT INTO account_invitations (account_id, token_hash, role, created_by_user_id, expires_at, allowed_features)
       VALUES ($1, $2, $3, $4, now() + interval '7 days', $5) RETURNING id`,
      [owner.accountId, hash, role, owner.id, features]
    );
    return { token, hash, id: rows[0].id };
  }

  const staffCallback = (token: string) => `/login?verified=1&invite=${token}`;

  beforeAll(async () => {
    pool = createAuthPool(AUTHENTICATOR_URL);
    admin = new Client({ connectionString: DATABASE_URL });
    await admin.connect();
    auth = createNativeAuth({
      pool,
      mailer,
      secret: 'test-secret-test-secret-test-secret-0123',
      baseURL: ORIGIN,
      trustedOrigins: [ORIGIN],
      secondaryStorage: memoryStorage(),
    });
    const o = await signUp('owner');
    await admin.query('UPDATE auth.users SET approved_at = now() WHERE id = $1', [o.id]);
    const { rows } = await admin.query<{ id: string }>('SELECT id FROM accounts WHERE owner_user_id = $1', [o.id]);
    owner = { ...o, accountId: rows[0].id };
  });

  afterAll(async () => {
    if (admin && createdEmails.length) {
      await admin.query(
        `DELETE FROM accounts WHERE owner_user_id IN (SELECT id FROM auth.users WHERE email = ANY($1))`,
        [createdEmails]
      );
      await admin.query('DELETE FROM auth.users WHERE email = ANY($1)', [createdEmails]);
    }
    await admin?.end();
    await pool?.end();
  });

  it('an invited sign-up waits for the workspace, not the platform, and joins once approved', async () => {
    const before = await countAwaitingApproval(pool);
    const inv = await invite('agent');
    const staff = await signUp('staff', staffCallback(inv.token));

    const { rows: claim } = await admin.query(
      'SELECT claimed_by_user_id, claimed_at FROM account_invitations WHERE id = $1',
      [inv.id]
    );
    expect(claim[0].claimed_by_user_id).toBe(staff.id);
    expect(claim[0].claimed_at).not.toBeNull();

    // Not in the platform admin's approval queue.
    expect(await countAwaitingApproval(pool)).toBe(before);
    expect((await listUsers(pool, { filter: 'approval', q: staff.email })).total).toBe(0);
    // Listed as staff of the main user, never among main users.
    const staffRow = await listStaff(pool, { filter: 'waiting', q: staff.email });
    expect(staffRow.total).toBe(1);
    expect(staffRow.rows[0]).toMatchObject({ main_user_id: owner.id, main_user_email: owner.email });
    expect(staffRow.rows[0].requested_workspace).not.toBeNull();
    expect((await listUsers(pool, { q: staff.email })).total).toBe(0);
    expect((await listStaff(pool, { mainUserId: owner.id })).rows.map((r) => r.id)).toContain(staff.id);

    // The link is spent; nobody else can claim it.
    const peek = await admin.query('SELECT public.peek_invitation($1) AS r', [inv.hash]);
    expect(peek.rows[0].r).toMatchObject({ ok: false, reason: 'used' });

    const waiting = await signIn(staff.email);
    expect(waiting.status).toBe(403);
    expect(waiting.json?.code).toBe(ACCOUNT_PENDING_TEAM_APPROVAL_CODE);

    const requests = await listStaffRequests(pool, owner.accountId);
    expect(requests.map((r) => r.user_id)).toEqual([staff.id]);
    expect(requests[0]).toMatchObject({ email: staff.email, role: 'agent', email_verified: true });

    // Another workspace can't approve it.
    expect(await approveStaffRequest(pool, randomUUID(), inv.id)).toBeNull();

    const approved = await approveStaffRequest(pool, owner.accountId, inv.id);
    expect(approved).toMatchObject({ user_id: staff.id, email: staff.email });

    const { rows: member } = await admin.query(
      `SELECT m.account_id, m.account_role::text AS role, u.approved_at
         FROM account_members m JOIN auth.users u ON u.id = m.user_id WHERE m.user_id = $1`,
      [staff.id]
    );
    expect(member).toHaveLength(1);
    expect(member[0]).toMatchObject({ account_id: owner.accountId, role: 'agent' });
    expect(member[0].approved_at).not.toBeNull();
    expect(await listStaffRequests(pool, owner.accountId)).toEqual([]);

    const ok = await signIn(staff.email);
    expect(ok.status, JSON.stringify(ok.json)).toBe(200);
    expect((await listStaff(pool, { filter: 'active', q: staff.email })).rows[0]).toMatchObject({
      account_role: 'agent',
      main_user_id: owner.id,
    });
    expect((await listUsers(pool, { q: staff.email })).total).toBe(0);

    // The main user's row in the platform admin counts their staff.
    const ownerRow = await listUsers(pool, { q: owner.email });
    expect(ownerRow.rows[0]).toMatchObject({ staff_count: 1, staff_waiting: 0 });
  });

  it('rejecting a request removes the sign-up', async () => {
    const inv = await invite('viewer');
    const staff = await signUp('rejected', staffCallback(inv.token));
    const ownerRow = await listUsers(pool, { q: owner.email });
    expect(ownerRow.rows[0].staff_waiting).toBe(1);

    expect(await rejectStaffRequest(pool, randomUUID(), inv.id)).toBe(false);
    expect(await rejectStaffRequest(pool, owner.accountId, inv.id)).toBe(true);

    const { rows } = await admin.query('SELECT 1 FROM auth.users WHERE id = $1', [staff.id]);
    expect(rows).toHaveLength(0);
    const { rows: invRows } = await admin.query('SELECT 1 FROM account_invitations WHERE id = $1', [inv.id]);
    expect(invRows).toHaveLength(0);
    expect(await rejectStaffRequest(pool, owner.accountId, inv.id)).toBe(false);
  });

  it('a sign-up without a valid invite is an ordinary new account for the platform admin', async () => {
    const before = await countAwaitingApproval(pool);
    const u = await signUp('plain', staffCallback('not-a-real-token'));
    expect(await countAwaitingApproval(pool)).toBe(before + 1);
    const res = await signIn(u.email);
    expect(res.json?.code).toBe('ACCOUNT_PENDING_APPROVAL');
  });

  it('a workspace admin cannot point an invitation at somebody else (guard trigger)', async () => {
    const inv = await invite('agent');
    const victim = await signUp('victim');
    await admin.query('BEGIN');
    try {
      await admin.query('SET LOCAL ROLE wacrm_app');
      await admin.query("SELECT set_config('app.user_id', $1, true)", [owner.id]);
      const err = await admin
        .query('UPDATE account_invitations SET claimed_by_user_id = $1, claimed_at = now() WHERE id = $2', [
          victim.id,
          inv.id,
        ])
        .then(() => null, (e: { code?: string }) => e);
      expect(err?.code).toBe(PRIVILEGE_ERROR);
    } finally {
      await admin.query('ROLLBACK');
    }
    // The workspace still sees its own invitation (RLS let the UPDATE reach the trigger).
    const { rows } = await admin.query('SELECT claimed_by_user_id FROM account_invitations WHERE id = $1', [inv.id]);
    expect(rows[0].claimed_by_user_id).toBeNull();
  });

  it('features: chosen on the invite, changed on approval, then by the main user only', async () => {
    const inv = await invite('agent', ['inbox', 'contacts']);
    const staff = await signUp('features', staffCallback(inv.token));
    const [req] = (await listStaffRequests(pool, owner.accountId)).filter((r) => r.user_id === staff.id);
    expect(req.allowed_features).toEqual(['inbox', 'contacts']);

    // The approver narrows it down; redeeming hands it to the member.
    expect(await approveStaffRequest(pool, owner.accountId, inv.id, ['inbox'])).not.toBeNull();
    const features = async (id: string) =>
      (await admin.query('SELECT allowed_features FROM account_members WHERE user_id = $1', [id])).rows[0]
        .allowed_features;
    expect(await features(staff.id)).toEqual(['inbox']);

    // The members API rules.
    expect(await setMemberFeatures(pool, owner.accountId, owner.id, staff.id, ['deals'])).toBe('ok');
    expect(await features(staff.id)).toEqual(['deals']);
    expect(await setMemberFeatures(pool, owner.accountId, owner.id, owner.id, [])).toBe('self');
    expect(await setMemberFeatures(pool, owner.accountId, staff.id, owner.id, [])).toBe('owner');
    expect(await setMemberFeatures(pool, randomUUID(), owner.id, staff.id, [])).toBe('not_found');
    expect(await features(owner.id)).toBeNull();

    // A member can't grant themselves features through their own row.
    await admin.query('BEGIN');
    try {
      await admin.query('SET LOCAL ROLE wacrm_app');
      await admin.query("SELECT set_config('app.user_id', $1, true)", [staff.id]);
      const err = await admin
        .query('UPDATE profiles SET allowed_features = NULL WHERE user_id = $1', [staff.id])
        .then(() => null, (e: { code?: string }) => e);
      expect(err?.code).toBe(PRIVILEGE_ERROR);
    } finally {
      await admin.query('ROLLBACK');
    }
    // They can still edit their own name.
    await admin.query('BEGIN');
    try {
      await admin.query('SET LOCAL ROLE wacrm_app');
      await admin.query("SELECT set_config('app.user_id', $1, true)", [staff.id]);
      const ok = await admin.query("UPDATE profiles SET full_name = 'Renamed' WHERE user_id = $1", [staff.id]);
      expect(ok.rowCount).toBe(1);
    } finally {
      await admin.query('ROLLBACK');
    }
    expect(await features(staff.id)).toEqual(['deals']);
  });
});
