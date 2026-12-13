/**
 * Website embed forms (0029).
 *
 *   * forms.kind is 'hosted' unless set, members may set it when they make
 *     a form, but never change it afterwards (no UPDATE grant).
 *   * form_responses.origin / external_id: one response per submission id
 *     and form (a retried submit can't make a second one); the same id on
 *     another form is fine; members can't write either column.
 *   * An embed response still belongs to its form's account (0020 guard).
 *   * One deal per embed response: deals.lead_id is unique (0028) and the
 *     lead is unique per response (0020).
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
const SNAPSHOT = JSON.stringify({ sections: [] });

beforeAll(async () => {
  c = await openTestTransaction();
  fx = await seedFixture(c);
});

afterAll(async () => {
  await closeTestTransaction(c);
});

const publicId = () => `e${Math.random().toString(36).slice(2, 14).padEnd(15, 'x')}`;

async function embedForm(accountId: string): Promise<string> {
  const { rows } = await c.query(
    `INSERT INTO forms (account_id, public_id, title, kind, status, published_schema, version)
     VALUES ($1, $2, 'Website form', 'embed', 'published', $3, 1) RETURNING id`,
    [accountId, publicId(), SNAPSHOT]
  );
  return rows[0].id;
}

const insertResponse = (accountId: string, formId: string, externalId: string | null) =>
  `INSERT INTO form_responses (account_id, form_id, form_version, schema_snapshot, origin, external_id)
   VALUES ('${accountId}', '${formId}', 1, '${SNAPSHOT}', 'embed', ${externalId === null ? 'NULL' : `'${externalId}'`}) RETURNING id`;

describe('forms.kind', () => {
  it("defaults to 'hosted' and only allows hosted or embed", async () => {
    const { rows } = await c.query('SELECT kind FROM forms WHERE id = $1', [fx.A.ids.forms]);
    expect(rows[0].kind).toBe('hosted');
    const o = await asPrincipal(c, service, (cc) =>
      attempt(cc, `INSERT INTO forms (account_id, public_id, title, kind) VALUES ($1, $2, 'x', 'iframe')`, [fx.A.accountId, publicId()])
    );
    expect(o.status === 'error' && o.code === '23514', describeOutcome(o)).toBe(true);
  });

  it('an admin creates an embed form with their own client', async () => {
    const o = await asPrincipal(c, user(fx.A.members.admin), (cc) =>
      attempt(
        cc,
        `INSERT INTO forms (account_id, public_id, title, kind, status, published_schema, version)
         VALUES ($1, $2, 'Website form', 'embed', 'published', $3, 1) RETURNING id`,
        [fx.A.accountId, publicId(), SNAPSHOT]
      )
    );
    expect(o.status === 'ok' && o.rowCount, describeOutcome(o)).toBe(1);
  });

  it('nobody but the service role changes the kind afterwards', async () => {
    const o = await asPrincipal(c, user(fx.A.members.owner), (cc) =>
      attempt(cc, `UPDATE forms SET kind = 'embed' WHERE id = $1`, [fx.A.ids.forms])
    );
    expect(o.status === 'error' && o.code === PRIVILEGE_ERROR, describeOutcome(o)).toBe(true);
  });

  it("an agent cannot create one (forms are admins' work)", async () => {
    const o = await asPrincipal(c, user(fx.A.members.agent), (cc) =>
      attempt(
        cc,
        `INSERT INTO forms (account_id, public_id, title, kind) VALUES ($1, $2, 'x', 'embed') RETURNING id`,
        [fx.A.accountId, publicId()]
      )
    );
    expect(o.status === 'ok' && o.rowCount === 1, describeOutcome(o)).toBe(false);
  });
});

describe('form_responses.external_id', () => {
  let formA: string;
  let formA2: string;
  beforeAll(async () => {
    formA = await embedForm(fx.A.accountId);
    formA2 = await embedForm(fx.A.accountId);
    await c.query(insertResponse(fx.A.accountId, formA, 'sub_abcdefgh'));
  });

  it('a repeat of the same submission id on the same form is refused', async () => {
    const o = await asPrincipal(c, service, (cc) => attempt(cc, insertResponse(fx.A.accountId, formA, 'sub_abcdefgh')));
    expect(o.status === 'error' && o.code === '23505', describeOutcome(o)).toBe(true);
  });

  it('the same id on another form, and responses without one, are fine', async () => {
    const other = await asPrincipal(c, service, (cc) => attempt(cc, insertResponse(fx.A.accountId, formA2, 'sub_abcdefgh')));
    expect(other.status === 'ok' && other.rowCount, describeOutcome(other)).toBe(1);
    const none = await asPrincipal(c, service, async (cc) => {
      await cc.query(insertResponse(fx.A.accountId, formA, null));
      return attempt(cc, insertResponse(fx.A.accountId, formA, null));
    });
    expect(none.status === 'ok' && none.rowCount, describeOutcome(none)).toBe(1);
  });

  it('refuses a malformed id and an unknown origin', async () => {
    const bad = await asPrincipal(c, service, (cc) => attempt(cc, insertResponse(fx.A.accountId, formA, "x'; --")));
    expect(bad.status, describeOutcome(bad)).toBe('error');
    const origin = await asPrincipal(c, service, (cc) =>
      attempt(
        cc,
        `INSERT INTO form_responses (account_id, form_id, form_version, schema_snapshot, origin) VALUES ($1, $2, 1, $3, 'api')`,
        [fx.A.accountId, formA, SNAPSHOT]
      )
    );
    expect(origin.status === 'error' && origin.code === '23514', describeOutcome(origin)).toBe(true);
  });

  it("an embed response still belongs to its form's account", async () => {
    const o = await asPrincipal(c, service, (cc) => attempt(cc, insertResponse(fx.B.accountId, formA, 'sub_crossacct')));
    expect(o.status === 'error' && o.code === '23514', describeOutcome(o)).toBe(true);
  });

  it.each(['external_id', 'origin'])('an owner cannot rewrite form_responses.%s', async (column) => {
    const o = await asPrincipal(c, user(fx.A.members.owner), (cc) =>
      attempt(cc, `UPDATE form_responses SET ${column} = ${column} WHERE form_id = $1`, [formA])
    );
    expect(o.status === 'error' && o.code === PRIVILEGE_ERROR, describeOutcome(o)).toBe(true);
  });

  it("another workspace's members can't read the responses", async () => {
    const o = await asPrincipal(c, user(fx.B.members.owner), (cc) =>
      attempt(cc, 'SELECT id FROM form_responses WHERE form_id = $1', [formA])
    );
    expect(o.status === 'ok' && o.rowCount, describeOutcome(o)).toBe(0);
  });
});

describe('one deal per embed response', () => {
  it('a second deal for the same response lead is refused', async () => {
    const formId = await embedForm(fx.A.accountId);
    const { rows: resp } = await c.query(insertResponse(fx.A.accountId, formId, 'sub_dealonce'));
    const { rows: lead } = await c.query(
      `INSERT INTO meta_leads (account_id, source, created_time, email, form_response_id, website_form_id)
       VALUES ($1, 'website_form', now(), 'nophone@example.com', $2, $3) RETURNING id`,
      [fx.A.accountId, resp[0].id, formId]
    );
    const deal = `INSERT INTO deals (account_id, user_id, pipeline_id, stage_id, title, lead_id, form_id, contact_id)
                  VALUES ($1, $2, $3, $4, 'Website deal', $5, $6, NULL)`;
    const args = [fx.A.accountId, fx.A.members.owner.userId, fx.A.ids.pipelines, fx.A.ids.pipeline_stages, lead[0].id, formId];
    // A lead with no phone (no contact) still gets its deal.
    const first = await asPrincipal(c, service, async (cc) => {
      const o = await attempt(cc, deal, args);
      if (o.status !== 'ok') return o;
      return attempt(cc, deal, args);
    });
    expect(first.status === 'error' && first.code === '23505', describeOutcome(first)).toBe(true);
  });
});
