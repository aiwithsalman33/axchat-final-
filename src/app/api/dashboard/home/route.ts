import { NextResponse } from 'next/server'

import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { loadHomeCounts } from '@/lib/dashboard/home'

/**
 * GET /api/dashboard/home
 *
 * The counts behind the dashboard's tiles. Read here, as the signed-in
 * member under row-level security, because the browser's data client may
 * not query the lead, form response and knowledge tables.
 */
export async function GET() {
  try {
    const { db } = await getCurrentAccount()
    return NextResponse.json(await loadHomeCounts(db, Date.now()), {
      headers: { 'cache-control': 'no-store' },
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}
