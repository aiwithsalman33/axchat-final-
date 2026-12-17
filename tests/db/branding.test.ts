/**
 * One approval for a workspace's logo and theme colour (0036): the request
 * merges while pending, goes live as a whole on approval, and never
 * changes the workspace before that. Plus INR as the default currency and
 * the dashboard's per-currency totals (0035).
 *
 * The server functions open their own transactions, so the workspaces are
 * committed and removed in afterAll.
 */
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  approveBrandingRequest,
  countPendingBrandingRequests,
  listPendingBrandingRequests,
  loadBrandingRequest,
  loadLogo,
  loadPendingLogo,
  rejectBrandingRequest,
  submitBrandingRequest,
} from '@/lib/account-logo/server';
import { DATABASE_URL, selectedAdapter } from './harness';

const image = (n: number) => ({ bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, n]), mime: 'image/png' as const });

describe.runIf(selectedAdapter().name === 'app')('logo and theme approval', () => {
  let pool: Pool;
  const userId = randomUUID();
  let accountId: string;

  const account = async () =>
    (
      await pool.query<{ brand_color: string | null; logo_updated_at: Date | null; default_currency: string }>(
        'SELECT brand_color, logo_updated_at, default_currency FROM public.accounts WHERE id = $1',
        [accountId]
      )
    ).rows[0];
  // What the admin page sends back: the time as JSON shows it.
  const version = (r: { requested_at: string } | null) => new Date(r!.requested_at).toISOString();

  beforeAll(async () => {
    pool = new Pool({ connectionString: DATABASE_URL, max: 2 });
    await pool.query('INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ($1, $2, $3)', [
      userId,
      `branding.${userId.slice(0, 8)}@isolation.test`,
      { full_name: 'Branding' },
    ]);
    const { rows } = await pool.query<{ id: string }>('SELECT id FROM public.accounts WHERE owner_user_id = $1', [userId]);
    accountId = rows[0].id;
  });

  afterAll(async () => {
    await pool.query('DELETE FROM public.accounts WHERE id = $1', [accountId]);
    await pool.query('DELETE FROM auth.users WHERE id = $1', [userId]);
    await pool.end();
  });

  beforeEach(async () => {
    await pool.query('DELETE FROM public.account_logo_requests WHERE account_id = $1', [accountId]);
    await pool.query('DELETE FROM public.account_logos WHERE account_id = $1', [accountId]);
    await pool.query('UPDATE public.accounts SET brand_color = NULL, logo_updated_at = NULL WHERE id = $1', [accountId]);
  });

  it('one approval puts the logo and the colour live together', async () => {
    const before = await countPendingBrandingRequests(pool);
    const req = await submitBrandingRequest(pool, accountId, { logo: image(1), color: '#dc2626' }, userId);
    expect(req).toMatchObject({ status: 'pending', logo_change: 'set', color_change: true, brand_color: '#dc2626' });

    // Nothing changes before the approval, and it is one request.
    expect(await account()).toMatchObject({ brand_color: null, logo_updated_at: null });
    expect(await countPendingBrandingRequests(pool)).toBe(before + 1);
    const row = (await listPendingBrandingRequests(pool)).find((r) => r.account_id === accountId);
    expect(row).toMatchObject({ size: 5, logo_change: 'set', brand_color: '#dc2626', current_color: null });

    expect(await approveBrandingRequest(pool, accountId, userId, version(req))).toEqual({ logo: 'set', color: true });
    const after = await account();
    expect(after.brand_color).toBe('#dc2626');
    expect(after.logo_updated_at).not.toBeNull();
    expect((await loadLogo(pool, accountId))?.data[4]).toBe(1);
    expect(await loadBrandingRequest(pool, accountId)).toBeNull();
  });

  it('a second change joins the pending request instead of replacing it', async () => {
    await submitBrandingRequest(pool, accountId, { logo: image(1) }, userId);
    await submitBrandingRequest(pool, accountId, { color: '#16a34a' }, userId);
    const req = await submitBrandingRequest(pool, accountId, { logo: image(2) }, userId);
    expect(req).toMatchObject({ logo_change: 'set', color_change: true, brand_color: '#16a34a' });
    expect((await loadPendingLogo(pool, accountId))?.data[4]).toBe(2);
    // Back to the default colour, keeping the logo.
    const reset = await submitBrandingRequest(pool, accountId, { color: null }, userId);
    expect(reset).toMatchObject({ logo_change: 'set', color_change: true, brand_color: null });
  });

  it('approves only the version the admin saw', async () => {
    const seen = await submitBrandingRequest(pool, accountId, { color: '#16a34a' }, userId);
    await new Promise((r) => setTimeout(r, 5));
    const newer = await submitBrandingRequest(pool, accountId, { color: '#000000' }, userId);
    expect(await approveBrandingRequest(pool, accountId, userId, version(seen))).toBeNull();
    expect(await rejectBrandingRequest(pool, accountId, userId, null, version(seen))).toBe(false);
    expect((await account()).brand_color).toBeNull();
    expect(await approveBrandingRequest(pool, accountId, userId, version(newer))).toEqual({ logo: null, color: true });
  });

  it('a colour-only approval leaves the logo alone, and removal takes it away', async () => {
    const first = await submitBrandingRequest(pool, accountId, { logo: image(3) }, userId);
    await approveBrandingRequest(pool, accountId, userId, version(first));
    const color = await submitBrandingRequest(pool, accountId, { color: '#db2777' }, userId);
    await approveBrandingRequest(pool, accountId, userId, version(color));
    expect((await loadLogo(pool, accountId))?.data[4]).toBe(3);

    const removal = await submitBrandingRequest(pool, accountId, { logo: 'remove' }, userId);
    expect((await account()).logo_updated_at).not.toBeNull();
    await approveBrandingRequest(pool, accountId, userId, version(removal));
    expect(await account()).toMatchObject({ logo_updated_at: null, brand_color: '#db2777' });
    expect(await loadLogo(pool, accountId)).toBeNull();
  });

  it('a rejection changes nothing, keeps the note and starts the next request afresh', async () => {
    const req = await submitBrandingRequest(pool, accountId, { logo: image(4), color: '#ea580c' }, userId);
    expect(await rejectBrandingRequest(pool, accountId, userId, 'Too bright', version(req))).toBe(true);
    expect(await account()).toMatchObject({ brand_color: null, logo_updated_at: null });
    expect(await loadBrandingRequest(pool, accountId)).toMatchObject({ status: 'rejected', review_note: 'Too bright' });
    expect(await approveBrandingRequest(pool, accountId, userId, version(req))).toBeNull();

    const next = await submitBrandingRequest(pool, accountId, { color: '#2563eb' }, userId);
    expect(next).toMatchObject({ status: 'pending', logo_change: null, review_note: null, brand_color: '#2563eb' });
  });

  it('new workspaces start in INR and the dashboard keeps currencies apart', async () => {
    expect((await account()).default_currency).toBe('INR');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: p } = await client.query(
        `INSERT INTO pipelines (user_id, account_id, name) VALUES ($1, $2, 'Sales') RETURNING id`,
        [userId, accountId]
      );
      const { rows: s } = await client.query(
        `INSERT INTO pipeline_stages (pipeline_id, name, position) VALUES ($1, 'New', 0) RETURNING id`,
        [p[0].id]
      );
      for (const [value, currency, status] of [
        [5000, 'INR', 'open'],
        [200, 'USD', 'open'],
        [70, 'USD', 'won'],
      ]) {
        await client.query(
          `INSERT INTO deals (user_id, account_id, pipeline_id, stage_id, title, value, currency, status)
           VALUES ($1, $2, $3, $4, 'Deal', $5, $6, $7)`,
          [userId, accountId, p[0].id, s[0].id, value, currency, status]
        );
      }
      await client.query('SET LOCAL ROLE wacrm_app');
      await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
      const { rows } = await client.query("SELECT dashboard_overview(7, 'UTC') AS o");
      expect(rows[0].o.kpis.dealsWonByCurrency).toEqual({ USD: 70 });
      const stage = rows[0].o.pipeline.stages.find((x: { id: string }) => x.id === s[0].id);
      expect(stage.valueByCurrency).toEqual({ INR: 5000, USD: 200 });
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
});
