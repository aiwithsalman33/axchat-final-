'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  FileText,
  Inbox,
  LayoutDashboard,
  LifeBuoy,
  Megaphone,
  Settings,
  Sparkles,
  UsersRound,
  Workflow,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

/** Bump to show the tour again to everyone after a big change. */
const TOUR_KEY = 'axchat:product-tour:v1';
/** Fired by the "Take the tour" card to replay the tour. */
export const TOUR_EVENT = 'axchat:start-tour';

const STEPS: { id: string; icon: LucideIcon; href?: string }[] = [
  { id: 'welcome', icon: Sparkles },
  { id: 'dashboard', icon: LayoutDashboard, href: '/dashboard' },
  { id: 'inbox', icon: Inbox, href: '/inbox' },
  { id: 'contacts', icon: UsersRound, href: '/contacts' },
  { id: 'templates', icon: FileText, href: '/templates' },
  { id: 'broadcasts', icon: Megaphone, href: '/broadcasts' },
  { id: 'automations', icon: Workflow, href: '/automations' },
  { id: 'settings', icon: Settings, href: '/settings' },
  { id: 'help', icon: LifeBuoy, href: '/settings?tab=support' },
];

export function startProductTour() {
  window.dispatchEvent(new Event(TOUR_EVENT));
}

/**
 * The guided product tour. Opens by itself the first time someone opens
 * the dashboard, and again whenever startProductTour() is called. Each
 * step is an animated card about one area of the product.
 */
export function ProductTour() {
  const t = useTranslations('Dashboard.tour');
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    let seen = true;
    try {
      seen = window.localStorage.getItem(TOUR_KEY) === 'done';
    } catch {
      // Storage blocked: don't nag on every visit.
    }
    const timer = seen ? undefined : window.setTimeout(() => setOpen(true), 600);
    const start = () => {
      setStep(0);
      setOpen(true);
    };
    window.addEventListener(TOUR_EVENT, start);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener(TOUR_EVENT, start);
    };
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    try {
      window.localStorage.setItem(TOUR_KEY, 'done');
    } catch {
      // ignore
    }
  }, []);

  const current = STEPS[step];
  const Icon = current.icon;
  const last = step === STEPS.length - 1;

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
      <DialogContent showCloseButton={false} className="overflow-hidden p-0 sm:max-w-lg">
        {/* Animated stage */}
        <div className="relative grid h-44 place-items-center overflow-hidden bg-gradient-to-br from-primary-soft via-card to-primary-soft-2">
          <div className="absolute size-56 animate-[spin_18s_linear_infinite] rounded-full border border-dashed border-primary/25" />
          <div className="absolute size-36 animate-[spin_12s_linear_infinite_reverse] rounded-full border border-primary/20" />
          <div
            key={current.id}
            className="relative grid size-20 animate-in zoom-in-50 fade-in-0 place-items-center rounded-3xl bg-primary text-primary-foreground shadow-[0_18px_40px_-12px_rgb(99_85_235/0.6)] duration-500"
          >
            <Icon className="size-9" aria-hidden />
          </div>
          <button
            type="button"
            onClick={close}
            aria-label={t('skip')}
            className="absolute top-3 right-3 grid size-8 place-items-center rounded-full bg-card/80 text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <div key={`text-${current.id}`} className="animate-in fade-in-0 slide-in-from-bottom-2 space-y-2 px-6 pt-5 duration-300">
          <p className="text-xs font-medium text-link">{t('stepOf', { step: step + 1, total: STEPS.length })}</p>
          <DialogTitle className="font-heading text-xl">{t(`steps.${current.id}.title`)}</DialogTitle>
          <DialogDescription className="text-sm leading-relaxed">{t(`steps.${current.id}.body`)}</DialogDescription>
          {current.href && step > 0 ? (
            <Link href={current.href} onClick={close} className="inline-block text-sm font-medium text-link hover:underline">
              {t('openIt')} →
            </Link>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-3 px-6 pt-4 pb-6">
          <div className="flex gap-1.5" aria-hidden>
            {STEPS.map((s, i) => (
              <span
                key={s.id}
                className={cn('h-1.5 rounded-full transition-all duration-300', i === step ? 'w-6 bg-primary' : 'w-1.5 bg-border')}
              />
            ))}
          </div>
          <div className="flex gap-2">
            {step > 0 ? (
              <Button variant="ghost" size="sm" onClick={() => setStep(step - 1)}>
                <ArrowLeft aria-hidden />
                {t('back')}
              </Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={close}>
                {t('skip')}
              </Button>
            )}
            <Button size="sm" onClick={() => (last ? close() : setStep(step + 1))}>
              {last ? t('finish') : step === 0 ? t('start') : t('next')}
              {last ? null : <ArrowRight aria-hidden />}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
