/**
 * Support tickets (migration 0026). Server-only: queries run on the
 * service-role pool, which bypasses RLS, so every function here is
 * scoped by the caller (a user's own tickets, or platform admins).
 */
import type { Pool, PoolClient } from 'pg';

import { SUPPORT_CATEGORIES, SUPPORT_MESSAGE_MAX, type SupportCategory } from './whatsapp';

type Db = Pick<Pool, 'query'> | Pick<PoolClient, 'query'>;

export const TICKET_STATUSES = ['open', 'in_progress', 'resolved'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export function isTicketStatus(v: unknown): v is TicketStatus {
  return typeof v === 'string' && (TICKET_STATUSES as readonly string[]).includes(v);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface TicketInput {
  name: string;
  email: string;
  phone: string | null;
  category: SupportCategory;
  subject: string;
  message: string;
  page: string | null;
}

export type TicketInputError = 'details' | 'email' | 'subject' | 'message' | 'category';

const oneLine = (v: unknown, max: number) =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** Check and tidy a ticket from the browser. */
export function parseTicketInput(
  body: unknown,
): { ok: true; value: TicketInput } | { ok: false; error: TicketInputError } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const name = oneLine(b.name, 120);
  const email = oneLine(b.email, 200);
  const phone = oneLine(b.phone, 40) || null;
  const subject = oneLine(b.subject, 150);
  const message = typeof b.message === 'string' ? b.message.trim().slice(0, SUPPORT_MESSAGE_MAX) : '';
  const page = oneLine(b.page, 300) || null;
  const category = b.category;

  if (!name || !email) return { ok: false, error: 'details' };
  if (!EMAIL_RE.test(email)) return { ok: false, error: 'email' };
  if (typeof category !== 'string' || !(SUPPORT_CATEGORIES as readonly string[]).includes(category)) {
    return { ok: false, error: 'category' };
  }
  if (!subject) return { ok: false, error: 'subject' };
  if (message.length < 10) return { ok: false, error: 'message' };
  return {
    ok: true,
    value: { name, email, phone, category: category as SupportCategory, subject, message, page },
  };
}

export interface OwnTicket {
  id: string;
  number: number;
  subject: string;
  category: SupportCategory;
  status: TicketStatus;
  created_at: string;
  updated_at: string;
}

export async function createTicket(
  db: Db,
  who: { userId: string; accountId: string; workspaceName: string | null },
  t: TicketInput,
): Promise<OwnTicket> {
  const { rows } = await db.query<OwnTicket>(
    `INSERT INTO public.support_tickets
       (account_id, user_id, workspace_name, name, email, phone, category, subject, message, page)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING id, number::int AS number, subject, category, status, created_at, updated_at`,
    [who.accountId, who.userId, who.workspaceName, t.name, t.email, t.phone, t.category, t.subject, t.message, t.page],
  );
  return rows[0];
}

/** A user's own latest tickets. */
export async function listOwnTickets(db: Db, userId: string, limit = 20): Promise<OwnTicket[]> {
  const { rows } = await db.query<OwnTicket>(
    `SELECT id, number::int AS number, subject, category, status, created_at, updated_at
       FROM public.support_tickets
      WHERE user_id = $1
      ORDER BY created_at DESC
      LIMIT $2`,
    [userId, limit],
  );
  return rows;
}

// --------------------------------------------------------------- admin

export const TICKET_FILTERS = ['open', 'in_progress', 'resolved', 'all'] as const;
export type TicketFilter = (typeof TICKET_FILTERS)[number];
export const TICKETS_PAGE_SIZE = 20;

export interface AdminTicket {
  id: string;
  number: number;
  account_id: string | null;
  user_id: string | null;
  workspace_name: string | null;
  name: string;
  email: string;
  phone: string | null;
  category: SupportCategory;
  subject: string;
  message: string;
  page: string | null;
  status: TicketStatus;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  resolved_by_email: string | null;
}

/** `%term%` for ILIKE, with the wildcards in the term escaped. */
function like(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export async function listTickets(
  db: Db,
  opts: { filter: TicketFilter; q?: string; page?: number },
): Promise<{ rows: AdminTicket[]; total: number; counts: Record<TicketFilter, number> }> {
  const q = (opts.q ?? '').trim().slice(0, 100);
  const page = Math.max(1, opts.page ?? 1);
  const params: unknown[] = [];
  const where: string[] = [];
  if (opts.filter !== 'all') {
    params.push(opts.filter);
    where.push(`t.status = $${params.length}`);
  }
  if (q) {
    params.push(like(q));
    const p = `$${params.length}`;
    // "#1042" or "1042" also finds the ticket by number (digits only, so
    // safe to inline; capped so it always fits a bigint).
    const num = /^#?\d{1,9}$/.test(q) ? ` OR t.number = ${Number(q.replace('#', ''))}` : '';
    where.push(
      `(t.subject ILIKE ${p} OR t.email ILIKE ${p} OR t.name ILIKE ${p} OR t.workspace_name ILIKE ${p}${num})`,
    );
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const [list, total, counts] = await Promise.all([
    db.query<AdminTicket>(
      `SELECT t.id, t.number::int AS number, t.account_id, t.user_id, t.workspace_name,
              t.name, t.email, t.phone, t.category, t.subject, t.message, t.page,
              t.status, t.created_at, t.updated_at, t.resolved_at, r.email AS resolved_by_email
         FROM public.support_tickets t
         LEFT JOIN auth.users r ON r.id = t.resolved_by
         ${whereSql}
        ORDER BY t.created_at DESC
        LIMIT ${TICKETS_PAGE_SIZE} OFFSET ${(page - 1) * TICKETS_PAGE_SIZE}`,
      params,
    ),
    db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.support_tickets t ${whereSql}`, params),
    db.query<Record<TicketFilter, number>>(
      `SELECT count(*) FILTER (WHERE status = 'open')::int AS open,
              count(*) FILTER (WHERE status = 'in_progress')::int AS in_progress,
              count(*) FILTER (WHERE status = 'resolved')::int AS resolved,
              count(*)::int AS "all"
         FROM public.support_tickets`,
    ),
  ]);
  return { rows: list.rows, total: total.rows[0]?.n ?? 0, counts: counts.rows[0] };
}

/** Tickets needing attention (sidebar badge). */
export async function countOpenTickets(db: Db): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM public.support_tickets WHERE status = 'open'`,
  );
  return rows[0]?.n ?? 0;
}

/** Change a ticket's status. Returns the ticket, or null if it's gone. */
export async function setTicketStatus(
  db: Db,
  id: string,
  status: TicketStatus,
  adminId: string,
): Promise<{ number: number; user_id: string | null; email: string } | null> {
  const { rows } = await db.query<{ number: number; user_id: string | null; email: string }>(
    `UPDATE public.support_tickets
        SET status = $2,
            updated_at = now(),
            resolved_at = CASE WHEN $2 = 'resolved' THEN now() ELSE NULL END,
            resolved_by = CASE WHEN $2 = 'resolved' THEN $3::uuid ELSE NULL END
      WHERE id = $1
      RETURNING number::int AS number, user_id, email`,
    [id, status, adminId],
  );
  return rows[0] ?? null;
}
