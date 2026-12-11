/**
 * Which time zone dates and times are shown in.
 *
 * Without one, next-intl falls back to the *server's* zone, and the
 * client provider inherits it: in the Docker image that is UTC, so a
 * form sent at 12:40 in India showed as 07:10. Now:
 *   - the browser shows times in the user's own zone (see
 *     ClientIntlProvider), and
 *   - the server, which can't know it, renders in the deployment's zone:
 *     NEXT_PUBLIC_APP_TIME_ZONE (an IANA name such as Asia/Kolkata),
 *     defaulting to India time.
 */

export const FALLBACK_TIME_ZONE = 'Asia/Kolkata';

/** True when `tz` is an IANA zone this runtime knows. */
export function isValidTimeZone(tz: string | null | undefined): tz is string {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** The deployment's default zone. */
export function defaultTimeZone(env: Record<string, string | undefined> = process.env): string {
  const configured = env.NEXT_PUBLIC_APP_TIME_ZONE?.trim();
  return isValidTimeZone(configured) ? configured : FALLBACK_TIME_ZONE;
}

/** The browser's zone, or null when it can't be read. */
export function browserTimeZone(): string | null {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidTimeZone(tz) ? tz : null;
  } catch {
    return null;
  }
}
