'use client';

import { useEffect, useRef } from 'react';
import { Code2, LifeBuoy, PlugZap, UsersRound, User, LayoutGrid, Settings2, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { cn } from '@/lib/utils';
import {
  RAIL_GROUPS,
  SECTION_META,
  SETTINGS_SECTIONS,
  type SettingsSection,
} from './settings-sections';

// Width at/above which the rail is a vertical column (already in view, so
// no auto-scroll needed). Mirrors the Tailwind `lg:` breakpoint that
// drives the row→column switch in the markup below — keep the two in sync.
const GROUP_ICONS: Record<string, LucideIcon> = {
  top: LayoutGrid,
  integrations: PlugZap,
  account: User,
  team: UsersRound,
  workspace: Settings2,
  developer: Code2,
  help: LifeBuoy,
};

const RAIL_DESKTOP_MIN_PX = 1024;

/**
 * The settings left rail — grouped, vertical on desktop and a
 * horizontal scroller on narrow screens (mirrors the mockup's ≤920px
 * behaviour). The active item auto-scrolls into view when the rail is
 * horizontal so a deep-linked section is never off-screen.
 */
export function SettingsRail({
  active,
  onSelect,
}: {
  active: SettingsSection;
  onSelect: (section: SettingsSection) => void;
}) {
  const t = useTranslations('Settings');
  const activeRef = useRef<HTMLButtonElement>(null);

  // When horizontal (mobile), keep the active chip in view. On desktop
  // the rail is a static column, so skip.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia(`(min-width: ${RAIL_DESKTOP_MIN_PX}px)`).matches) return;
    activeRef.current?.scrollIntoView({
      inline: 'center',
      block: 'nearest',
      behavior: 'smooth',
    });
  }, [active]);

  const activeGroup = SECTION_META[active].group;
  return (
    <nav aria-label={t('sectionsNav')} className="flex flex-col gap-1">
      {RAIL_GROUPS.map(({ group }) => {
        const items = SETTINGS_SECTIONS.filter(
          (s) => SECTION_META[s].group === group && s !== 'templates',
        );
        const first = items[0];
        if (!first) return null;
        const meta = SECTION_META[first];
        const Icon = GROUP_ICONS[group] ?? meta.icon;
        const isActive = group === activeGroup;
        const label = group === 'top' ? t(`sections.${first}`) : t(`groups.${group}`);
        return (
          <button
            key={group}
            ref={isActive ? activeRef : undefined}
            type="button"
            onClick={() => onSelect(isActive ? active : first)}
            aria-current={isActive ? 'page' : undefined}
            className={cn(
              'relative flex h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium whitespace-nowrap transition-colors',
              isActive
                ? 'bg-primary-soft text-primary-soft-foreground'
                : 'text-foreground/80 hover:bg-secondary hover:text-foreground',
            )}
          >
            <Icon className={cn('size-4.5 shrink-0 stroke-[1.75]', isActive && 'text-primary')} />
            <span className="flex-1">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** Horizontal tabs for the sections inside the active rail item. */
export function SettingsTabs({
  active,
  onSelect,
}: {
  active: SettingsSection;
  onSelect: (section: SettingsSection) => void;
}) {
  const t = useTranslations('Settings');
  const group = SECTION_META[active].group;
  const items = SETTINGS_SECTIONS.filter(
    (s) => SECTION_META[s].group === group && s !== 'templates',
  );
  if (items.length < 2) return null;
  return (
    <div role="tablist" className="mb-5 flex gap-1 overflow-x-auto border-b border-border">
      {items.map((s) => {
        const isActive = s === active;
        return (
          <button
            key={s}
            role="tab"
            type="button"
            aria-selected={isActive}
            onClick={() => onSelect(s)}
            className={cn(
              '-mb-px h-10 shrink-0 border-b-2 px-4 text-sm font-medium whitespace-nowrap transition-colors',
              isActive
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {t(`sections.${s}`)}
          </button>
        );
      })}
    </div>
  );
}
