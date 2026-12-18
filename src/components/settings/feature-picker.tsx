'use client';

// Choose which parts of the app a staff member sees
// (src/lib/auth/features.ts). `null` = every feature.

import { useId } from 'react';
import { useTranslations } from 'next-intl';

import { Checkbox } from '@/components/ui/checkbox';
import { FEATURES, type Feature } from '@/lib/auth/features';
import { cn } from '@/lib/utils';

export function FeaturePicker({
  value,
  onChange,
  disabled,
}: {
  value: Feature[] | null;
  onChange: (next: Feature[] | null) => void;
  disabled?: boolean;
}) {
  const t = useTranslations('Settings.members.access');
  const tf = useTranslations('Features');
  const id = useId();
  const selected = new Set<Feature>(value ?? FEATURES);
  const all = selected.size === FEATURES.length;

  const toggle = (f: Feature, on: boolean) => {
    const next = new Set(selected);
    if (on) next.add(f);
    else next.delete(f);
    const list = FEATURES.filter((x) => next.has(x));
    onChange(list.length === FEATURES.length ? null : list);
  };

  return (
    <div className="space-y-3">
      <label
        htmlFor={`${id}-all`}
        className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-muted/40 px-3 py-2.5"
      >
        <Checkbox
          id={`${id}-all`}
          checked={all}
          indeterminate={!all && selected.size > 0}
          disabled={disabled}
          onCheckedChange={(on) => onChange(on ? null : [])}
        />
        <span className="min-w-0">
          <span className="block text-sm font-medium text-foreground">{t('allFeatures')}</span>
          <span className="block text-xs text-muted-foreground">{t('allFeaturesHint')}</span>
        </span>
      </label>

      <ul className="grid gap-1 sm:grid-cols-2">
        {FEATURES.map((f) => {
          const checked = selected.has(f);
          return (
            <li key={f}>
              <label
                htmlFor={`${id}-${f}`}
                className={cn(
                  'flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 transition-colors hover:bg-muted/60',
                  disabled && 'cursor-not-allowed opacity-60'
                )}
              >
                <Checkbox
                  id={`${id}-${f}`}
                  className="mt-0.5"
                  checked={checked}
                  disabled={disabled}
                  onCheckedChange={(on) => toggle(f, on === true)}
                />
                <span className="min-w-0">
                  <span className="block text-sm text-foreground">{tf(`${f}.label`)}</span>
                  <span className="block text-xs text-muted-foreground">{tf(`${f}.hint`)}</span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">{t('alwaysOn')}</p>
    </div>
  );
}

/** "All features", "No features", or the list of labels. */
export function useFeatureSummary() {
  const t = useTranslations('Settings.members.access');
  const tf = useTranslations('Features');
  return (value: readonly string[] | null | undefined) => {
    if (value == null) return t('summaryAll');
    const list = FEATURES.filter((f) => value.includes(f));
    if (list.length === 0) return t('summaryNone');
    return list.map((f) => tf(`${f}.label`)).join(', ');
  };
}
