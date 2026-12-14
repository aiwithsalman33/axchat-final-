'use client';

/**
 * Cloudflare Turnstile on the sign-in, sign-up and forgot-password pages.
 *
 * The (auth) layout reads the site key on the server at request time and
 * hands it down through AuthCaptchaProvider, so changing the key needs no
 * rebuild. With no key the hook reports "ready" and adds nothing: the
 * pages behave exactly as before. The server side is Better Auth's
 * captcha plugin (src/lib/auth/native/auth.ts), which reads the same
 * keys, so the widget and the check are always on or off together.
 */
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { TurnstileWidget } from '@/components/forms/public/turnstile-widget';

const SiteKeyContext = createContext<string | null>(null);

export function AuthCaptchaProvider({
  siteKey,
  children,
}: {
  siteKey: string | null;
  children: ReactNode;
}) {
  return <SiteKeyContext value={siteKey}>{children}</SiteKeyContext>;
}

/** Header Better Auth's captcha plugin reads the token from. */
export const CAPTCHA_HEADER = 'x-captcha-response';

/** Error codes the captcha plugin answers with. */
const CAPTCHA_ERROR_CODES = new Set(['VERIFICATION_FAILED', 'MISSING_RESPONSE']);

/** Did the request fail on the bot check (not on the credentials)? */
export function isCaptchaError(
  error: { code?: string; status?: number } | null | undefined
): boolean {
  if (!error?.code) return false;
  // UNKNOWN_ERROR + 500 is the plugin failing closed when Cloudflare
  // could not be reached.
  return CAPTCHA_ERROR_CODES.has(error.code) || (error.code === 'UNKNOWN_ERROR' && error.status === 500);
}

export function useAuthCaptcha() {
  const siteKey = useContext(SiteKeyContext);
  const locale = useLocale();
  const t = useTranslations('AuthCaptcha');
  const [token, setToken] = useState<string | null>(null);
  // Tokens are single-use: every attempt remounts the widget for a new one.
  const [round, setRound] = useState(0);

  const reset = useCallback(() => {
    setToken(null);
    setRound((r) => r + 1);
  }, []);

  return {
    enabled: siteKey !== null,
    /** True when the form may be submitted (solved, or no captcha at all). */
    ready: siteKey === null || token !== null,
    /** Spread into a Better Auth client call: `{ ...body, fetchOptions }`. */
    fetchOptions: token ? { headers: { [CAPTCHA_HEADER]: token } } : undefined,
    reset,
    widget: siteKey ? (
      <div aria-label={t('label')} className="flex flex-col gap-1">
        <TurnstileWidget key={round} siteKey={siteKey} language={locale} onToken={setToken} />
        {token === null ? <p className="text-xs text-muted-foreground">{t('waiting')}</p> : null}
      </div>
    ) : null,
    /** Message for a captcha rejection. */
    failedMessage: t('failed'),
  };
}
