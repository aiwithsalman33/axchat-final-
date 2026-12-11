'use client';

import { useRouter } from 'next/navigation';

import { BrandMark } from '@/components/brand-logo';
import { LogoUploader } from '@/components/logo-uploader';
import { adminLogoUrl } from '@/lib/account-logo/shared';

/**
 * Admin console: view, replace or remove a workspace's logo. Changes are
 * logged (auth.admin_audit_log) against the workspace owner.
 */
export function WorkspaceLogoManager({
  accountId,
  logoUpdatedAt,
}: {
  accountId: string;
  logoUpdatedAt: string | null;
}) {
  const router = useRouter();
  return (
    <LogoUploader
      src={adminLogoUrl(accountId, logoUpdatedAt)}
      fallback={<BrandMark className="size-12 opacity-60" />}
      canEdit
      endpoint={`/api/admin/workspaces/${encodeURIComponent(accountId)}/logo`}
      onChanged={() => router.refresh()}
      labels={{
        upload: 'Upload logo',
        replace: 'Replace logo',
        remove: 'Remove',
        uploading: 'Uploading…',
        removing: 'Removing…',
        hint: 'PNG, JPG or WebP, up to 1 MB. Shown in this workspace’s sidebar and top bar.',
        uploaded: 'Workspace logo updated.',
        removed: 'Workspace logo removed.',
        errors: {
          invalid_body: 'That upload could not be read.',
          empty: 'That file is empty.',
          too_large: 'The logo must be 1 MB or smaller.',
          file_type: 'Use a PNG, JPG or WebP image.',
          forbidden: 'Only platform admins can do this.',
          not_found: 'This workspace no longer exists.',
          unexpected: 'Something went wrong. Check the server logs.',
          network: 'Network error. Try again.',
          rate_limited: 'Too many changes. Try again in a minute.',
        },
      }}
    />
  );
}
