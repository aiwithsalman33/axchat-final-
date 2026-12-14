/**
 * Website forms, server webhook and blocked requests (0032).
 *
 *   * form_webhook_secrets: no member reads it (not even the owner, not
 *     even the hash) or writes it; the service role does. A secret belongs
 *     to one form of one account (guard trigger); only a SHA-256 hex hash
 *     fits.
 *   * form_rejections: admins and owners read their own workspace's;
 *     agents, viewers and the other workspace see none; no member writes,
 *     edits or deletes one; a row must belong to its form's account; the
 *     reason and method are checked.
 *   * form_responses.origin accepts 'webhook' and still refuses others.
 *   * forms.embed_last_rejected_*: members read, only the service role
 *     writes, and the reason is checked.
 */
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asPrincipal,
  attempt,
  closeTestTransaction,
  describeOutcome,
  openTestTransaction,
  PRIVILEGE_ERROR,
  type Principal,
} from './harness';
import { seedFixture, type Fixture, type Member } from './fixture';

let c: Client;
let fx: Fixture;
const user = (m: Member): Principal => ({ kind: 'user', userId: m.userId, label: m.label });
const service: Principal = { kind: 'service' };
const HASH = 'c'.repeat(64);

beforeAll(async () => {
  c = await openTestTransaction();
  fx = await seedFixture(c);
});

afterAll(async () => {
  await closeTestTransaction(c);
});

async function rejection(accountId: string, formId: string): Promise<string> {
  const { rows } = await c.query(
    `INSERT INTO form_rejections (account_id, form_id, method, reason, origin)
     VALUES ($1, $2, 'webhook', 'bad_secret', NULL) RETURNING id`,
    [accountId, formId]
  );
  return rows[0].id;
}

describe('form_webhook_secrets', () => {
  it('no member reads it, not even the owner (not even the hash)', async () => {
    for (const m of [fx.A.members.owner, fx.A.members.admin, fx.A.members.agent, fx.A.members.viewer, fx.B.members.owner]) {
      const o = await asPrincipal(c, user(m), (cc) =>
        attempt(cc, 'SELECT secret_hash FROM form_webhook_secrets WHERE form_id = $1', [fx.A.ids.forms])
      );
      expect(o.status === 'error' && o.code === PRIVILEGE_ERROR, `${m.label}: ${describeOutcome(o)}`).toBe(true);
    }
  });

  it('no member writes, replaces or deletes one', async () => {
    for (const [sql, params] of [
      [`INSERT INTO form_webhook_secrets (form_id, account_id, secret_hash) VALUES ($1, $2, $3)`, [fx.A.ids.forms, fx.A.accountId, HASH]],
      ['UPDATE form_webhook_secrets SET secret_hash = $2 WHERE form_id = $1', [fx.A.ids.forms, HASH]],
      ['DELETE FROM form_webhook_secrets WHERE form_id = $1', [fx.A.ids.forms]],
    ] as const) {
      const o = await asPrincipal(c, user(fx.A.members.owner), (cc) => attempt(cc, sql, [...params]));
      expect(o.status === 'error' && o.code === PRIVILEGE_ERROR, describeOutcome(o)).toBe(true);
    }
  });

  it('the service role replaces a form’s secret; one row per form', async () => {
    const o = await asPrincipal(c, service, (cc) =>
      attempt(
        cc,
        `INSERT INTO form_webhook_secrets (form_id, account_id, secret_hash) VALUES ($1, $2, $3)
         ON CONFLICT (form_id) DO UPDATE SET secret_hash = EXCLUDED.secret_hash`,
        [fx.A.ids.forms, fx.A.accountId, HASH]
      )
    );
    expect(o.status === 'ok', describeOutcome(o)).toBe(true);
    const { rows } = await c.query('SELECT secret_hash FROM form_webhook_secrets WHERE form_id = $1', [fx.A.ids.forms]);
    expect(rows).toEqual([{ secret_hash: HASH }]);
  });

  it('a secret can’t point at another workspace’s form', async () => {
    const o = await asPrincipal(c, service, (cc) =>
      attempt(
        cc,
        `INSERT INTO form_webhook_secrets (form_id, account_id, secret_hash) VALUES ($1, $2, $3)
         ON CONFLICT (form_id) DO UPDATE SET account_id = EXCLUDED.account_id`,
        [fx.B.ids.forms, fx.A.accountId, HASH]
      )
    );
    expect(o.status === 'error' && o.code === '23514', describeOutcome(o)).toBe(true);
  });

  it('only a SHA-256 hex hash fits (never a plaintext secret)', async () => {
    for (const bad of ['whsec_' + 'x'.repeat(43), 'C'.repeat(64), 'c'.repeat(63)]) {
      const o = await asPrincipal(c, service, (cc) =>
        attempt(cc, 'UPDATE form_webhook_secrets SET secret_hash = $2 WHERE form_id = $1', [fx.A.ids.forms, bad])
      );
      expect(o.status === 'error' && o.code === '23514', `${bad}: ${describeOutcome(o)}`).toBe(true);
    }
  });
});

describe('form_rejections', () => {
  it('admins and owners read their own workspace’s; agents, viewers and the other workspace see none', async () => {
    const id = await rejection(fx.A.accountId, fx.A.ids.forms);
    for (const [m, n] of [
      [fx.A.members.owner, 1],
      [fx.A.members.admin, 1],
      [fx.A.members.agent, 0],
      [fx.A.members.viewer, 0],
      [fx.B.members.owner, 0],
    ] as const) {
      const o = await asPrincipal(c, user(m), (cc) => attempt(cc, 'SELECT id FROM form_rejections WHERE id = $1', [id]));
      expect(o.status === 'ok' && o.rowCount, `${m.label}: ${describeOutcome(o)}`).toBe(n);
    }
  });

  it('no member writes, edits or deletes one', async () => {
    const id = await rejection(fx.A.accountId, fx.A.ids.forms);
    for (const [sql, params] of [
      [`INSERT INTO form_rejections (account_id, form_id, method, reason) VALUES ($1, $2, 'script', 'spam')`, [fx.A.accountId, fx.A.ids.forms]],
      [`UPDATE form_rejections SET reason = 'spam' WHERE id = $1`, [id]],
      ['DELETE FROM form_rejections WHERE id = $1', [id]],
    ] as const) {
      const o = await asPrincipal(c, user(fx.A.members.owner), (cc) => attempt(cc, sql, [...params]));
      expect(o.status === 'error' && o.code === PRIVILEGE_ERROR, describeOutcome(o)).toBe(true);
    }
  });

  it('a row must belong to its form’s account', async () => {
    const o = await asPrincipal(c, service, (cc) =>
      attempt(cc, `INSERT INTO form_rejections (account_id, form_id, method, reason) VALUES ($1, $2, 'script', 'spam')`, [
        fx.A.accountId,
        fx.B.ids.forms,
      ])
    );
    expect(o.status === 'error' && o.code === '23514', describeOutcome(o)).toBe(true);
  });

  it('checks the reason, the method, the origin length and the IP hash', async () => {
    for (const [cols, vals] of [
      ['method, reason', `'script', 'nope'`],
      ['method, reason', `'email', 'spam'`],
      ['method, reason, origin', `'script', 'spam', repeat('a', 301)`],
      ['method, reason, ip_hash', `'script', 'spam', '203.0.113.9'`],
    ]) {
      const o = await asPrincipal(c, service, (cc) =>
        attempt(cc, `INSERT INTO form_rejections (account_id, form_id, ${cols}) VALUES ($1, $2, ${vals})`, [fx.A.accountId, fx.A.ids.forms])
      );
      expect(o.status === 'error' && o.code === '23514', `${vals}: ${describeOutcome(o)}`).toBe(true);
    }
  });
});

describe('form_responses.origin', () => {
  it('accepts webhook and still refuses anything else', async () => {
    const ok = await asPrincipal(c, service, (cc) =>
      attempt(cc, `UPDATE form_responses SET origin = 'webhook' WHERE id = $1`, [fx.A.ids.form_responses])
    );
    expect(ok.status === 'ok' && ok.rowCount, describeOutcome(ok)).toBe(1);
    const bad = await asPrincipal(c, service, (cc) =>
      attempt(cc, `UPDATE form_responses SET origin = 'zapier' WHERE id = $1`, [fx.A.ids.form_responses])
    );
    expect(bad.status === 'error' && bad.code === '23514', describeOutcome(bad)).toBe(true);
  });

  it('members can’t change it', async () => {
    const o = await asPrincipal(c, user(fx.A.members.owner), (cc) =>
      attempt(cc, `UPDATE form_responses SET origin = 'embed' WHERE id = $1`, [fx.A.ids.form_responses])
    );
    expect(o.status === 'error' && o.code === PRIVILEGE_ERROR, describeOutcome(o)).toBe(true);
  });
});

describe('forms.embed_last_rejected_*', () => {
  it('members read them; only the service role writes them; the reason is checked', async () => {
    const read = await asPrincipal(c, user(fx.A.members.viewer), (cc) =>
      attempt(cc, 'SELECT embed_last_rejected_at, embed_last_rejected_reason FROM forms WHERE id = $1', [fx.A.ids.forms])
    );
    expect(read.status === 'ok' && read.rowCount, describeOutcome(read)).toBe(1);

    const write = await asPrincipal(c, user(fx.A.members.owner), (cc) =>
      attempt(cc, `UPDATE forms SET embed_last_rejected_at = now(), embed_last_rejected_reason = 'spam' WHERE id = $1`, [fx.A.ids.forms])
    );
    expect(write.status === 'error' && write.code === PRIVILEGE_ERROR, describeOutcome(write)).toBe(true);

    const svc = await asPrincipal(c, service, (cc) =>
      attempt(cc, `UPDATE forms SET embed_last_rejected_at = now(), embed_last_rejected_reason = 'bad_secret' WHERE id = $1`, [fx.A.ids.forms])
    );
    expect(svc.status === 'ok' && svc.rowCount, describeOutcome(svc)).toBe(1);

    const bad = await asPrincipal(c, service, (cc) =>
      attempt(cc, `UPDATE forms SET embed_last_rejected_reason = 'nope' WHERE id = $1`, [fx.A.ids.forms])
    );
    expect(bad.status === 'error' && bad.code === '23514', describeOutcome(bad)).toBe(true);
  });
});
