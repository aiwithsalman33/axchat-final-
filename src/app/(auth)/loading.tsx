import { Skeleton } from '@/components/ui/skeleton';

export default function AuthLoading() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background p-6" aria-busy="true">
      <div className="w-full max-w-md space-y-4 rounded-xl border border-border bg-card p-6">
        <Skeleton className="mx-auto h-7 w-40" />
        <Skeleton className="mx-auto h-4 w-56" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    </div>
  );
}
