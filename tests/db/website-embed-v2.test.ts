/**
 * Website embed forms, second pass (0031).
 *
 *   * forms.embed_last_seen_at / _origin: members read them, only the
 *     service role writes them (the ping route).
 *   * form_responses.is_test / merged_at and meta_leads.is_test: default
 *     false / null; members can't set them.
 *   * form_audit_events: admins and owners read their own workspace's
 *     events; agents and viewers see none; no member writes, edits or
 *     deletes one; an event must belong to its form's account; details
 *     must be a small object.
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

beforeAll(async () => {
  c = await openTestTransaction();
  fx = await seedFixture(c);
});

afterAll(async () => {
  await closeTestTransaction(c);
});

async function auditEvent(accountId: string, formId: string, actorId: string | null): Promise<string> {
  const { rows } = await c.query(
    `INSERT INTO form_audit_events (account_id, form_id, actor_id, action, details)
     VALUES ($1, $2, $3, 'rotate', '{}'::jsonb) RETURNING id`,
    [accountId, formId, actorId]
  );
  return rows[0].id;
}

describe('forms.embed_last_seen_*', () => {
  it('members read them; only the service role writes them', async () => {
    const read = await asPrincipal(c, user(fx.A.members.viewer), (cc) =>
      attempt(cc, 'SELECT embed_last_seen_at, embed_last_seen_origin FROM forms WHERE id = $1', [fx.A.ids.forms])
    );
    expect(read.status === 'ok' && read.rowCount, describeOutcome(read)).toBe(1);

    const write = await asPrincipal(c, user(fx.A.members.owner), (cc) =>
      attempt(cc, `UPDATE forms SET embed_last_seen_at = now(), embed_last_seen_origin = 'https://x.example' WHERE id = $1`, [fx.A.ids.forms])
    );
    expect(write.status === 'error' && write.code === PRIVILEGE_ERROR, describeOutcome(write)).toBe(true);

    const svc = await asPrincipal(c, service, (cc) =>
      attempt(cc, `UPDATE forms SET embed_last_seen_at = now(), embed_last_seen_origin = 'https://x.example' WHERE id = $1`, [fx.A.ids.forms])
    );
    expect(svc.status === 'ok' && svc.rowCount, describeOutcome(svc)).toBe(1);
  });

  it('refuses an over-long origin', async () => {
    const o = await asPrincipal(c, service, (cc) =>
      attempt(cc, `UPDATE forms SET embed_last_seen_origin = repeat('a', 301) WHERE id = $1`, [fx.A.ids.forms])
    );
    expect(o.status === 'error' && o.code === '23514', describeOutcome(o)).toBe(true);
  });
});

describe('is_test and merged_at', () => {
  it('default to false and null', async () => {
    const { rows } = await c.query('SELECT is_test, merged_at FROM form_responses WHERE id = $1', [fx.A.ids.form_responses]);
    expect(rows[0]).toEqual({ is_test: false, merged_at: null });
    const { rows: leads } = await c.query('SELECT is_test FROM meta_leads WHERE id = $1', [fx.A.ids.meta_leads]);
    expect(leads[0].is_test).toBe(false);
  });

  it('members cannot set them', async () => {
    for (const sql of [
      'UPDATE form_responses SET is_test = true WHERE id = $1',
      'UPDATE form_responses SET merged_at = now() WHERE id = $1',
    ]) {
      const o = await asPrincipal(c, user(fx.A.members.owner), (cc) => attempt(cc, sql, [fx.A.ids.form_responses]));
      expect(o.status === 'error' && o.code === PRIVILEGE_ERROR, describeOutcome(o)).toBe(true);
    }
  });
});

describe('form_audit_events', () => {
  it('admins and owners read their own workspace’s events; agents, viewers and the other workspace see none', async () => {
    const id = await auditEvent(fx.A.accountId, fx.A.ids.forms, fx.A.members.owner.userId);
    for (const [m, n] of [
      [fx.A.members.owner, 1],
      [fx.A.members.admin, 1],
      [fx.A.members.agent, 0],
      [fx.A.members.viewer, 0],
      [fx.B.members.owner, 0],
    ] as const) {
      const o = await asPrincipal(c, user(m), (cc) => attempt(cc, 'SELECT id FROM form_audit_events WHERE id = $1', [id]));
      expect(o.status === 'ok' && o.rowCount, `${m.label}: ${describeOutcome(o)}`).toBe(n);
    }
  });

  it('no member writes, edits or deletes an event', async () => {
    const id = await auditEvent(fx.A.accountId, fx.A.ids.forms, null);
    for (const [sql, params] of [
      [`INSERT INTO form_audit_events (account_id, form_id, action) VALUES ($1, $2, 'edit')`, [fx.A.accountId, fx.A.ids.forms]],
      [`UPDATE form_audit_events SET action = 'edit' WHERE id = $1`, [id]],
      ['DELETE FROM form_audit_events WHERE id = $1', [id]],
    ] as const) {
      const o = await asPrincipal(c, user(fx.A.members.owner), (cc) => attempt(cc, sql, [...params]));
      expect(o.status === 'error' && o.code === PRIVILEGE_ERROR, describeOutcome(o)).toBe(true);
    }
  });

  it("an event belongs to its form's account, even for the service role", async () => {
    const o = await asPrincipal(c, service, (cc) =>
      attempt(cc, `INSERT INTO form_audit_events (account_id, form_id, action) VALUES ($1, $2, 'edit')`, [fx.A.accountId, fx.B.ids.forms])
    );
    expect(o.status === 'error' && o.code === '23514', describeOutcome(o)).toBe(true);
  });

  it('refuses an unknown action and details that are not a small object', async () => {
    for (const [action, details] of [
      ['export', '{}'],
      ['edit', '[]'],
      ['edit', JSON.stringify({ keys: Array.from({ length: 400 }, (_, i) => `setting_${i}_${(i * 7919).toString(36)}`) })],
    ]) {
      const o = await asPrincipal(c, service, (cc) =>
        attempt(cc, `INSERT INTO form_audit_events (account_id, form_id, action, details) VALUES ($1, $2, $3, $4::jsonb)`, [
          fx.A.accountId,
          fx.A.ids.forms,
          action,
          details,
        ])
      );
      expect(o.status === 'error' && o.code === '23514', describeOutcome(o)).toBe(true);
    }
  });

  it('goes with its form', async () => {
    const { rows } = await c.query(
      `INSERT INTO forms (account_id, public_id, title) VALUES ($1, $2, 'Temp') RETURNING id`,
      [fx.A.accountId, `t${Math.random().toString(36).slice(2, 14).padEnd(15, 'x')}`]
    );
    const id = await auditEvent(fx.A.accountId, rows[0].id, null);
    await c.query('DELETE FROM forms WHERE id = $1', [rows[0].id]);
    const { rowCount } = await c.query('SELECT 1 FROM form_audit_events WHERE id = $1', [id]);
    expect(rowCount).toBe(0);
  });
});
