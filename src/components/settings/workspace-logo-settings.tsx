'use client';

import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { CircleX, Clock, ImageIcon, Loader2, Send, Trash2, Undo2, Upload, X } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { BrandMark } from '@/components/brand-logo';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useAuth } from '@/hooks/use-auth';
import { isLogoMime, LOGO_ACCEPT, LOGO_MAX_BYTES, ownLogoUrl } from '@/lib/account-logo/shared';
import { DEFAULT_BRAND_COLOR, normalizeBrandColor } from '@/lib/brand-color';
import { SettingsPanelHead } from './settings-panel-head';
import { WorkspaceThemeSettings } from './workspace-theme-settings';

interface BrandingRequest {
  status: 'pending' | 'rejected';
  requested_at: string;
  reviewed_at: string | null;
  review_note: string | null;
  logo_change: 'set' | 'remove' | null;
  color_change: boolean;
  brand_color: string | null;
}

const ENDPOINT = '/api/account/branding';

/** The workspace's request; undefined when it couldn't be read. */
async function fetchRequest(): Promise<BrandingRequest | null | undefined> {
  try {
    const res = await fetch(ENDPOINT, { cache: 'no-store' });
    if (!res.ok) return undefined;
    const data = (await res.json()) as { request: BrandingRequest | null };
    return data.request;
  } catch {
    // Status is a nicety; the form still works without it.
    return undefined;
  }
}

/** The logo as drafted: a picked file with its preview, or taken away. */
type LogoDraft = { file: File; url: string } | 'remove' | null;

function errorKey(status: number, code: string | undefined) {
  if (status === 429) return 'errors.rateLimited' as const;
  if (code === 'empty') return 'errors.empty' as const;
  if (code === 'too_large') return 'errors.tooLarge' as const;
  if (code === 'file_type') return 'errors.fileType' as const;
  if (status === 401 || status === 403) return 'errors.forbidden' as const;
  return 'errors.unexpected' as const;
}

/**
 * Settings → Logo & theme. Every member sees the current logo and colour;
 * admins and owners draft a new logo, a new colour or both here and send
 * them as one request. Nothing changes for the workspace until a platform
 * admin approves it (/admin/logos), and one decision covers both.
 */
export function WorkspaceLogoSettings() {
  const t = useTranslations('Settings.logo');
  const format = useFormatter();
  const { account, canEditSettings, profileLoading } = useAuth();
  const [request, setRequest] = useState<BrandingRequest | null>(null);
  const [clearing, setClearing] = useState(false);
  const [sending, setSending] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const currentColor = normalizeBrandColor(account?.brand_color) ?? DEFAULT_BRAND_COLOR;
  const [logoDraft, setLogoDraft] = useState<LogoDraft>(null);
  // Null until edited, so the field follows the colour in use.
  const [colorText, setColorText] = useState<string | null>(null);

  useEffect(() => {
    if (!account?.id) return;
    let cancelled = false;
    void fetchRequest().then((next) => {
      if (!cancelled && next !== undefined) setRequest(next);
    });
    return () => {
      cancelled = true;
    };
    // A changed live logo or colour (approved meanwhile) is a reason to re-check.
  }, [account?.id, account?.logo_updated_at, account?.brand_color]);

  // Free a replaced preview, and the last one on the way out.
  useEffect(() => {
    if (!logoDraft || logoDraft === 'remove') return;
    return () => URL.revokeObjectURL(logoDraft.url);
  }, [logoDraft]);

  const discard = () => {
    setLogoDraft(null);
    setColorText(null);
  };

  const canEdit = canEditSettings && !profileLoading;
  const currentLogo = ownLogoUrl(account?.logo_updated_at);
  const draftLogo = logoDraft === 'remove' ? null : (logoDraft?.url ?? currentLogo);
  const text = colorText ?? currentColor;
  const picked = normalizeBrandColor(text);
  const colorDirty = picked !== currentColor;
  const dirty = logoDraft !== null || colorDirty;

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so the same file can be picked again
    if (!file) return;
    if (!isLogoMime(file.type)) {
      toast.error(t('errors.fileType'));
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      toast.error(t('errors.tooLarge'));
      return;
    }
    setLogoDraft({ file, url: URL.createObjectURL(file) });
  };

  const send = async () => {
    if (!dirty || picked === null) return;
    setSending(true);
    try {
      const body = new FormData();
      if (logoDraft === 'remove') body.append('logo', 'remove');
      else if (logoDraft) body.append('file', logoDraft.file);
      if (colorDirty) body.append('color', picked === DEFAULT_BRAND_COLOR ? 'default' : picked);
      const res = await fetch(ENDPOINT, { method: 'POST', body });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { code?: string } | null;
        toast.error(t(errorKey(res.status, err?.code)));
        return;
      }
      setRequest(((await res.json()) as { request: BrandingRequest }).request);
      discard();
      toast.success(t('sentForApproval'));
    } catch {
      toast.error(t('errors.network'));
    } finally {
      setSending(false);
    }
  };

  const clearRequest = async () => {
    setClearing(true);
    try {
      const res = await fetch(ENDPOINT, { method: 'DELETE' });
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

  const pendingLogoSrc =
    request?.status === 'pending' && request.logo_change === 'set'
      ? `${ENDPOINT}?image=1&v=${encodeURIComponent(new Date(request.requested_at).getTime())}`
      : null;

  return (
    <section className="max-w-2xl animate-in space-y-4 fade-in-50 duration-200">
      <SettingsPanelHead title={t('title')} description={t('description')} />

      {request?.status === 'pending' ? (
        <div className="flex flex-wrap items-center gap-4 rounded-lg border border-status-warning/30 bg-status-warning-bg p-3">
          <div className="min-w-0 flex-1 basis-64 text-sm">
            <p className="flex items-center gap-1.5 font-medium text-status-warning">
              <Clock className="size-4 shrink-0" aria-hidden />
              {t('pendingTitle')}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {t('pendingDesc', {
                time: format.dateTime(new Date(request.requested_at), { dateStyle: 'medium', timeStyle: 'short' }),
              })}
            </p>
            <ul className="mt-2 flex flex-wrap gap-2 text-xs text-foreground">
              {request.logo_change ? (
                <li className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-2 py-1">
                  {pendingLogoSrc ? (
                    // eslint-disable-next-line @next/next/no-img-element -- authenticated API route
                    <img src={pendingLogoSrc} alt="" className="size-8 object-contain" />
                  ) : null}
                  {t(request.logo_change === 'set' ? 'pendingLogo' : 'pendingLogoRemoval')}
                </li>
              ) : null}
              {request.color_change ? (
                <li className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-2 py-1">
                  <span
                    aria-hidden
                    className="size-5 rounded-full border border-border"
                    style={{ background: request.brand_color ?? DEFAULT_BRAND_COLOR }}
                  />
                  {request.brand_color
                    ? t('pendingColor', { color: request.brand_color.toUpperCase() })
                    : t('pendingColorDefault')}
                </li>
              ) : null}
            </ul>
          </div>
          {canEdit ? (
            <Button type="button" variant="ghost" size="sm" onClick={clearRequest} disabled={clearing || sending}>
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
              disabled={clearing || sending}
              aria-label={t('dismiss')}
              title={t('dismiss')}
            >
              <X className="size-4" />
            </Button>
          ) : null}
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-foreground">
            <ImageIcon className="size-4 text-primary" />
            {t('cardTitle')}
          </CardTitle>
          <CardDescription className="text-muted-foreground">{t('cardDesc')}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-5">
            <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted">
              {draftLogo ? (
                // eslint-disable-next-line @next/next/no-img-element -- authenticated API route or a local preview
                <img src={draftLogo} alt="" className="size-full object-contain p-1.5" />
              ) : (
                <BrandMark className="size-12 opacity-60" />
              )}
            </div>
            {canEdit ? (
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex flex-wrap gap-2">
                  <input ref={fileRef} type="file" accept={LOGO_ACCEPT} className="hidden" onChange={onPick} />
                  <Button type="button" variant="outline" onClick={() => fileRef.current?.click()} disabled={sending}>
                    <Upload className="size-4" />
                    {draftLogo ? t('replace') : t('upload')}
                  </Button>
                  {logoDraft ? (
                    <Button type="button" variant="ghost" onClick={() => setLogoDraft(null)} disabled={sending}>
                      <Undo2 className="size-4" />
                      {t('undo')}
                    </Button>
                  ) : currentLogo ? (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setLogoDraft('remove')}
                      disabled={sending}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <Trash2 className="size-4" />
                      {t('remove')}
                    </Button>
                  ) : null}
                </div>
                <p className="text-xs text-muted-foreground">{t('hintApproval')}</p>
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <WorkspaceThemeSettings
        current={currentColor}
        text={text}
        onTextChange={setColorText}
        canEdit={canEdit && !sending}
      />

      {canEdit ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" onClick={() => void send()} disabled={sending || !dirty || picked === null}>
            {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" aria-hidden />}
            {sending ? t('sending') : t('send')}
          </Button>
          {dirty ? (
            <Button type="button" variant="ghost" onClick={discard} disabled={sending}>
              {t('discard')}
            </Button>
          ) : null}
          <p className="basis-full text-xs text-muted-foreground">{t('sendHint')}</p>
        </div>
      ) : profileLoading ? null : (
        <p className="text-xs text-muted-foreground">{t('adminOnlyHint')}</p>
      )}
    </section>
  );
}
