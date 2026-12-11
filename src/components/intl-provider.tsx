import { getLocale, getMessages, getTimeZone } from 'next-intl/server';
import type { ReactNode } from 'react';

import { ClientIntlProvider } from '@/components/client-intl-provider';

/**
 * Supplies next-intl messages to the client components of ONE route group.
 *
 * The provider used to live in the root layout with the whole catalogue,
 * so every page, including the public marketing site, shipped every
 * app string (~280 KB of HTML) to the browser. Each route group now
 * wraps itself and passes only what its client components need:
 *   app groups ((dashboard), (auth), join): full catalogue (default)
 *   (marketing): namespaces={['Marketing']}
 * Server components are unaffected (getTranslations reads the request
 * config directly).
 *
 * Dates and times on the client follow the viewer's own time zone
 * (ClientIntlProvider); the server renders in the deployment's.
 */
export async function IntlProvider({
  children,
  namespaces,
}: {
  children: ReactNode;
  namespaces?: string[];
}) {
  const [locale, all, timeZone] = await Promise.all([getLocale(), getMessages(), getTimeZone()]);
  const messages = namespaces
    ? Object.fromEntries(
        namespaces.filter((n) => n in all).map((n) => [n, all[n]])
      )
    : all;
  return (
    <ClientIntlProvider locale={locale} messages={messages} serverTimeZone={timeZone}>
      {children}
    </ClientIntlProvider>
  );
}
