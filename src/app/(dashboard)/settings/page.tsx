'use client';

import { Suspense, useEffect, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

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
  SEGMENTS,
  resolveSection,
  segmentOf,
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

  const segment = segmentOf(section);

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-2xl font-semibold text-foreground">{t('pageTitle')}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{t('pageDesc')}</p>

      {/* Segments, then the sections inside the chosen one. */}
      <nav aria-label={t('sectionsNav')} className="mt-5 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
        {SEGMENTS.map((seg) => {
          const active = seg.id === segment.id;
          return (
            <button
              key={seg.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => go(seg.sections[0])}
              className={cn(
                'h-10 shrink-0 rounded-lg border px-4.5 text-sm font-medium transition-colors',
                active
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-foreground/85 hover:border-primary-soft-2 hover:text-foreground',
              )}
            >
              {t(`segments.${seg.id}`)}
            </button>
          );
        })}
      </nav>
      {segment.sections.length > 1 ? (
        <div role="tablist" className="mt-4 flex gap-6 overflow-x-auto border-b border-border [scrollbar-width:none]">
          {segment.sections.map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={s === section}
              onClick={() => go(s)}
              className={cn(
                '-mb-px shrink-0 border-b-2 pb-3 text-sm font-medium whitespace-nowrap transition-colors',
                s === section
                  ? 'border-primary text-primary-soft-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {t(`sections.${s}`)}
            </button>
          ))}
        </div>
      ) : null}

      <div className="mt-6 min-w-0">{panel[section]}</div>
    </div>
  );
}
