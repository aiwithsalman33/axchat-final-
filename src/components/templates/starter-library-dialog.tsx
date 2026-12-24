'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FilterPills } from '@/components/ui/filter-pills';
import {
  STARTER_TEMPLATES,
  STARTER_USE_CASES,
  type StarterTemplate,
  type StarterUseCase,
} from '@/lib/templates/starter-library';
import { cn } from '@/lib/utils';

/** Fill a body's {{n}} variables with their sample values, for the preview. */
function preview(tpl: StarterTemplate) {
  return tpl.body.replace(/\{\{(\d+)\}\}/g, (_, n) => tpl.samples[Number(n) - 1] ?? '…');
}

export function StarterLibraryDialog({
  open,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (template: StarterTemplate) => void;
}) {
  const t = useTranslations('Settings.templates.library');
  const [useCase, setUseCase] = useState<'all' | StarterUseCase>('all');
  const shown = STARTER_TEMPLATES.filter((tpl) => useCase === 'all' || tpl.useCase === useCase);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>
        <FilterPills
          label={t('title')}
          value={useCase}
          onValueChange={setUseCase}
          options={[
            { value: 'all', label: t('all'), count: STARTER_TEMPLATES.length },
            ...STARTER_USE_CASES.map((uc) => ({
              value: uc,
              label: t(`useCase.${uc}`),
              count: STARTER_TEMPLATES.filter((tpl) => tpl.useCase === uc).length,
            })),
          ]}
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => onPick(tpl)}
              className={cn(
                'group flex flex-col gap-2 rounded-2xl border border-border bg-card p-4 text-left shadow-card transition-all duration-150',
                'hover:-translate-y-0.5 hover:border-primary-soft-2 hover:shadow-[0_10px_24px_-10px_rgb(99_85_235/0.25)]',
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="font-heading text-sm font-semibold text-foreground">{tpl.title}</span>
                <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-medium text-link">
                  {tpl.category}
                </span>
              </span>
              <span className="rounded-xl rounded-tl-sm bg-muted/60 p-3 text-xs leading-relaxed text-muted-foreground">
                {tpl.header ? <strong className="mb-1 block text-foreground">{tpl.header}</strong> : null}
                {preview(tpl)}
              </span>
              {tpl.buttons?.length ? (
                <span className="flex flex-wrap gap-1.5">
                  {tpl.buttons.map((b, i) => (
                    <span key={i} className="rounded-md border border-border px-2 py-0.5 text-[11px] text-link">
                      {b.text}
                    </span>
                  ))}
                </span>
              ) : null}
              <span className="mt-auto text-xs font-medium text-link opacity-0 transition-opacity group-hover:opacity-100">
                {t('use')} →
              </span>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
