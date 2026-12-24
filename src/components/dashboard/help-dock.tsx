'use client';

import Link from 'next/link';
import { ArrowUpRight, BookOpen, Compass, LifeBuoy, PlayCircle, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { brand } from '@/config/brand';
import { cn } from '@/lib/utils';

import { startProductTour } from './product-tour';

const TUTORIALS_URL = brand.social.find((s) => s.id === 'youtube')?.href ?? '/docs';

/**
 * PINNED DASHBOARD FOOTER. Do not move or remove.
 *
 * Help & support, the product tour, and the video tutorials and docs
 * always sit at the bottom of the main dashboard. The dashboard page
 * renders this outside all of its conditional blocks, so changes to the
 * cards above can't hide it. Keep it that way.
 */
export function HelpDock() {
  const t = useTranslations('Dashboard.helpDock');

  return (
    <section aria-label={t('label')} className="border-t border-border pt-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <DockCard
          icon={LifeBuoy}
          title={t('help.title')}
          body={t('help.body')}
          tone="primary"
          actions={
            <>
              <DockLink href="/settings?tab=support">{t('help.contact')}</DockLink>
              <DockLink href="/docs" external>
                {t('help.center')}
              </DockLink>
            </>
          }
        />
        <DockCard
          icon={Compass}
          title={t('tour.title')}
          body={t('tour.body')}
          actions={
            <button type="button" onClick={startProductTour} className={linkClass}>
              {t('tour.start')}
              <ArrowUpRight className="size-3.5" aria-hidden />
            </button>
          }
        />
        <DockCard
          icon={PlayCircle}
          title={t('videos.title')}
          body={t('videos.body')}
          actions={
            <>
              <DockLink href={TUTORIALS_URL} external>
                {t('videos.watch')}
              </DockLink>
              <DockLink href="/docs" external icon={BookOpen}>
                {t('videos.docs')}
              </DockLink>
            </>
          }
        />
      </div>
    </section>
  );
}

const linkClass =
  'inline-flex items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary hover:text-link';

function DockLink({
  href,
  external,
  icon: Icon,
  children,
}: {
  href: string;
  external?: boolean;
  icon?: LucideIcon;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={linkClass}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
    >
      {Icon ? <Icon className="size-3.5" aria-hidden /> : null}
      {children}
      <ArrowUpRight className="size-3.5" aria-hidden />
    </Link>
  );
}

function DockCard({
  icon: Icon,
  title,
  body,
  actions,
  tone,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  actions: React.ReactNode;
  tone?: 'primary';
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-2xl border p-5 shadow-card',
        tone === 'primary' ? 'border-primary-soft-2 bg-primary-soft' : 'border-border bg-card',
      )}
    >
      <div className="flex items-center gap-3">
        <span
          className={cn(
            'grid size-10 place-items-center rounded-xl',
            tone === 'primary' ? 'bg-primary text-primary-foreground' : 'bg-primary-soft text-link',
          )}
        >
          <Icon className="size-5" aria-hidden />
        </span>
        <h2 className="font-heading text-base font-semibold text-foreground">{title}</h2>
      </div>
      <p className="text-sm text-muted-foreground">{body}</p>
      <div className="mt-auto flex flex-wrap gap-2">{actions}</div>
    </div>
  );
}
