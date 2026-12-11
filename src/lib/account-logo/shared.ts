/**
 * Workspace logo: what both the browser and the server need to agree on.
 * Safe to import from client components (no server dependencies).
 *
 * SVG is deliberately not accepted: it is served from the app's own
 * origin and can carry script.
 */

/** Largest accepted logo, in bytes (matches the DB check in migration 0024). */
export const LOGO_MAX_BYTES = 1024 * 1024;

export const LOGO_MIMES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export type LogoMime = (typeof LOGO_MIMES)[number];

/** `accept` attribute for the file picker. */
export const LOGO_ACCEPT = LOGO_MIMES.join(',');

export function isLogoMime(v: string): v is LogoMime {
  return (LOGO_MIMES as readonly string[]).includes(v);
}

/**
 * URL of the signed-in user's own workspace logo, versioned by when it
 * last changed so a new upload is never served from cache. Null when the
 * workspace has no logo.
 */
export function ownLogoUrl(logoUpdatedAt: string | null | undefined): string | null {
  if (!logoUpdatedAt) return null;
  return `/api/account/logo?v=${encodeURIComponent(new Date(logoUpdatedAt).getTime())}`;
}

/** The same, for a platform admin looking at any workspace. */
export function adminLogoUrl(
  accountId: string,
  logoUpdatedAt: string | null | undefined,
): string | null {
  if (!logoUpdatedAt) return null;
  return `/api/admin/workspaces/${encodeURIComponent(accountId)}/logo?v=${encodeURIComponent(
    new Date(logoUpdatedAt).getTime(),
  )}`;
}

/** Error codes the logo endpoints answer with (`{ code }`). */
export type LogoErrorCode =
  | 'invalid_body'
  | 'empty'
  | 'too_large'
  | 'file_type'
  | 'forbidden'
  | 'not_found'
  | 'unexpected';
