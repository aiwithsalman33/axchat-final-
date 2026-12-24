'use client';

import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { cn } from '@/lib/utils';
import {
  RAIL_GROUPS,
  SECTION_META,
  SETTINGS_SECTIONS,
  type SettingsSection,
} from './settings-sections';

/**
 * Settings landing: every section as a compact card, grouped, in a grid.
 * A card opens that section's own page (`?tab=`). Replaces the long
 * one-by-one vertical list as the way into Settings.
 */
export function SettingsCardGrid({ onSelect }: { onSelect: (section: SettingsSection) => void }) {
  const t = useTranslations('Settings');

  return (
    <div className="mt-6 space-y-5">
      {RAIL_GROUPS.filter(({ group }) => group !== 'top').map(({ group }) => {
        const items = SETTINGS_SECTIONS.filter((s) => SECTION_META[s].group === group);
        if (items.length === 0) return null;
        return (
          <section key={group} aria-labelledby={`settings-group-${group}`}>
            <h2
              id={`settings-group-${group}`}
              className="mb-2 text-xs font-semibold tracking-[0.08em] text-muted-foreground uppercase"
            >
              {t(`groups.${group}`)}
            </h2>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((section) => {
                const Icon = SECTION_META[section].icon;
                return (
                  <button
                    key={section}
                    type="button"
                    onClick={() => onSelect(section)}
                    className={cn(
                      'group flex h-[72px] items-center gap-3 rounded-xl border border-border bg-card px-3.5 text-left shadow-card',
                      'transition-[border-color,background-color,box-shadow] duration-150 hover:border-primary-soft-2 hover:bg-card-2 hover:shadow-[0_6px_16px_-10px_rgb(99_85_235/0.35)]',
                      'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                    )}
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-link transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                      <Icon className="size-[18px]" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-foreground">
                        {t(`sections.${section}`)}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {t(`cardDesc.${section}`)}
                      </span>
                    </span>
                    <ChevronRight
                      className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
