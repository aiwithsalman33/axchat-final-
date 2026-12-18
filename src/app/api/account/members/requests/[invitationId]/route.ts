// ============================================================
// POST /api/account/members/requests/<invitationId>
//   { action: "approve" | "reject", features?: string[] | null }
//
// Admin+. Approve: the person joins this workspace with the invitation's
// role and can sign in; they get an email saying so. Reject: their
// sign-up is removed, so they never reach the platform's own approval
// queue; they can be invited again.
// ============================================================

import { NextResponse } from "next/server";

import { appOrigin } from "@/config/brand";
import { isSameOrigin } from "@/lib/api/same-origin";
import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { isUuid } from "@/lib/admin/queries";
import { authPool } from "@/lib/auth/native/db";
import { approveStaffRequest, rejectStaffRequest } from "@/lib/auth/native/staff";
import { parseFeatures } from "@/lib/auth/features";
import { mailer } from "@/lib/email/mailer";
import { accountApprovedMessage } from "@/lib/email/templates";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "@/lib/rate-limit";
import { getT } from "@/lib/i18n/translate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const t = getT("Api");

export async function POST(
  request: Request,
  { params }: { params: Promise<{ invitationId: string }> },
) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: t("common.unauthorized") }, { status: 403 });
  }
  try {
    const ctx = await requireRole("admin");
    const limit = checkRateLimit(`admin:staffRequest:${ctx.userId}`, RATE_LIMITS.adminAction);
    if (!limit.success) return rateLimitResponse(limit);

    const { invitationId } = await params;
    const body = (await request.json().catch(() => null)) as
      | { action?: unknown; features?: unknown }
      | null;
    const action = body?.action;
    // Absent: keep the features chosen on the invitation.
    const features = body?.features === undefined ? undefined : parseFeatures(body.features);
    if (
      !isUuid(invitationId) ||
      (action !== "approve" && action !== "reject") ||
      (body?.features !== undefined && features === undefined)
    ) {
      return NextResponse.json({ error: t("account.members.requestInvalid") }, { status: 400 });
    }

    if (action === "reject") {
      const done = await rejectStaffRequest(authPool(), ctx.accountId, invitationId);
      if (!done) {
        return NextResponse.json({ error: t("account.members.requestGone") }, { status: 404 });
      }
      return NextResponse.json({ ok: true });
    }

    const approved = await approveStaffRequest(authPool(), ctx.accountId, invitationId, features);
    if (!approved) {
      return NextResponse.json({ error: t("account.members.requestGone") }, { status: 404 });
    }
    // The approval stands even if the email can't be sent.
    try {
      await mailer().send(
        accountApprovedMessage(approved.email, `${appOrigin()}/login`, approved.name),
      );
    } catch (err) {
      console.error("[staff request] approval email failed:", err);
    }
    return NextResponse.json({ ok: true, user_id: approved.user_id });
  } catch (err) {
    return toErrorResponse(err);
  }
}
