'use client';

import { Suspense, useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { SettingsTabs } from '@/components/settings/settings-rail';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { SettingsOverview } from '@/components/settings/settings-overview';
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
  SECTION_META,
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
    overview: <SettingsOverview onSelect={go} />,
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

  // One pattern: the landing is a grid of cards (every setting once);
  // a card opens that setting's own page, with a way back and tabs for
  // its neighbours. No side menu, so nothing is listed twice.
  if (section === 'overview') {
    return (
      <div className="mx-auto max-w-6xl">
        <Link
          href="/dashboard"
          className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          {t('backToHome')}
        </Link>
        <h1 className="text-2xl font-semibold text-foreground">{t('pageTitle')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('pageDesc')}</p>
        <div className="mt-6">{panel.overview}</div>
      </div>
    );
  }

  const group = SECTION_META[section].group;
  return (
    <div className="mx-auto w-full max-w-4xl">
      <nav aria-label={t('pageTitle')} className="mb-4 flex flex-wrap items-center gap-1.5 text-sm">
        <button
          type="button"
          onClick={() => go('overview')}
          className="inline-flex items-center gap-1.5 font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          {t('allSettings')}
        </button>
        {group !== 'top' ? (
          <>
            <ChevronRight className="size-3.5 text-muted-foreground/60 max-sm:hidden" aria-hidden />
            <span className="text-muted-foreground max-sm:hidden">{t(`groups.${group}`)}</span>
          </>
        ) : null}
        <ChevronRight className="size-3.5 text-muted-foreground/60" aria-hidden />
        <span className="font-medium text-foreground" aria-current="page">
          {t(`sections.${section}`)}
        </span>
      </nav>
      <SettingsTabs active={section} onSelect={go} />
      {/* Every panel fills the same centred column. */}
      <div className="min-w-0 [&>section]:max-w-none">{panel[section]}</div>
    </div>
  );
}
