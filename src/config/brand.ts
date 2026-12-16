/**
 * Single source of truth for the brand: name, tagline, domains, contact
 * and social links. Used by the marketing site, metadata/JSON-LD, emails
 * and auth (trusted origins).
 *
 * Domains come from each deployment's env (NEXT_PUBLIC_APP_URL, see
 * .env.example), read while the server runs, so dev, stage and
 * production can share the same code and image. Server code must get
 * them from appOrigin() / marketingOrigin() below and never from
 * `process.env.NEXT_PUBLIC_…_URL` directly: Next.js replaces that
 * expression at build time, which would freeze the domain in the image.
 * Browser code uses relative links or window.location.origin.
 */
export const brand = {
  name: 'Ax Chat',
  shortName: 'Ax Chat',
  tagline: 'Run your WhatsApp business from one shared inbox.',
  description:
    'Shared team inbox, contacts, sales pipelines, broadcasts, no-code automations, chatbot flows and an AI reply assistant on the official WhatsApp Business API.',

  urls: {
    /** Fallback when no URL is configured; the app container refuses to start then. */
    app: 'https://axchat.axxeler.in',
  },

  contact: {
    email: 'helpaxxeler@gmail.com',
    salesEmail: 'helpaxxeler@gmail.com',
    securityEmail: 'helpaxxeler@gmail.com',
    /** WhatsApp number (digits, with country code) for wa.me links. */
    whatsapp: '918610418890',
    /** The same number, formatted for display. */
    whatsappDisplay: '+91 86104 18890',
  },

  /** Footer social icons, in display order. */
  social: [
    { id: 'instagram', label: 'Instagram', href: 'https://www.instagram.com/axxeler.in/' },
    { id: 'linkedin', label: 'LinkedIn', href: 'https://www.linkedin.com/company/axxeler/' },
    { id: 'youtube', label: 'YouTube', href: 'https://www.youtube.com/@baranikumargd' },
  ],

  logo: {
    mark: '/brand/axxeler-mark-512.png',
    full: '/brand/axxeler-logo.png',
    fullOnDark: '/brand/axxeler-logo-white.png',
  },
} as const;

/** Origin (scheme://host[:port]) of a URL, or null if it isn't one. */
export function originOf(url: string | undefined | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.origin : null;
  } catch {
    return null;
  }
}

/** The app origin set in env, or null when none is configured. */
export function configuredAppOrigin(
  env: NodeJS.ProcessEnv = process.env
): string | null {
  return originOf(env.NEXT_PUBLIC_APP_URL) ?? originOf(env.NEXT_PUBLIC_SITE_URL);
}

/** The separate website origin set in env, or null (one domain, the default). */
export function configuredMarketingOrigin(
  env: NodeJS.ProcessEnv = process.env
): string | null {
  return originOf(env.NEXT_PUBLIC_MARKETING_URL);
}

/** App origin for this deployment: env first, then the brand default. */
export function appOrigin(env: NodeJS.ProcessEnv = process.env): string {
  return configuredAppOrigin(env) ?? brand.urls.app;
}

/**
 * Website origin for this deployment. The website is served at `/` on the
 * app's own domain unless NEXT_PUBLIC_MARKETING_URL names another one.
 */
export function marketingOrigin(env: NodeJS.ProcessEnv = process.env): string {
  return configuredMarketingOrigin(env) ?? appOrigin(env);
}
