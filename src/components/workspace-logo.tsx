'use client';

import { BrandMark } from '@/components/brand-logo';
import { brand } from '@/config/brand';
import { useAuth } from '@/hooks/use-auth';
import { ownLogoUrl } from '@/lib/account-logo/shared';
import { cn } from '@/lib/utils';

/**
 * The signed-in user's workspace logo, or the product mark when the
 * workspace has none (or while the account is still loading). Size it
 * like BrandMark, with `size-*` / `h-* w-*`.
 */
export function WorkspaceMark({ className }: { className?: string }) {
  const { account } = useAuth();
  const src = ownLogoUrl(account?.logo_updated_at);
  if (!src) return <BrandMark className={className} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- authenticated API route, not optimisable
    <img
      src={src}
      alt=""
      aria-hidden
      draggable={false}
      className={cn('h-9 w-9 shrink-0 rounded-md object-contain select-none', className)}
    />
  );
}

/** The name shown beside the mark: the workspace's when it has its own logo. */
export function useWorkspaceTitle(): string {
  const { account } = useAuth();
  return account?.logo_updated_at && account.name ? account.name : brand.shortName;
}
