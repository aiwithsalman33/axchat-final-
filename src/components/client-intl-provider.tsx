'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';

import { browserTimeZone } from '@/lib/i18n/time-zone';

const noopSubscribe = () => () => {};

/**
 * next-intl for client components, formatting dates and times in the
 * viewer's own time zone.
 *
 * The server render and hydration use `serverTimeZone` (so the HTML
 * matches); right after hydration the browser's zone takes over.
 */
export function ClientIntlProvider({
  locale,
  messages,
  serverTimeZone,
  children,
}: {
  locale: string;
  messages: AbstractIntlMessages;
  serverTimeZone: string;
  children: ReactNode;
}) {
  const timeZone = useSyncExternalStore(
    noopSubscribe,
    () => browserTimeZone() ?? serverTimeZone,
    () => serverTimeZone,
  );
  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone={timeZone}>
      {children}
    </NextIntlClientProvider>
  );
}
