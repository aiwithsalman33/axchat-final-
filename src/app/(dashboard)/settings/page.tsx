'use client';

import { Suspense, useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { SettingsRail, SettingsTabs } from '@/components/settings/settings-rail';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { SettingsOverview } from '@/components/settings/settings-overview';
import { SettingsCardGrid } from '@/components/settings/settings-card-grid';
import { ProfileForm } from '@/components/settings/profile-form';
import { SecurityPanel } from '@/components/settings/security-panel';
import { WhatsAppConfig } from '@/components/settings/whatsapp-config';
import { MetaAdsConfig } from '@/components/settings/meta-ads-config';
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
  const t = useTranslations('Settings');

  // The URL (`?tab=`) is the single source of truth for the active
  // section — deep-linkable, and it keeps the existing links in the
  // app sidebar/header working. Legacy tab values (tags, custom-fields)
  // resolve onto their new home; unknown/empty → the Overview landing.
  const section = resolveSection(searchParams.get('tab'));

  useEffect(() => {
    if (section === 'templates') router.replace('/templates');
  }, [section, router]);

  const go = (next: SettingsSection) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', next);
    router.replace(`/settings?${params.toString()}`, { scroll: false });
  };

  const panel: Record<SettingsSection, ReactNode> = {
    overview: (
      <>
        <SettingsOverview onSelect={go} />
        <SettingsCardGrid onSelect={go} />
      </>
    ),
    profile: <ProfileForm />,
    security: <SecurityPanel />,
    logo: <WorkspaceLogoSettings />,
    whatsapp: <WhatsAppConfig />,
    meta: <MetaAdsConfig />,
    'ai-model': <AiModelSettings />,
    // Templates moved to their own page; old links are sent there below.
    templates: null,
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
    <div className="mx-auto max-w-6xl">
      {section === 'overview' ? (
        <Link
          href="/dashboard"
          className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          {t('backToHome')}
        </Link>
      ) : (
        <button
          type="button"
          onClick={() => go('overview')}
          className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          {t('allSettings')}
        </button>
      )}
      <h1 className="text-2xl font-semibold text-foreground">{t('pageTitle')}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{t('pageDesc')}</p>

      {section === 'overview' ? (
        // The landing is a card grid: no side nav, the cards are the nav.
        <div className="mt-6">{panel.overview}</div>
      ) : (
      <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-8">
        {/* Section nav: a sticky card beside the content, a scroller on phones. */}
        <aside className="lg:sticky lg:top-6 lg:w-64 lg:shrink-0">
          <div className="max-lg:overflow-x-auto rounded-2xl border border-border bg-card p-2.5 shadow-card max-lg:[&_nav]:flex-row max-lg:[&_nav>div]:flex-row max-lg:[&_nav>div]:items-center">
            <SettingsRail active={section} onSelect={go} />
          </div>
        </aside>
        <div className="min-w-0 flex-1">
          <SettingsTabs active={section} onSelect={go} />
          {panel[section]}
        </div>
      </div>
      )}
    </div>
  );
}
