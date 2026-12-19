import Link from 'next/link';
import { FileQuestion } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';

export default async function NotFound() {
  const t = await getTranslations('UiPrimitives');
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-6">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6">
        <EmptyState
          icon={FileQuestion}
          title={t('notFoundTitle')}
          description={t('notFoundDescription')}
          action={
            <Link href="/dashboard" className={buttonVariants({ size: 'sm' })}>
              {t('backHome')}
            </Link>
          }
        />
      </div>
    </main>
  );
}
