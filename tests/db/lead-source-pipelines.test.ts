/**
 * Leads from every source on the Deals board (0030).
 *
 *   * meta_lead_forms.create_deal is on by default; deal_pipeline_id /
 *     deal_stage_id must be the form's own account's pipeline and a stage
 *     of that pipeline, even for the service role, and deleting the
 *     pipeline or stage clears them instead of failing.
 *   * deals.lead_source comes from the deal's lead (same account only),
 *     never from the client, and survives the lead's deletion.
 */
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asPrincipal,
  attempt,
  closeTestTransaction,
  describeOutcome,
  openTestTransaction,
  type Principal,
} from './harness';
import { seedFixture, type Fixture, type Member } from './fixture';

let c: Client;
let fx: Fixture;
const user = (m: Member): Principal => ({ kind: 'user', userId: m.userId, label: m.label });
const service: Principal = { kind: 'service' };
const metaId = () => `${Math.floor(Math.random() * 1e15)}`;

beforeAll(async () => {
  c = await openTestTransaction();
  fx = await seedFixture(c);
});

afterAll(async () => {
  await closeTestTransaction(c);
});

async function pipelineWithStage(accountId: string, userId: string): Promise<{ pipeline: string; stage: string }> {
  const { rows: p } = await c.query(
    `INSERT INTO pipelines (account_id, user_id, name) VALUES ($1, $2, 'Meta leads') RETURNING id`,
    [accountId, userId]
  );
  const { rows: s } = await c.query(
    `INSERT INTO pipeline_stages (pipeline_id, name, position) VALUES ($1, 'New lead', 0) RETURNING id`,
    [p[0].id]
  );
  return { pipeline: p[0].id, stage: s[0].id };
}

async function metaForm(accountId: string): Promise<string> {
  const { rows } = await c.query(
    `INSERT INTO meta_lead_forms (account_id, page_id, form_id, name) VALUES ($1, $2, $3, 'Summer offer') RETURNING id`,
    [accountId, metaId(), metaId()]
  );
  return rows[0].id;
}

async function lead(accountId: string, source: string): Promise<string> {
  const { rows } = await c.query(
    `INSERT INTO meta_leads (account_id, leadgen_id, source, created_time, full_name)
     VALUES ($1, $2, $3, now(), 'Priya') RETURNING id`,
    [accountId, source === 'webhook' ? metaId() : null, source]
  );
  return rows[0].id;
}

const insertDeal = `INSERT INTO deals (account_id, user_id, pipeline_id, stage_id, title, lead_id, form_id, lead_source)
                    VALUES ($1, $2, $3, $4, 'Deal', $5, $6, $7) RETURNING id, lead_source`;

describe('meta_lead_forms deal settings', () => {
  it('opens deals by default, in the first pipeline', async () => {
    const id = await metaForm(fx.A.accountId);
    const { rows } = await c.query('SELECT create_deal, deal_pipeline_id, deal_stage_id FROM meta_lead_forms WHERE id = $1', [id]);
    expect(rows[0]).toEqual({ create_deal: true, deal_pipeline_id: null, deal_stage_id: null });
  });

  it("takes the account's own pipeline and one of its stages", async () => {
    const id = await metaForm(fx.A.accountId);
    const own = await pipelineWithStage(fx.A.accountId, fx.A.members.owner.userId);
    const o = await asPrincipal(c, service, (cc) =>
      attempt(cc, 'UPDATE meta_lead_forms SET deal_pipeline_id = $1, deal_stage_id = $2 WHERE id = $3', [own.pipeline, own.stage, id])
    );
    expect(o.status === 'ok' && o.rowCount, describeOutcome(o)).toBe(1);
  });

  it("refuses another account's pipeline, and a stage of another pipeline", async () => {
    const id = await metaForm(fx.A.accountId);
    const theirs = await pipelineWithStage(fx.B.accountId, fx.B.members.owner.userId);
    const own = await pipelineWithStage(fx.A.accountId, fx.A.members.owner.userId);
    const foreign = await asPrincipal(c, service, (cc) =>
      attempt(cc, 'UPDATE meta_lead_forms SET deal_pipeline_id = $1 WHERE id = $2', [theirs.pipeline, id])
    );
    expect(foreign.status === 'error' && foreign.code === '23514', describeOutcome(foreign)).toBe(true);
    const stage = await asPrincipal(c, service, (cc) =>
      attempt(cc, 'UPDATE meta_lead_forms SET deal_pipeline_id = $1, deal_stage_id = $2 WHERE id = $3', [own.pipeline, theirs.stage, id])
    );
    expect(stage.status === 'error' && stage.code === '23514', describeOutcome(stage)).toBe(true);
  });

  it('members cannot change them (service role only)', async () => {
    const id = await metaForm(fx.A.accountId);
    const o = await asPrincipal(c, user(fx.A.members.owner), (cc) =>
      attempt(cc, 'UPDATE meta_lead_forms SET create_deal = false WHERE id = $1', [id])
    );
    expect(o.status === 'ok' && o.rowCount === 1, describeOutcome(o)).toBe(false);
  });

  it('deleting the stage or the pipeline clears the setting', async () => {
    const id = await metaForm(fx.A.accountId);
    const own = await pipelineWithStage(fx.A.accountId, fx.A.members.owner.userId);
    await c.query('UPDATE meta_lead_forms SET deal_pipeline_id = $1, deal_stage_id = $2 WHERE id = $3', [own.pipeline, own.stage, id]);
    await c.query('DELETE FROM pipeline_stages WHERE id = $1', [own.stage]);
    let { rows } = await c.query('SELECT deal_pipeline_id, deal_stage_id FROM meta_lead_forms WHERE id = $1', [id]);
    expect(rows[0]).toEqual({ deal_pipeline_id: own.pipeline, deal_stage_id: null });
    await c.query('DELETE FROM pipelines WHERE id = $1', [own.pipeline]);
    ({ rows } = await c.query('SELECT deal_pipeline_id, deal_stage_id FROM meta_lead_forms WHERE id = $1', [id]));
    expect(rows[0]).toEqual({ deal_pipeline_id: null, deal_stage_id: null });
  });
});

describe('deals.lead_source', () => {
  const base = () => [fx.A.accountId, fx.A.members.owner.userId, fx.A.ids.pipelines, fx.A.ids.pipeline_stages];

  it.each([
    ['webhook', 'meta'],
    ['website_form', 'website_form'],
    ['manual', 'manual'],
  ])('a %s lead makes a %s deal, whatever the client sends', async (source, expected) => {
    const leadId = await lead(fx.A.accountId, source);
    const o = await asPrincipal(c, user(fx.A.members.agent), (cc) => attempt(cc, insertDeal, [...base(), leadId, null, 'website_form']));
    expect(o.status === 'ok' && o.rows[0].lead_source, describeOutcome(o)).toBe(expected);
  });

  it('a deal added by hand has none, and a client cannot set one', async () => {
    const o = await asPrincipal(c, user(fx.A.members.agent), async (cc) => {
      const ins = await attempt(cc, insertDeal, [...base(), null, null, 'meta']);
      if (ins.status !== 'ok') return ins;
      return attempt(cc, `UPDATE deals SET lead_source = 'meta' WHERE id = $1 RETURNING lead_source`, [ins.rows[0].id]);
    });
    expect(o.status === 'ok' && o.rows[0].lead_source, describeOutcome(o)).toBe(null);
  });

  it("ignores another account's lead", async () => {
    const theirs = await lead(fx.B.accountId, 'webhook');
    const o = await asPrincipal(c, service, (cc) => attempt(cc, insertDeal, [...base(), theirs, null, null]));
    // The deal may be refused outright by other guards; it never reads as a Meta deal.
    expect(o.status === 'ok' && o.rows[0].lead_source === 'meta', describeOutcome(o)).toBe(false);
  });

  it("keeps its source when the lead is deleted", async () => {
    const leadId = await lead(fx.A.accountId, 'webhook');
    const { rows } = await c.query(insertDeal, [...base(), leadId, null, null]);
    await c.query('DELETE FROM meta_leads WHERE id = $1', [leadId]);
    const after = await c.query('SELECT lead_id, lead_source FROM deals WHERE id = $1', [rows[0].id]);
    expect(after.rows[0]).toEqual({ lead_id: null, lead_source: 'meta' });
  });
});
