'use client';

import Link from 'next/link';
import { Suspense, useMemo, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeft } from 'lucide-react';
import { cn } from '@/lib/utils';

import { useAuth } from '@/hooks/use-auth';
import { SettingsRail } from '@/components/settings/settings-rail';
import { SettingsOverview } from '@/components/settings/settings-overview';
import { ProfileForm } from '@/components/settings/profile-form';
import { SecurityPanel } from '@/components/settings/security-panel';
import { WhatsAppConfig } from '@/components/settings/whatsapp-config';
import { MetaAdsConfig } from '@/components/settings/meta-ads-config';
import { TemplateManager } from '@/components/settings/template-manager';
import { QuickRepliesManager } from '@/components/settings/quick-replies-manager';
import { FieldsAndTagsPanel } from '@/components/settings/fields-and-tags-panel';
import { DealsSettings } from '@/components/settings/deals-settings';
import { InboxSettings } from '@/components/settings/inbox-settings';
import { MembersTab } from '@/components/settings/members-tab';
import { AutoAssignSettings } from '@/components/settings/auto-assign-settings';
import { ApiKeysSettings } from '@/components/settings/api-keys-settings';
import { AiModelSettings } from '@/components/settings/ai-model-settings';
import { WorkspaceLogoSettings } from '@/components/settings/workspace-logo-settings';
import { SupportContact } from '@/components/settings/support-contact';
import {
  resolveSection,
  type SettingsSection,
} from '@/components/settings/settings-sections';

// `useSearchParams` opts this page out of static prerendering unless it
// sits under a Suspense boundary. Without one, the production build hits
// the "missing Suspense with CSR bailout" error and the whole page bails
// to client-side rendering — shipping a settings screen whose rail never
// wires up its click handlers. You land on the section the URL carried
// (the account-menu Settings link points at `?tab=whatsapp`) and can't
// navigate away. Mirror the login/signup split: a thin wrapper supplies
// the boundary; the inner component reads the query string.
export default function SettingsPage() {
  return (
    <Suspense fallback={null}>
      <SettingsPageInner />
    </Suspense>
  );
}

function SettingsPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { defaultCurrency } = useAuth();
  const t = useTranslations('Settings');

  // The URL (`?tab=`) is the single source of truth for the active
  // section — deep-linkable, and it keeps the existing links in the
  // app sidebar/header working. Legacy tab values (tags, custom-fields)
  // resolve onto their new home; unknown/empty → the Overview landing.
  const section = resolveSection(searchParams.get('tab'));
  // Phones: /settings is the section list; ?tab= opens one section.
  const hasTab = !!searchParams.get('tab');

  const go = (next: SettingsSection) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', next);
    router.replace(`/settings?${params.toString()}`, { scroll: false });
  };

  // Cheap, fetch-free rail hints. The Overview landing carries the
  // full live status/counts; the rail just surfaces the two that are
  // already in context.
  const hints: Partial<Record<SettingsSection, ReactNode>> = useMemo(
    () => ({
      deals: defaultCurrency,
    }),
    [defaultCurrency],
  );

  const panel: Record<SettingsSection, ReactNode> = {
    overview: <SettingsOverview onSelect={go} />,
    profile: <ProfileForm />,
    security: <SecurityPanel />,
    logo: <WorkspaceLogoSettings />,
    whatsapp: <WhatsAppConfig />,
    meta: <MetaAdsConfig />,
    'ai-model': <AiModelSettings />,
    templates: <TemplateManager />,
    'quick-replies': <QuickRepliesManager />,
    fields: <FieldsAndTagsPanel />,
    inbox: <InboxSettings />,
    deals: <DealsSettings />,
    members: <MembersTab />,
    assignment: <AutoAssignSettings />,
    api: <ApiKeysSettings />,
    support: <SupportContact />,
  };

  return (
    <div className="min-h-dvh bg-background lg:pl-64">
      {/* Dedicated full-height Settings sidebar (replaces the app sidebar). */}
      <aside
        aria-label={t('sectionsNav')}
        className={cn(
          'flex flex-col border-b border-border bg-card lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:w-64 lg:border-r lg:border-b-0',
          hasTab && 'max-lg:hidden',
        )}
      >
        <div className="flex h-14 shrink-0 items-center border-b border-border/70 px-4">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden />
            {t('backToHome')}
          </Link>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
          <p className="px-3 pb-2 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
            {t('pageTitle')}
          </p>
          <SettingsRail active={section} onSelect={go} hints={hints} />
        </div>
      </aside>

      {/* Spacious Settings content column */}
      <div className={cn('min-w-0', !hasTab && 'max-lg:hidden')}>
        <div className={cn('mx-auto px-4 py-6 sm:px-8 sm:py-8 lg:px-12 lg:py-10', section === 'templates' ? 'max-w-7xl' : 'max-w-4xl')}>
          {hasTab ? (
            <div className="mb-5 flex items-center gap-3 lg:hidden">
              <button
                type="button"
                onClick={() => router.replace('/settings', { scroll: false })}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground shadow-soft hover:bg-secondary"
              >
                <ArrowLeft className="size-4" aria-hidden />
                {t('allSettings')}
              </button>
              <Link
                href="/dashboard"
                className="ml-auto inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2.5 text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                {t('backToHome')}
              </Link>
            </div>
          ) : null}
          {panel[section]}
        </div>
      </div>
    </div>
  );
}
