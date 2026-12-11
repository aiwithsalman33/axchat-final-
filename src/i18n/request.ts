import { getRequestConfig } from 'next-intl/server';

import { defaultTimeZone } from '@/lib/i18n/time-zone';

export default getRequestConfig(async () => {
  // Read the locale from the environment, defaulting to 'en'
  const locale = process.env.NEXT_PUBLIC_APP_LOCALE || 'en';

  let messages;
  try {
    messages = (await import(`../../messages/${locale}.json`)).default;
  } catch {
    // Fallback to English if the dictionary for the requested locale doesn't exist yet
    messages = (await import(`../../messages/en.json`)).default;
  }

  return {
    locale,
    messages,
    // Never the server's own zone (UTC in Docker): see lib/i18n/time-zone.ts.
    timeZone: defaultTimeZone(),
  };
});
