'use client';

import { useCallback, useEffect, useState } from 'react';
import { CircleX, Clock, ImageIcon, Loader2, X } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { BrandMark } from '@/components/brand-logo';
import { LogoUploader } from '@/components/logo-uploader';
import { Button } from '@/components/ui/button';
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
import { WorkspaceThemeSettings } from './workspace-theme-settings';

interface LogoRequest {
  status: 'pending' | 'rejected';
  requested_at: string;
  reviewed_at: string | null;
  review_note: string | null;
}

/** The workspace's logo request; undefined when it couldn't be read. */
async function fetchLogoRequest(): Promise<LogoRequest | null | undefined> {
  try {
    const res = await fetch('/api/account/logo/request', { cache: 'no-store' });
    if (!res.ok) return undefined;
    const data = (await res.json()) as { request: LogoRequest | null };
    return data.request;
  } catch {
    // Status is a nicety; the uploader still works without it.
    return undefined;
  }
}

/**
 * Settings → Workspace logo. Every member sees the current logo; admins
 * and owners can upload a new one, which waits for a platform admin's
 * approval before it replaces the logo in the sidebar and top bar.
 * Removing the logo takes effect at once. Below it, the workspace's
 * theme colour (WorkspaceThemeSettings).
 */
export function WorkspaceLogoSettings() {
  const t = useTranslations('Settings.logo');
  const format = useFormatter();
  const { account, canEditSettings, profileLoading, refreshProfile } = useAuth();
  const [request, setRequest] = useState<LogoRequest | null>(null);
  const [clearing, setClearing] = useState(false);

  const loadRequest = useCallback(async () => {
    const next = await fetchLogoRequest();
    if (next !== undefined) setRequest(next);
  }, []);

  useEffect(() => {
    if (!account?.id) return;
    let cancelled = false;
    void fetchLogoRequest().then((next) => {
      if (!cancelled && next !== undefined) setRequest(next);
    });
    return () => {
      cancelled = true;
    };
    // A changed live logo (approved meanwhile) is a reason to re-check.
  }, [account?.id, account?.logo_updated_at]);

  const clearRequest = async () => {
    setClearing(true);
    try {
      const res = await fetch('/api/account/logo/request', { method: 'DELETE' });
      if (!res.ok) {
        toast.error(t('errors.unexpected'));
        return;
      }
      if (request?.status === 'pending') toast.success(t('requestCancelled'));
      setRequest(null);
    } catch {
      toast.error(t('errors.network'));
    } finally {
      setClearing(false);
    }
  };

  const canEdit = canEditSettings && !profileLoading;
  const pendingSrc =
    request?.status === 'pending'
      ? `/api/account/logo/request?image=1&v=${encodeURIComponent(new Date(request.requested_at).getTime())}`
      : null;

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
        <CardContent className="space-y-5">
          {request?.status === 'pending' ? (
            <div className="flex items-center gap-4 rounded-lg border border-status-warning/30 bg-status-warning-bg p-3">
              <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-card">
                {pendingSrc ? (
                  // eslint-disable-next-line @next/next/no-img-element -- authenticated API route
                  <img src={pendingSrc} alt="" className="size-full object-contain p-1" />
                ) : null}
              </div>
              <div className="min-w-0 flex-1 text-sm">
                <p className="flex items-center gap-1.5 font-medium text-status-warning">
                  <Clock className="size-4 shrink-0" aria-hidden />
                  {t('pendingTitle')}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {t('pendingDesc', {
                    time: format.dateTime(new Date(request.requested_at), { dateStyle: 'medium', timeStyle: 'short' }),
                  })}
                </p>
              </div>
              {canEdit ? (
                <Button type="button" variant="ghost" size="sm" onClick={clearRequest} disabled={clearing}>
                  {clearing ? <Loader2 className="size-4 animate-spin" /> : <X className="size-4" />}
                  {t('cancelRequest')}
                </Button>
              ) : null}
            </div>
          ) : null}

          {request?.status === 'rejected' ? (
            <div className="flex items-start gap-3 rounded-lg border border-status-critical/30 bg-status-critical/5 p-3">
              <CircleX className="mt-0.5 size-4 shrink-0 text-status-critical" aria-hidden />
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium text-foreground">{t('rejectedTitle')}</p>
                <p className="mt-0.5 text-xs whitespace-pre-line text-muted-foreground">
                  {request.review_note || t('rejectedNoNote')}
                </p>
              </div>
              {canEdit ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={clearRequest}
                  disabled={clearing}
                  aria-label={t('dismiss')}
                  title={t('dismiss')}
                >
                  <X className="size-4" />
                </Button>
              ) : null}
            </div>
          ) : null}

          <LogoUploader
            src={ownLogoUrl(account?.logo_updated_at)}
            fallback={<BrandMark className="size-12 opacity-60" />}
            canEdit={canEdit}
            endpoint="/api/account/logo"
            onChanged={async () => {
              await Promise.all([refreshProfile(), loadRequest()]);
            }}
            labels={{
              upload: t('upload'),
              replace: t('replace'),
              remove: t('remove'),
              uploading: t('uploading'),
              removing: t('removing'),
              hint: t('hintApproval'),
              uploaded: t('sentForApproval'),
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
      <div className="mt-4">
        <WorkspaceThemeSettings />
      </div>
    </section>
  );
}
