// ============================================================
// GET /api/account/members/requests
//
// People who signed up with one of this workspace's invite links and
// are waiting for an owner or admin to let them in (migration 0037).
// Admin+. Approve or reject one at
// /api/account/members/requests/<invitationId>.
// ============================================================

import { NextResponse } from "next/server";

import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { authPool } from "@/lib/auth/native/db";
import { listStaffRequests } from "@/lib/auth/native/staff";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ctx = await requireRole("admin");
    const requests = await listStaffRequests(authPool(), ctx.accountId);
    return NextResponse.json(
      { requests },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
