import { Heart } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { cn } from '@/lib/utils';

/** "Built with (heart) by Axxeler": the credit line in the user and admin panels. */
export function MadeByAxxeler({ className }: { className?: string }) {
  const t = useTranslations('Shell.madeBy');
  return (
    <p
      className={cn(
        'flex items-center justify-center gap-1 text-xs text-muted-foreground ',
        className,
      )}
    >
      {t.rich('text', {
        heart: () => <Heart className="size-3.5" aria-label={t('love')} role="img" />,
        brand: (chunks) => (
          <a
            href="https://axxeler.in"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-foreground/80 underline-offset-4 hover:text-link hover:underline"
          >
            {chunks}
          </a>
        ),
      })}
    </p>
  );
}
