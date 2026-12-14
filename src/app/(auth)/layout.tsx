import type { Metadata } from "next";
import type { ReactNode } from "react";
import { IntlProvider } from "@/components/intl-provider";
import { SurfaceSync } from "@/components/layout/surface-sync";
import { AuthBrandPanel } from "@/components/auth/auth-brand-panel";
import { AuthCaptchaProvider } from "@/components/auth/auth-captcha";
import { turnstileKeys } from "@/lib/forms/turnstile";

// The Turnstile site key is read per request, so setting or changing it
// in the environment needs no rebuild.
export const dynamic = "force-dynamic";

// Shared metadata for auth pages (login / signup / forgot-password).
// None of these should be indexed — they'd compete with the marketing
// landing in SERPs and offer nothing to a searcher who hasn't already
// signed up. Each page still gets its own <title> via its own
// metadata.title override below the route group layout.
export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

export default function AuthLayout({ children }: { children: ReactNode }) {
  // Same switch as the server check (authCaptchaConfig): both Turnstile
  // keys set, or no captcha at all.
  const siteKey = turnstileKeys()?.siteKey ?? null;
  return (
    <IntlProvider>
      <AuthCaptchaProvider siteKey={siteKey}>
        <SurfaceSync value="app" />
        {/* Brand panel on the left (lg and up), the form on the right. */}
        <div className="grid min-h-dvh lg:grid-cols-2">
          <AuthBrandPanel />
          <div className="min-w-0">{children}</div>
        </div>
      </AuthCaptchaProvider>
    </IntlProvider>
  );
}
