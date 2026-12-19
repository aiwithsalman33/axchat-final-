'use client'

import { AlertCircle, Bell, Copy, Eye, KeyRound, Loader2, Megaphone, Pencil, RotateCcw, Star, Trash2 } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { Checkbox } from '@/components/ui/checkbox'
import { IconButton } from '@/components/ui/icon-button'
import { StatusPill } from '@/components/ui/status-pill'
import { templateStatusConfig } from '@/lib/template-status'
import { cn } from '@/lib/utils'
import type { MessageTemplate } from '@/types'
import { TemplateMessage } from './template-message'

const CATEGORY = {
  Marketing: { icon: Megaphone, classes: 'bg-status-warning-bg text-status-warning' },
  Utility: { icon: Bell, classes: 'bg-primary-soft text-primary-soft-foreground' },
  Authentication: { icon: KeyRound, classes: 'bg-muted text-foreground/75' },
} as const

const languageTag = (language?: string) => (language ?? '').split('_')[0].toUpperCase()

/**
 * One template: the message it sends, its name, business, language and
 * status, and its actions. With translations grouped, `languages` lists
 * them and picking one shows it.
 */
export function TemplateCard({
  template,
  languages,
  onPickLanguage,
  businessName,
  selected,
  onSelectedChange,
  starred,
  onStar,
  onEdit,
  onView,
  onDuplicate,
  onDelete,
  deleting,
}: {
  template: MessageTemplate
  languages: MessageTemplate[]
  onPickLanguage: (id: string) => void
  businessName: string
  selected: boolean
  onSelectedChange: (selected: boolean) => void
  starred: boolean
  onStar: () => void
  onEdit: () => void
  onView: () => void
  onDuplicate: () => void
  onDelete: () => void
  deleting: boolean
}) {
  const t = useTranslations('Settings.templates')
  const statusKey = template.status || 'DRAFT'
  const status = templateStatusConfig[statusKey]
  const category = CATEGORY[template.category] ?? CATEGORY.Utility
  const CategoryIcon = category.icon
  const resubmit = statusKey === 'REJECTED' || statusKey === 'PAUSED'
  const editable = statusKey === 'APPROVED' || resubmit
  const problem = template.rejection_reason || template.submission_error
  const editTitle = editable ? t(resubmit ? 'resubmitTitle' : 'editTitle') : t('editUnavailable')

  return (
    <article
      className={cn(
        'flex flex-col overflow-hidden rounded-2xl border bg-card shadow-card transition-colors',
        selected ? 'border-primary' : 'border-border hover:border-primary-soft-2',
      )}
    >
      <div className="relative flex-1 border-b border-border bg-primary-soft/55 px-7 py-5">
        <TemplateMessage template={template} clamp />
        <label className="absolute top-3 left-3 flex size-8 cursor-pointer items-center justify-center rounded-lg bg-card shadow-soft">
          <Checkbox
            checked={selected}
            onCheckedChange={(v) => onSelectedChange(v === true)}
            aria-label={t('selectLabel', { name: template.name })}
          />
        </label>
        <button
          type="button"
          onClick={onStar}
          aria-pressed={starred}
          aria-label={t('starLabel', { name: template.name })}
          className="absolute top-3 right-3 flex size-9 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground shadow-soft hover:text-primary"
        >
          <Star className={cn('size-4.5', starred && 'fill-primary text-primary')} aria-hidden />
        </button>
      </div>

      <div className="space-y-3 p-4.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-md font-semibold text-foreground" title={template.name}>
              {template.name}
            </h3>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-1 font-mono text-xs text-muted-foreground">
              <span className="max-w-48 truncate">{businessName}</span>
              <span aria-hidden>·</span>
              {languages.length > 1
                ? languages.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      aria-pressed={l.id === template.id}
                      title={l.language}
                      onClick={() => onPickLanguage(l.id)}
                      className={cn(
                        'rounded px-1 hover:text-foreground',
                        l.id === template.id && 'bg-primary-soft font-semibold text-primary-soft-foreground',
                      )}
                    >
                      {languageTag(l.language)}
                    </button>
                  ))
                : languageTag(template.language)}
              {template.quality_score ? (
                <span
                  title={t('qualityScoreTitle')}
                  className={cn(
                    'font-semibold',
                    template.quality_score === 'GREEN'
                      ? 'text-status-good-text'
                      : template.quality_score === 'YELLOW'
                        ? 'text-status-warning'
                        : 'text-status-critical-text',
                  )}
                >
                  · {template.quality_score}
                </span>
              ) : null}
            </p>
          </div>
          <StatusPill classes={status.classes}>{status.label}</StatusPill>
        </div>

        {problem ? (
          <p className="flex items-start gap-1.5 rounded-lg border border-status-critical/40 bg-status-critical-bg px-2.5 py-1.5 text-xs text-status-critical-text">
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span className="line-clamp-2">{problem}</span>
          </p>
        ) : null}

        <div className="flex items-center justify-between gap-2">
          <span
            className={cn(
              'inline-flex min-w-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-2sm font-medium',
              category.classes,
            )}
          >
            <CategoryIcon className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">
              {t.has(`categoryLabels.${template.category}`)
                ? t(`categoryLabels.${template.category}`)
                : template.category}
            </span>
          </span>
          <div className="flex shrink-0 items-center gap-2">
            <IconButton
              variant="outline"
              label={t(resubmit ? 'resubmitLabel' : 'editLabel')}
              title={editTitle}
              icon={resubmit ? <RotateCcw /> : <Pencil />}
              disabled={!editable}
              onClick={onEdit}
            />
            <IconButton variant="outline" label={t('viewLabel')} title={t('viewLabel')} icon={<Eye />} onClick={onView} />
            <IconButton
              variant="outline"
              label={t('duplicateLabel')}
              title={t('duplicateLabel')}
              icon={<Copy />}
              onClick={onDuplicate}
            />
            <IconButton
              variant="outline"
              label={template.meta_template_id ? t('deleteMetaLocallyAria') : t('deleteLocallyAria')}
              title={template.meta_template_id ? t('deleteMetaLocallyTitle') : t('deleteLocallyTitle')}
              icon={deleting ? <Loader2 className="animate-spin" /> : <Trash2 />}
              disabled={deleting}
              onClick={onDelete}
              className="text-status-critical-text hover:bg-status-critical-bg hover:text-status-critical-text"
            />
          </div>
        </div>
      </div>
    </article>
  )
}
