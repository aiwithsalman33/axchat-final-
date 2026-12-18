// ============================================================
// PUT /api/account/members/<userId>/features
//   { features: string[] | null }   (null = every feature)
//
// Admin+. Chooses which parts of the app a member sees (inbox,
// contacts, deals, …; src/lib/auth/features.ts). Not for your own
// access and not for the owner, who always has everything.
// ============================================================

import { NextResponse } from "next/server";

import { isSameOrigin } from "@/lib/api/same-origin";
import { requireRole, toErrorResponse } from "@/lib/auth/account";
import { isUuid } from "@/lib/admin/queries";
import { parseFeatures } from "@/lib/auth/features";
import { authPool } from "@/lib/auth/native/db";
import { setMemberFeatures } from "@/lib/account/member-features";
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from "@/lib/rate-limit";
import { getT } from "@/lib/i18n/translate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const t = getT("Api");

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ userId: string }> },
) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: t("common.unauthorized") }, { status: 403 });
  }
  try {
    const ctx = await requireRole("admin");
    const limit = checkRateLimit(`admin:memberFeatures:${ctx.userId}`, RATE_LIMITS.adminAction);
    if (!limit.success) return rateLimitResponse(limit);

    const { userId } = await params;
    const body = (await request.json().catch(() => null)) as { features?: unknown } | null;
    const features = body && "features" in body ? parseFeatures(body.features) : undefined;
    if (!isUuid(userId) || features === undefined) {
      return NextResponse.json({ error: t("account.members.featuresInvalid") }, { status: 400 });
    }

    const result = await setMemberFeatures(authPool(), ctx.accountId, ctx.userId, userId, features);
    if (result === "self") {
      return NextResponse.json({ error: t("account.members.featuresSelf") }, { status: 400 });
    }
    if (result === "owner") {
      return NextResponse.json({ error: t("account.members.featuresOwner") }, { status: 400 });
    }
    if (result === "not_found") {
      return NextResponse.json({ error: t("account.members.notInAccount") }, { status: 404 });
    }
    return NextResponse.json({ ok: true, features });
  } catch (err) {
    return toErrorResponse(err);
  }
}
