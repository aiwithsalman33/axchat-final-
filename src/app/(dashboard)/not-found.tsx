import Link from 'next/link';
import { FileQuestion } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';

export default async function DashboardNotFound() {
  const t = await getTranslations('UiPrimitives');
  return (
    <div className="mx-auto max-w-md py-12">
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
  );
}
