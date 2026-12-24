'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, Circle, Clock, Lightbulb, ListChecks } from 'lucide-react';

import { buttonVariants } from '@/components/ui/button';
import { MockScreen } from '@/components/guide/mock-screen';
import { GUIDE_GROUPS, GUIDES, type Guide } from '@/content/setup-guide';
import { cn } from '@/lib/utils';

const DONE_KEY = 'axchat:guide-done:v1';

export default function GuidePage() {
  return (
    <Suspense fallback={null}>
      <GuideInner />
    </Suspense>
  );
}

function useDone() {
  const [done, setDone] = useState<Set<string>>(new Set());
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DONE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from storage after mount
      if (raw) setDone(new Set(JSON.parse(raw) as string[]));
    } catch {
      // ignore
    }
  }, []);
  const toggle = (id: string) =>
    setDone((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        window.localStorage.setItem(DONE_KEY, JSON.stringify([...next]));
      } catch {
        // ignore
      }
      return next;
    });
  return [done, toggle] as const;
}

function GuideInner() {
  const router = useRouter();
  const params = useSearchParams();
  const guide = GUIDES.find((g) => g.id === params.get('g')) ?? GUIDES[0];
  const index = GUIDES.indexOf(guide);
  const [done, toggle] = useDone();
  const [origin, setOrigin] = useState('');
  // eslint-disable-next-line react-hooks/set-state-in-effect -- window is only available after mount
  useEffect(() => setOrigin(window.location.origin), []);

  const webhook = `${origin || 'https://your-domain'}/api/whatsapp/webhook`;
  const fill = useMemo(() => (s: string) => s.replaceAll('{{WEBHOOK}}', webhook), [webhook]);

  const open = (g: Guide) => {
    router.replace(`/guide?g=${g.id}`, { scroll: false });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const prev = GUIDES[index - 1];
  const next = GUIDES[index + 1];

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-foreground">
            <BookOpen className="size-6 text-link" aria-hidden />
            Setup guide
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Step-by-step help for every feature, from connecting WhatsApp and Meta Ads to your first campaign.
          </p>
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <ListChecks className="size-4" aria-hidden />
          {done.size} of {GUIDES.length} done
          <span className="h-1.5 w-28 overflow-hidden rounded-full bg-border">
            <span
              className="block h-full rounded-full bg-primary transition-all"
              style={{ width: `${(done.size / GUIDES.length) * 100}%` }}
            />
          </span>
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-6 lg:flex-row lg:items-start">
        {/* Guide list */}
        <nav aria-label="Guides" className="lg:sticky lg:top-6 lg:w-64 lg:shrink-0">
          <div className="space-y-4 rounded-2xl border border-border bg-card p-3 shadow-card">
            {GUIDE_GROUPS.map((group) => (
              <div key={group.id}>
                <div className="px-2 pb-1 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                  {group.label}
                </div>
                {GUIDES.filter((g) => g.group === group.id).map((g) => {
                  const active = g.id === guide.id;
                  const isDone = done.has(g.id);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => open(g)}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors',
                        active ? 'bg-primary-soft font-medium text-link' : 'text-foreground hover:bg-secondary',
                      )}
                    >
                      {isDone ? (
                        <CheckCircle2 className="size-4 shrink-0 text-status-good-text" aria-label="Done" />
                      ) : (
                        <Circle className="size-4 shrink-0 text-muted-foreground/50" aria-hidden />
                      )}
                      <span className="truncate">{g.title}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </nav>

        {/* Guide body */}
        <article key={guide.id} className="min-w-0 flex-1 animate-in fade-in-0 duration-200">
          <header className="rounded-2xl border border-border bg-card p-5 shadow-card">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-xl font-semibold text-foreground">{guide.title}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{guide.summary}</p>
                <p className="mt-2 flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Clock className="size-3.5" aria-hidden /> About {guide.minutes} min
                  </span>
                  <span>{guide.steps.length} steps</span>
                </p>
              </div>
              {guide.link ? (
                <Link href={guide.link.href} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                  {guide.link.label}
                  <ArrowRight aria-hidden />
                </Link>
              ) : null}
            </div>
            {guide.before ? (
              <div className="mt-4 rounded-xl bg-primary-soft p-3.5 text-sm">
                <div className="mb-1 font-semibold text-foreground">Before you start</div>
                <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">
                  {guide.before.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </header>

          <ol className="mt-5 space-y-4">
            {guide.steps.map((step, i) => (
              <li key={step.title} className="rounded-2xl border border-border bg-card p-5 shadow-card">
                <div className={cn('grid gap-5', step.shot && 'xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]')}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-3">
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                        {i + 1}
                      </span>
                      <h3 className="text-base font-semibold text-foreground">{step.title}</h3>
                    </div>
                    <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{fill(step.body)}</p>
                    {step.points ? (
                      <ol className="mt-3 space-y-1.5 text-sm text-foreground">
                        {step.points.map((p, j) => (
                          <li key={j} className="flex gap-2">
                            <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-amber-500 text-[9px] font-bold text-white">
                              {j + 1}
                            </span>
                            <span className="break-words">{fill(p)}</span>
                          </li>
                        ))}
                      </ol>
                    ) : null}
                    {step.tip ? (
                      <p className="mt-3 flex gap-2 rounded-lg bg-status-warning-bg p-2.5 text-xs text-foreground">
                        <Lightbulb className="size-4 shrink-0 text-status-warning" aria-hidden />
                        {step.tip}
                      </p>
                    ) : null}
                  </div>
                  {step.shot ? <MockScreen shot={step.shot} fill={fill} /> : null}
                </div>
              </li>
            ))}
          </ol>

          <footer className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => toggle(guide.id)}
              className={buttonVariants({ variant: done.has(guide.id) ? 'outline' : 'default' })}
            >
              <CheckCircle2 aria-hidden />
              {done.has(guide.id) ? 'Marked as done' : 'Mark as done'}
            </button>
            <div className="flex gap-2">
              {prev ? (
                <button type="button" onClick={() => open(prev)} className={buttonVariants({ variant: 'ghost' })}>
                  <ArrowLeft aria-hidden />
                  {prev.title}
                </button>
              ) : null}
              {next ? (
                <button type="button" onClick={() => open(next)} className={buttonVariants({ variant: 'outline' })}>
                  {next.title}
                  <ArrowRight aria-hidden />
                </button>
              ) : null}
            </div>
          </footer>
        </article>
      </div>
    </div>
  );
}
