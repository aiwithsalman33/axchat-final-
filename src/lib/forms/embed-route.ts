/**
 * Shared by the public website-form endpoints (/api/embed/<public_id>/…):
 * the form (embed kind only) and whether this request's Origin may post
 * to it. A form that doesn't exist and a site that isn't listed look the
 * same from outside. account_id comes from the form row, never the request.
 */
import { NextResponse } from 'next/server'
import { serviceDb } from '@/lib/db/server'
import { loadPublicForm, type PublicForm } from './public-form'
import { corsHeaders, isAllowedOrigin } from './website-embed'

export async function embedFormFor(
  request: Request,
  publicId: string,
  now: Date = new Date(),
): Promise<{ form: PublicForm; origin: string } | null> {
  const origin = request.headers.get('origin')
  const form = await loadPublicForm(serviceDb(), publicId, now, 'embed')
  if (!form || !isAllowedOrigin(origin, form.settings.allowed_origins)) return null
  return { form, origin: origin.trim().toLowerCase() }
}

/** A JSON reply; CORS headers only for an origin already checked. */
export function embedReply(body: Record<string, unknown>, status: number, origin: string | null, extra: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', ...(origin ? corsHeaders(origin) : { Vary: 'Origin' }), ...extra },
  })
}
