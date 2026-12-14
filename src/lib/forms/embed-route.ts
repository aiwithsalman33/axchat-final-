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

/**
 * The form and whether this request's Origin may post to it. `refused`
 * keeps the form (for the dashboard's "Blocked requests") when the site
 * isn't on its list; the caller still answers like an unknown form.
 */
export async function lookupEmbedForm(
  request: Request,
  publicId: string,
  now: Date = new Date(),
): Promise<{ ok: true; form: PublicForm; origin: string } | { ok: false; form: PublicForm; origin: string | null } | null> {
  const origin = request.headers.get('origin')
  const form = await loadPublicForm(serviceDb(), publicId, now, 'embed')
  if (!form) return null
  if (!isAllowedOrigin(origin, form.settings.allowed_origins)) return { ok: false, form, origin }
  return { ok: true, form, origin: origin.trim().toLowerCase() }
}

export async function embedFormFor(
  request: Request,
  publicId: string,
  now: Date = new Date(),
): Promise<{ form: PublicForm; origin: string } | null> {
  const found = await lookupEmbedForm(request, publicId, now)
  return found?.ok ? { form: found.form, origin: found.origin } : null
}

/** A JSON reply; CORS headers only for an origin already checked. */
export function embedReply(body: Record<string, unknown>, status: number, origin: string | null, extra: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', ...(origin ? corsHeaders(origin) : { Vary: 'Origin' }), ...extra },
  })
}
