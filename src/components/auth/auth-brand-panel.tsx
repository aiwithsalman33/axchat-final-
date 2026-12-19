import { Check } from 'lucide-react';
import { getTranslations } from 'next-intl/server';

import { BrandLogo } from '@/components/brand-logo';
import { brand } from '@/config/brand';

/**
 * Left half of the sign-in, sign-up and password pages on large screens:
 * a calm white & soft-lavender corporate panel matching the axxeler.in
 * brand palette. Hidden below lg, where the form card shows the logo instead.
 */
export async function AuthBrandPanel() {
  const t = await getTranslations('Marketing.hero');
  return (
    <aside
      className="relative hidden flex-col justify-between overflow-hidden border-r border-border p-12 text-foreground lg:flex"
      style={{
        background:
          'radial-gradient(65% 55% at 88% 8%, color-mix(in oklab, var(--primary) 14%, transparent), transparent 72%), radial-gradient(55% 48% at 5% 96%, color-mix(in oklab, var(--chart-2) 18%, transparent), transparent 72%), var(--background)',
      }}
    >
      <BrandLogo tone="light" className="h-10 self-start" priority />
      <div className="max-w-md">
        <p className="text-4xl leading-[1.12] font-semibold tracking-tight text-balance text-foreground">
          {brand.tagline}
        </p>
        <ul className="mt-8 space-y-3.5 text-md text-foreground/80">
          {(['official', 'byok', 'roles'] as const).map((k) => (
            <li key={k} className="flex items-center gap-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-primary-soft-2 bg-primary-soft text-primary-soft-foreground">
                <Check aria-hidden className="size-3.5" />
              </span>
              {t(`ticks.${k}`)}
            </li>
          ))}
        </ul>
      </div>
      <p className="text-sm text-muted-foreground">© {new Date().getFullYear()} {brand.shortName}</p>
    </aside>
  );
}
