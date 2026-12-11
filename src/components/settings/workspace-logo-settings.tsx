'use client';

import { ImageIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { BrandMark } from '@/components/brand-logo';
import { LogoUploader } from '@/components/logo-uploader';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useAuth } from '@/hooks/use-auth';
import { ownLogoUrl } from '@/lib/account-logo/shared';
import { SettingsPanelHead } from './settings-panel-head';

/**
 * Settings → Workspace logo. Every member sees the current logo; admins
 * and owners can upload, replace or remove it. The logo replaces the
 * product mark in the workspace's sidebar and top bar.
 */
export function WorkspaceLogoSettings() {
  const t = useTranslations('Settings.logo');
  const { account, canEditSettings, profileLoading, refreshProfile } = useAuth();

  return (
    <section className="max-w-2xl animate-in fade-in-50 duration-200">
      <SettingsPanelHead title={t('title')} description={t('description')} />
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-foreground">
            <ImageIcon className="size-4 text-primary" />
            {t('cardTitle')}
          </CardTitle>
          <CardDescription className="text-muted-foreground">{t('cardDesc')}</CardDescription>
        </CardHeader>
        <CardContent>
          <LogoUploader
            src={ownLogoUrl(account?.logo_updated_at)}
            fallback={<BrandMark className="size-12 opacity-60" />}
            canEdit={canEditSettings && !profileLoading}
            endpoint="/api/account/logo"
            onChanged={() => refreshProfile()}
            labels={{
              upload: t('upload'),
              replace: t('replace'),
              remove: t('remove'),
              uploading: t('uploading'),
              removing: t('removing'),
              hint: t('hint'),
              uploaded: t('uploaded'),
              removed: t('removed'),
              readOnlyHint: t('adminOnlyHint'),
              errors: {
                invalid_body: t('errors.unexpected'),
                empty: t('errors.empty'),
                too_large: t('errors.tooLarge'),
                file_type: t('errors.fileType'),
                forbidden: t('errors.forbidden'),
                not_found: t('errors.unexpected'),
                unexpected: t('errors.unexpected'),
                network: t('errors.network'),
                rate_limited: t('errors.rateLimited'),
              },
            }}
          />
        </CardContent>
      </Card>
    </section>
  );
}
