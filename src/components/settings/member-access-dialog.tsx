'use client';

// Pick what a member (or a staff sign-up about to be approved) can see.
// The caller does the saving: `onSubmit` gets the chosen features and
// resolves once saved; a rejected promise keeps the dialog open.

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { isFeature, type Feature } from '@/lib/auth/features';
import { FeaturePicker } from './feature-picker';

export function MemberAccessDialog({
  open,
  onOpenChange,
  name,
  initial,
  mode = 'edit',
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  initial: readonly string[] | null;
  /** 'approve': the confirm button approves the sign-up too. */
  mode?: 'edit' | 'approve';
  onSubmit: (features: Feature[] | null) => Promise<void>;
}) {
  const t = useTranslations('Settings.members.access');
  const [value, setValue] = useState<Feature[] | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setValue(initial == null ? null : initial.filter(isFeature));
      setSaving(false);
    }
  }, [open, initial]);

  async function submit() {
    setSaving(true);
    try {
      await onSubmit(value);
      onOpenChange(false);
    } catch {
      // The caller already told the user what went wrong.
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="bg-popover border-border sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-popover-foreground">
            {mode === 'approve' ? t('approveTitle', { name }) : t('title', { name })}
          </DialogTitle>
          <DialogDescription className="text-muted-foreground">
            {mode === 'approve' ? t('approveDesc') : t('desc')}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] overflow-y-auto py-1">
          <FeaturePicker value={value} onChange={setValue} disabled={saving} />
        </div>

        <DialogFooter className="bg-popover border-border">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={saving}
            className="border-border text-muted-foreground hover:bg-muted"
          >
            {t('cancel')}
          </Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            {mode === 'approve' ? t('approveConfirm') : t('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
