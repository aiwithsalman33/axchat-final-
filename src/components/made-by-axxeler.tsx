import { Heart } from 'lucide-react';

import { cn } from '@/lib/utils';

/** "Built with ♥ by Axxeler": the credit line in the user and admin panels. */
export function MadeByAxxeler({ className }: { className?: string }) {
  return (
    <p
      className={cn(
        'flex items-center justify-center gap-1 text-xs text-muted-foreground select-none',
        className,
      )}
    >
      Built with
      <Heart className="size-3.5 fill-red-500 text-red-500" aria-label="love" role="img" />
      by <span className="font-semibold text-foreground/80">Axxeler</span>
    </p>
  );
}
