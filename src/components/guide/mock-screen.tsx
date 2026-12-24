/* eslint-disable @next/next/no-img-element -- guide screenshots are static files of unknown size */
import { Check, Lock } from 'lucide-react';

import type { Shot } from '@/content/setup-guide';
import { cn } from '@/lib/utils';

/** Numbered callout bubble that matches a step's instruction. */
function Mark({ n }: { n?: number }) {
  if (!n) return null;
  return (
    <span className="absolute -top-2 -right-2 z-10 grid size-5 place-items-center rounded-full bg-amber-500 text-[10px] font-bold text-white shadow ring-2 ring-white">
      {n}
    </span>
  );
}

/**
 * A screenshot-style picture of one screen: browser bar, optional left
 * menu, and the form fields, cards and buttons a step refers to, with
 * numbered markers. Shows `shot.image` instead when a real screenshot is set.
 */
export function MockScreen({ shot, fill }: { shot: Shot; fill: (s: string) => string }) {
  const meta = shot.frame === 'meta';

  return (
    <figure className="overflow-hidden rounded-xl border border-border bg-card shadow-card">
      {/* Browser bar */}
      <div className="flex items-center gap-2 border-b border-border bg-muted/60 px-3 py-2">
        <span className="flex gap-1" aria-hidden>
          <span className="size-2.5 rounded-full bg-[#ff5f57]" />
          <span className="size-2.5 rounded-full bg-[#febc2e]" />
          <span className="size-2.5 rounded-full bg-[#28c840]" />
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md bg-card px-2 py-1 text-[11px] text-muted-foreground">
          <Lock className="size-3 shrink-0" aria-hidden />
          <span className="truncate">{meta ? shot.url : `yourapp${shot.url}`}</span>
        </span>
      </div>

      {shot.image ? (
        <img src={shot.image} alt={shot.title} className="block w-full" />
      ) : (
        <div className="flex min-h-[180px] text-[12px]">
          {shot.nav ? (
            <div className={cn('hidden w-36 shrink-0 space-y-0.5 border-r border-border p-2 sm:block', meta ? 'bg-[#f5f6f7]' : 'bg-card-2')}>
              {meta ? (
                <div className="mb-2 flex items-center gap-1.5 px-1.5 py-1 font-semibold text-[#1877f2]">
                  <span className="grid size-4 place-items-center rounded-full bg-[#1877f2] text-[9px] text-white">f</span>
                  Meta
                </div>
              ) : null}
              {shot.nav.map((item) => {
                const active = item.startsWith('*');
                return (
                  <div
                    key={item}
                    className={cn(
                      'truncate rounded-md px-2 py-1',
                      active
                        ? meta
                          ? 'bg-[#e7f0fd] font-medium text-[#1877f2]'
                          : 'bg-primary-soft font-medium text-link'
                        : 'text-muted-foreground',
                    )}
                  >
                    {active ? item.slice(1) : item}
                  </div>
                );
              })}
            </div>
          ) : null}

          <div className="min-w-0 flex-1 space-y-2.5 p-4">
            <div className={cn('font-semibold', meta ? 'text-[#1c2b33]' : 'text-foreground')}>{shot.title}</div>

            {shot.cards?.map((card, i) => (
              <div key={i} className="relative rounded-lg border border-border bg-background px-3 py-2">
                <Mark n={card.mark} />
                <div className="font-medium text-foreground">{fill(card.label)}</div>
                {card.sub ? <div className="text-[11px] text-muted-foreground">{fill(card.sub)}</div> : null}
              </div>
            ))}

            {shot.fields?.map((field, i) =>
              field.toggle ? (
                <div key={i} className="relative flex items-center gap-2 rounded-md px-1 py-0.5">
                  <span
                    className={cn(
                      'grid size-4 place-items-center rounded',
                      meta ? 'bg-[#1877f2] text-white' : 'bg-primary text-primary-foreground',
                    )}
                  >
                    <Check className="size-3" aria-hidden />
                  </span>
                  <span className="relative font-mono text-[11px] text-foreground">
                    {fill(field.label)}
                    <Mark n={field.mark} />
                  </span>
                </div>
              ) : (
                <div key={i} className="space-y-1">
                  <div className="text-[11px] font-medium text-muted-foreground">{fill(field.label)}</div>
                  <div
                    className={cn(
                      'relative truncate rounded-md border bg-background px-2.5 py-1.5 text-foreground',
                      field.mark ? 'border-amber-400 ring-2 ring-amber-400/30' : 'border-border',
                    )}
                  >
                    <Mark n={field.mark} />
                    {field.value ? fill(field.value) : '\u00a0'}
                  </div>
                </div>
              ),
            )}

            {shot.buttons?.length ? (
              <div className="flex flex-wrap gap-2 pt-1">
                {shot.buttons.map((b, i) => (
                  <span
                    key={i}
                    className={cn(
                      'relative rounded-md px-3 py-1.5 font-medium',
                      b.primary
                        ? meta
                          ? 'bg-[#1877f2] text-white'
                          : 'bg-primary text-primary-foreground'
                        : 'border border-border bg-card text-foreground',
                    )}
                  >
                    <Mark n={b.mark} />
                    {b.label}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </figure>
  );
}
