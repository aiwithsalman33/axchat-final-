'use client';

import { useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Loader2, Trash2, Upload } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  isLogoMime,
  LOGO_ACCEPT,
  LOGO_MAX_BYTES,
  type LogoErrorCode,
} from '@/lib/account-logo/shared';

export interface LogoUploaderLabels {
  upload: string;
  replace: string;
  remove: string;
  uploading: string;
  removing: string;
  hint: string;
  uploaded: string;
  removed: string;
  /** Shown to people who can't change the logo. */
  readOnlyHint?: string;
  errors: Record<LogoErrorCode | 'network' | 'rate_limited', string>;
}

/**
 * Preview + upload/replace/remove for a workspace logo. Used by the user
 * panel (Settings → Workspace logo) and the admin console. Uploads go
 * straight to `endpoint` (POST multipart `file`, DELETE to remove); the
 * server re-checks type and size, this only saves a pointless round trip.
 */
export function LogoUploader({
  src,
  fallback,
  canEdit,
  endpoint,
  onChanged,
  labels,
  className,
}: {
  src: string | null;
  fallback: ReactNode;
  canEdit: boolean;
  endpoint: string;
  onChanged: (logoUpdatedAt: string | null) => void | Promise<void>;
  labels: LogoUploaderLabels;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'upload' | 'remove' | null>(null);

  const errorFor = async (res: Response): Promise<string> => {
    if (res.status === 429) return labels.errors.rate_limited;
    const body = (await res.json().catch(() => null)) as { code?: string } | null;
    const code = body?.code as LogoErrorCode | undefined;
    if (code && code in labels.errors) return labels.errors[code];
    if (res.status === 401 || res.status === 403) return labels.errors.forbidden;
    return labels.errors.unexpected;
  };

  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so the same file can be picked again
    if (!file) return;
    if (!isLogoMime(file.type)) {
      toast.error(labels.errors.file_type);
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      toast.error(labels.errors.too_large);
      return;
    }

    setBusy('upload');
    try {
      const body = new FormData();
      body.append('file', file);
      const res = await fetch(endpoint, { method: 'POST', body });
      if (!res.ok) {
        toast.error(await errorFor(res));
        return;
      }
      // Direct uploads answer with the new logo_updated_at; uploads that
      // need approval answer { pending: true } and change nothing yet.
      const data = (await res.json()) as { logo_updated_at?: string | null };
      await onChanged(data.logo_updated_at ?? null);
      toast.success(labels.uploaded);
    } catch {
      toast.error(labels.errors.network);
    } finally {
      setBusy(null);
    }
  };

  const onRemove = async () => {
    setBusy('remove');
    try {
      const res = await fetch(endpoint, { method: 'DELETE' });
      if (!res.ok) {
        toast.error(await errorFor(res));
        return;
      }
      await onChanged(null);
      toast.success(labels.removed);
    } catch {
      toast.error(labels.errors.network);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={cn('flex flex-wrap items-center gap-5', className)}>
      <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- authenticated API route, not optimisable
          <img src={src} alt="" className="size-full object-contain p-1.5" />
        ) : (
          fallback
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {canEdit ? (
          <>
            <div className="flex flex-wrap gap-2">
              <input
                ref={inputRef}
                type="file"
                accept={LOGO_ACCEPT}
                className="hidden"
                onChange={onPick}
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => inputRef.current?.click()}
                disabled={busy !== null}
              >
                {busy === 'upload' ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Upload className="size-4" />
                )}
                {busy === 'upload' ? labels.uploading : src ? labels.replace : labels.upload}
              </Button>
              {src ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={onRemove}
                  disabled={busy !== null}
                  className="text-muted-foreground hover:text-foreground"
                >
                  {busy === 'remove' ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Trash2 className="size-4" />
                  )}
                  {busy === 'remove' ? labels.removing : labels.remove}
                </Button>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">{labels.hint}</p>
          </>
        ) : labels.readOnlyHint ? (
          <p className="text-xs text-muted-foreground">{labels.readOnlyHint}</p>
        ) : null}
      </div>
    </div>
  );
}
