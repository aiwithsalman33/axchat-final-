import { Container } from '@/components/marketing/primitives';
import { Skeleton } from '@/components/ui/skeleton';

export default function MarketingLoading() {
  return (
    <section className="bg-mk-bg py-20" aria-busy="true">
      <Container>
        <div className="mx-auto max-w-2xl space-y-4">
          <Skeleton className="mx-auto h-6 w-32" />
          <Skeleton className="mx-auto h-12 w-full" />
          <Skeleton className="mx-auto h-5 w-3/4" />
        </div>
      </Container>
    </section>
  );
}
