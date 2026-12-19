"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { AuthProvider, useAuth } from "@/hooks/use-auth";
import { useTotalUnread } from "@/hooks/use-total-unread";
import { useUnreadNotifications } from "@/hooks/use-unread-notifications";
import { Rail } from "@/components/layout/rail";
import { HeaderToolsProvider, MobileBar, PageFrame } from "@/components/layout/app-header";
import { MobileTabs } from "@/components/layout/mobile-tabs";
import { NumberFilterProvider } from "@/components/layout/number-switcher";
import { isEditorRoute, isFillRoute } from "@/components/layout/nav-config";
import { AccountAccessAlert } from "@/components/layout/account-access-alert";
import { FeatureGate } from "@/components/layout/feature-gate";
import { PresenceHeartbeat } from "@/components/presence/presence-heartbeat";
import { BrowserNotificationsListener } from "@/components/notifications/browser-notifications-listener";
import { cn } from "@/lib/utils";
import { MadeByAxxeler } from "@/components/made-by-axxeler";
import { BrandTheme } from "@/components/layout/brand-theme";

// Auth-gated dashboard shell. Extracted from the layout so the layout
// itself can stay a server component and export metadata (noindex) —
// client components can't export Next's metadata object.

/** No multi-number data yet (one number per account): switcher hidden. */
const NO_NUMBERS: [] = [];

function DashboardShellInner({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const t = useTranslations("DashboardShell");

  useEffect(() => {
    if (!loading && !user) {
      router.push("/login");
    }
  }, [user, loading, router]);

  if (loading) {
    return (
      <div className="flex h-dvh bg-background" aria-busy="true">
        <div className="hidden w-(--rail-w) shrink-0 border-r border-border bg-card p-4 lg:flex lg:flex-col lg:gap-4">
          <div className="h-9 w-36 animate-pulse rounded-xl bg-muted" />
          <div className="space-y-2 pt-2">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="h-9 w-full animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
          <div className="mt-auto h-14 w-full animate-pulse rounded-xl bg-muted" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="space-y-6 p-6 lg:p-8">
            <div className="h-10 w-48 animate-pulse rounded-lg bg-muted" />
            <div className="h-20 w-full animate-pulse rounded-2xl border border-border bg-card" />
            <div className="grid gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
              <div className="h-72 animate-pulse rounded-2xl border border-border bg-card" />
              <div className="space-y-4">
                <div className="h-34 animate-pulse rounded-2xl border border-border bg-card" />
                <div className="h-34 animate-pulse rounded-2xl border border-border bg-card" />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="h-28 animate-pulse rounded-2xl border border-border bg-card" />
              ))}
            </div>
          </div>
        </div>
        <span className="sr-only">{t("loading")}</span>
      </div>
    );
  }

  if (!user) return null;

  return <ShellFrame>{children}</ShellFrame>;
}

/** The signed-in frame: sidebar, page heading, main, mobile tabs. */
function ShellFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const tShell = useTranslations("Shell");
  // One subscription each, shared by the sidebar, the tab bar and the bell.
  const unreadChats = useTotalUnread();
  const unreadNotifications = useUnreadNotifications();
  const fill = isFillRoute(pathname);
  const isSettings = pathname === "/settings" || pathname.startsWith("/settings/");

  if (isSettings) {
    return (
      <NumberFilterProvider numbers={NO_NUMBERS}>
        <div className="min-h-dvh bg-background">
          <a
            href="#main"
            className="sr-only z-50 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
          >
            {tShell("skipToContent")}
          </a>
          <PresenceHeartbeat />
          <BrowserNotificationsListener />
          <BrandTheme />
          <main id="main" tabIndex={-1} className="min-h-dvh min-w-0 outline-none">
            <div className="px-4 pt-4 empty:hidden sm:px-6 lg:px-8">
              <AccountAccessAlert />
            </div>
            <FeatureGate>{children}</FeatureGate>
          </main>
        </div>
      </NumberFilterProvider>
    );
  }

  // The flow editor owns the whole window and has its own header.
  if (isEditorRoute(pathname)) {
    return (
      <NumberFilterProvider numbers={NO_NUMBERS}>
        <PresenceHeartbeat />
        <BrowserNotificationsListener />
        <BrandTheme />
        <main id="main" tabIndex={-1} className="flex h-dvh min-w-0 flex-col overflow-hidden bg-background outline-none">
          <div className="px-4 pt-4 empty:hidden">
            <AccountAccessAlert />
          </div>
          <PageFrame hidden>
            <FeatureGate>{children}</FeatureGate>
          </PageFrame>
        </main>
      </NumberFilterProvider>
    );
  }

  return (
    <NumberFilterProvider numbers={NO_NUMBERS}>
      <HeaderToolsProvider unreadNotifications={unreadNotifications}>
      <div className="min-h-dvh bg-background lg:pl-(--rail-w)">
        <a
          href="#main"
          className="sr-only z-50 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          {tShell("skipToContent")}
        </a>
        {/* Headless: presence heartbeat and opt-in desktop alerts. */}
        <PresenceHeartbeat />
        <BrowserNotificationsListener />
        {/* The workspace's theme colour, if it set one. */}
        <BrandTheme />
        <Rail unread={unreadChats} />
        <div className="flex min-h-dvh flex-col">
          <MobileBar />
          <main
            id="main"
            tabIndex={-1}
            className={cn(
              "min-w-0 outline-none",
              fill
                ? // Fills the viewport (on phones, between the top bar
                  // and the tab bar); the page scrolls its own panes.
                  // flex-none: as a flex-1 item it would grow to fit
                  // its content instead of keeping this height.
                  "flex flex-none h-[calc(100dvh-3.5rem-var(--tabbar-h)-env(safe-area-inset-bottom))] flex-col overflow-hidden lg:h-dvh"
                : "flex-1 px-4 pt-4 pb-[calc(var(--tabbar-h)+env(safe-area-inset-bottom)+1.5rem)] sm:px-6 sm:pt-6 lg:px-9 lg:pt-8 lg:pb-10"
            )}
          >
            {/* Writes are being rejected and here's why. Renders nothing
                unless the account/role failed to resolve. */}
            <div className={fill ? "px-4 pt-4 empty:hidden sm:px-6 lg:px-8" : undefined}>
              <AccountAccessAlert />
            </div>
            <PageFrame hidden={fill}>
              <FeatureGate>{children}</FeatureGate>
            </PageFrame>
            {/* Fill routes (inbox, …) own the whole viewport: no footer. */}
            {fill ? null : <MadeByAxxeler className="mt-10" />}
          </main>
        </div>
        <MobileTabs unreadChats={unreadChats} unreadNotifications={unreadNotifications} />
      </div>
      </HeaderToolsProvider>
    </NumberFilterProvider>
  );
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <DashboardShellInner>{children}</DashboardShellInner>
    </AuthProvider>
  );
}
