'use client';

import { useId, type ReactNode, type SelectHTMLAttributes } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

export type ExportFormat = 'xlsx' | 'csv';

const selectClass =
  'h-9 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-60';

/** A labelled native <select> for the export dialogs. */
export function ExportSelect({
  label,
  children,
  className,
  ...props
}: { label: string; children: ReactNode } & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <div className={cn('grid gap-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      <select id={id} className={selectClass} {...props}>
        {children}
      </select>
    </div>
  );
}

/** "Created from / to" as two date inputs (YYYY-MM-DD, '' = open). */
export function ExportDateRange({
  from,
  to,
  onChange,
  fromLabel,
  toLabel,
}: {
  from: string;
  to: string;
  onChange: (next: { from: string; to: string }) => void;
  fromLabel: string;
  toLabel: string;
}) {
  const fromId = useId();
  const toId = useId();
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor={fromId}>{fromLabel}</Label>
        <Input id={fromId} type="date" value={from} max={to || undefined} onChange={(e) => onChange({ from: e.target.value, to })} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={toId}>{toLabel}</Label>
        <Input id={toId} type="date" value={to} min={from || undefined} onChange={(e) => onChange({ from, to: e.target.value })} />
      </div>
    </div>
  );
}

/** Excel or CSV, as two radio cards. */
export function ExportFormatChoice({ value, onChange }: { value: ExportFormat; onChange: (v: ExportFormat) => void }) {
  const t = useTranslations('Export');
  const name = useId();
  const options: { v: ExportFormat; label: string; icon: typeof FileText }[] = [
    { v: 'xlsx', label: t('xlsx'), icon: FileSpreadsheet },
    { v: 'csv', label: t('csv'), icon: FileText },
  ];
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 text-sm font-medium text-foreground">{t('format')}</legend>
      <div className="grid grid-cols-2 gap-2">
        {options.map(({ v, label, icon: Icon }) => (
          <label
            key={v}
            className={cn(
              'flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/25',
              value === v ? 'border-primary bg-primary-soft text-primary-soft-foreground' : 'border-border hover:bg-muted',
            )}
          >
            <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} className="sr-only" />
            <Icon className="size-4 shrink-0" aria-hidden />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
