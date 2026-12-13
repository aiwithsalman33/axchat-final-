'use client';

import { useEffect, useId, useState } from 'react';
import { Check, Loader2, Palette, RotateCcw, TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/use-auth';
import { createClient } from '@/lib/data/client';
import {
  BRAND_COLOR_PRESETS,
  brandThemeCss,
  contrastOnWhite,
  DEFAULT_BRAND_COLOR,
  normalizeBrandColor,
} from '@/lib/brand-color';
import { cn } from '@/lib/utils';

/**
 * Settings → Logo & theme → Theme colour. One colour (a hex code, the
 * picker or a preset) replaces the default indigo across the user panel
 * for everyone in the workspace; backgrounds stay white. The whole app
 * previews the colour while it's being picked, and keeps it once saved.
 * Admins and owners only (the accounts_update policy enforces the same).
 */
export function WorkspaceThemeSettings() {
  const t = useTranslations('Settings.logo.theme');
  const db = createClient();
  const { account, accountId, canEditSettings, profileLoading, refreshProfile } = useAuth();
  const saved = normalizeBrandColor(account?.brand_color);
  const current = saved ?? DEFAULT_BRAND_COLOR;
  const [text, setText] = useState(current);
  const [saving, setSaving] = useState(false);
  const hexId = useId();

  // Follow the saved colour once the account loads, and after a save.
  useEffect(() => {
    setText(current);
  }, [current]);

  const canEdit = canEditSettings && !profileLoading;
  const picked = normalizeBrandColor(text);
  const dirty = picked !== null && picked !== current;
  const lowContrast = picked !== null && contrastOnWhite(picked) < 3;

  async function save(next: string | null) {
    if (!accountId) return;
    setSaving(true);
    const { error } = await db.from('accounts').update({ brand_color: next }).eq('id', accountId);
    if (error) {
      setSaving(false);
      toast.error(t('saveFailed'));
      return;
    }
    await refreshProfile();
    setSaving(false);
    toast.success(next ? t('saved') : t('resetDone'));
  }

  return (
    <Card>
      {/* Live preview: the whole app takes the colour while it's picked. */}
      {canEdit && dirty && picked ? <style dangerouslySetInnerHTML={{ __html: brandThemeCss(picked) }} /> : null}
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-foreground">
          <Palette className="size-4 text-primary" />
          {t('cardTitle')}
        </CardTitle>
        <CardDescription className="text-muted-foreground">{t('cardDesc')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-2 sm:max-w-sm">
          <Label htmlFor={hexId}>{t('hexLabel')}</Label>
          <div className="flex items-center gap-2">
            <input
              type="color"
              aria-label={t('pickerLabel')}
              value={picked ?? current}
              disabled={!canEdit}
              onChange={(e) => setText(e.target.value)}
              className="size-9 shrink-0 cursor-pointer rounded-lg border border-border bg-card p-0.5 disabled:cursor-not-allowed disabled:opacity-60"
            />
            <Input
              id={hexId}
              value={text}
              maxLength={7}
              spellCheck={false}
              autoComplete="off"
              disabled={!canEdit}
              placeholder="#4f46e5"
              aria-invalid={picked === null || undefined}
              onChange={(e) => setText(e.target.value)}
              className="font-mono uppercase"
            />
          </div>
          {picked === null ? <p className="text-xs text-destructive">{t('invalidHex')}</p> : null}
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium text-foreground">{t('presets')}</p>
          <div className="flex flex-wrap gap-2">
            {BRAND_COLOR_PRESETS.map((hex) => {
              const on = picked === hex;
              return (
                <button
                  key={hex}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => setText(hex)}
                  aria-label={hex === DEFAULT_BRAND_COLOR ? `${hex} (${t('default')})` : hex}
                  aria-pressed={on}
                  title={hex}
                  className={cn(
                    'flex size-8 items-center justify-center rounded-full ring-offset-2 ring-offset-card transition-shadow disabled:cursor-not-allowed disabled:opacity-60',
                    on ? 'ring-2 ring-foreground' : 'hover:ring-2 hover:ring-border',
                  )}
                  style={{ background: hex }}
                >
                  {on ? <Check className="size-4" style={{ color: contrastOnWhite(hex) >= 3 ? '#fff' : '#18181b' }} aria-hidden /> : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* What it looks like: a button, a soft badge and a link. */}
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card-2 p-3">
          <span className="text-xs font-medium text-muted-foreground">{t('preview')}</span>
          <span className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground">
            {t('sampleButton')}
          </span>
          <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-medium text-primary-soft-foreground">
            {t('sampleBadge')}
          </span>
          <span className="text-sm font-medium text-primary underline-offset-2 hover:underline">{t('sampleLink')}</span>
        </div>

        {lowContrast ? (
          <p className="flex items-start gap-1.5 text-xs text-status-warning">
            <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
            {t('lowContrast')}
          </p>
        ) : null}

        {canEdit ? (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => picked && void save(picked)} disabled={saving || !dirty}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : null}
              {saving ? t('saving') : t('save')}
            </Button>
            {dirty ? (
              <Button variant="ghost" onClick={() => setText(current)} disabled={saving}>
                {t('discard')}
              </Button>
            ) : null}
            {saved ? (
              <Button variant="outline" onClick={() => void save(null)} disabled={saving}>
                <RotateCcw className="size-4" aria-hidden />
                {t('reset')}
              </Button>
            ) : null}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">{t('adminOnlyHint')}</p>
        )}
      </CardContent>
    </Card>
  );
}
