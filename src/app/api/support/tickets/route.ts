// ============================================================
// /api/support/tickets — Settings → Help & support.
//
//   GET  — the caller's own latest tickets. Any signed-in member.
//   POST — save a new ticket; it shows up in /admin/support. The
//          browser then opens WhatsApp with the same write-up and the
//          ticket number.
// ============================================================

import { NextResponse } from 'next/server';

import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account';
import { authPool } from '@/lib/auth/native/db';
import { isSameOrigin } from '@/lib/api/same-origin';
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit';
import { createTicket, listOwnTickets, parseTicketInput } from '@/lib/support/tickets';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };

export async function GET() {
  try {
    const ctx = await getCurrentAccount();
    const tickets = await listOwnTickets(authPool(), ctx.userId);
    return NextResponse.json({ tickets }, { headers: noStore });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ ok: false, code: 'forbidden' }, { status: 403, headers: noStore });
  }
  try {
    const ctx = await getCurrentAccount();
    const limit = checkRateLimit(`support:${ctx.userId}`, RATE_LIMITS.supportTicket);
    if (!limit.success) return rateLimitResponse(limit);

    const parsed = parseTicketInput(await request.json().catch(() => null));
    if (!parsed.ok) {
      return NextResponse.json({ ok: false, code: parsed.error }, { status: 400, headers: noStore });
    }

    const ticket = await createTicket(
      authPool(),
      { userId: ctx.userId, accountId: ctx.accountId, workspaceName: ctx.account.name },
      parsed.value,
    );
    return NextResponse.json({ ok: true, ticket }, { status: 201, headers: noStore });
  } catch (err) {
    return toErrorResponse(err);
  }
}
