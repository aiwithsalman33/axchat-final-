'use client';

import { ArrowUpRight } from 'lucide-react';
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
    <div className="mt-8 space-y-7">
      {RAIL_GROUPS.filter(({ group }) => group !== 'top').map(({ group }) => {
        const items = SETTINGS_SECTIONS.filter((s) => SECTION_META[s].group === group);
        if (items.length === 0) return null;
        return (
          <section key={group} aria-labelledby={`settings-group-${group}`}>
            <h2
              id={`settings-group-${group}`}
              className="mb-3 text-xs font-semibold tracking-[0.08em] text-muted-foreground uppercase"
            >
              {t(`groups.${group}`)}
            </h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
              {items.map((section) => {
                const Icon = SECTION_META[section].icon;
                return (
                  <button
                    key={section}
                    type="button"
                    onClick={() => onSelect(section)}
                    className={cn(
                      'group relative flex aspect-[4/3] flex-col justify-between overflow-hidden rounded-2xl border border-border bg-card p-4 text-left shadow-card',
                      'transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-primary-soft-2 hover:shadow-[0_14px_30px_-14px_rgb(99_85_235/0.35)]',
                      'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                    )}
                  >
                    <span className="flex items-start justify-between">
                      <span className="grid size-10 place-items-center rounded-xl bg-primary-soft text-link transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                        <Icon className="size-5" aria-hidden />
                      </span>
                      <ArrowUpRight
                        className="size-4 text-muted-foreground opacity-0 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100"
                        aria-hidden
                      />
                    </span>
                    <span>
                      <span className="block font-heading text-sm font-semibold text-foreground">
                        {t(`sections.${section}`)}
                      </span>
                      <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">
                        {t(`cardDesc.${section}`)}
                      </span>
                    </span>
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
