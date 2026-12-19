import { Heart } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { cn } from '@/lib/utils';

/** "Built with (heart) by Axxeler": the credit line in the user and admin panels. */
export function MadeByAxxeler({ className }: { className?: string }) {
  const t = useTranslations('Shell.madeBy');
  return (
    <p
      className={cn(
        'flex items-center justify-center gap-1 text-xs text-muted-foreground select-none',
        className,
      )}
    >
      {t.rich('text', {
        heart: () => <Heart className="size-3.5" aria-label={t('love')} role="img" />,
        brand: (chunks) => <span className="font-medium text-foreground/80">{chunks}</span>,
      })}
    </p>
  );
}
