'use client';

import { useId } from 'react';
import { Check, Palette, RotateCcw, TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  BRAND_COLOR_PRESETS,
  brandThemeCss,
  contrastOnWhite,
  DEFAULT_BRAND_COLOR,
  normalizeBrandColor,
} from '@/lib/brand-color';
import { cn } from '@/lib/utils';

/** The product default first, then the ready-made colours. */
const SWATCHES: readonly string[] = [DEFAULT_BRAND_COLOR, ...BRAND_COLOR_PRESETS];

/**
 * Settings → Logo & theme → Theme colour: the picker. One colour (a hex
 * code, the picker or a preset) replaces the default indigo across the
 * user panel for everyone in the workspace; backgrounds stay white. The
 * whole app previews the colour while it's being picked, for this person
 * only. WorkspaceLogoSettings owns the draft and sends it for approval
 * together with the logo.
 */
export function WorkspaceThemeSettings({
  current,
  text,
  onTextChange,
  canEdit,
}: {
  /** The colour in use now. */
  current: string;
  /** The draft, as typed. */
  text: string;
  onTextChange: (text: string) => void;
  canEdit: boolean;
}) {
  const t = useTranslations('Settings.logo.theme');
  const hexId = useId();
  const picked = normalizeBrandColor(text);
  const lowContrast = picked !== null && contrastOnWhite(picked) < 3;

  return (
    <Card>
      {/* Live preview: the whole app takes the colour while it's picked. */}
      {canEdit && picked && picked !== current ? (
        <style dangerouslySetInnerHTML={{ __html: brandThemeCss(picked) }} />
      ) : null}
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-primary-soft-2 bg-primary-soft text-primary-soft-foreground">
            <Palette className="size-4" aria-hidden />
          </span>
          {t('cardTitle')}
        </CardTitle>
        <CardDescription>{t('cardDesc')}</CardDescription>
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
              onChange={(e) => onTextChange(e.target.value)}
              className="size-9 shrink-0 cursor-pointer rounded-lg border border-border bg-card p-0.5 disabled:cursor-not-allowed disabled:opacity-60"
            />
            <Input
              id={hexId}
              value={text}
              maxLength={7}
              spellCheck={false}
              autoComplete="off"
              disabled={!canEdit}
              placeholder={DEFAULT_BRAND_COLOR}
              aria-invalid={picked === null || undefined}
              onChange={(e) => onTextChange(e.target.value)}
              className="font-mono uppercase"
            />
          </div>
          {picked === null ? <p className="text-xs text-destructive">{t('invalidHex')}</p> : null}
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium text-foreground">{t('presets')}</p>
          <div className="flex flex-wrap gap-2">
            {SWATCHES.map((hex) => {
              const on = picked === hex;
              return (
                <button
                  key={hex}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => onTextChange(hex)}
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
          <span className="text-sm font-medium text-link underline-offset-2 hover:underline">{t('sampleLink')}</span>
        </div>

        {lowContrast ? (
          <p className="flex items-start gap-1.5 text-xs text-status-warning">
            <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
            {t('lowContrast')}
          </p>
        ) : null}

        {canEdit && current !== DEFAULT_BRAND_COLOR && picked !== DEFAULT_BRAND_COLOR ? (
          <Button type="button" variant="outline" onClick={() => onTextChange(DEFAULT_BRAND_COLOR)}>
            <RotateCcw className="size-4" aria-hidden />
            {t('reset')}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
