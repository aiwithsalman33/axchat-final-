import { FileText, ImageIcon, Video } from 'lucide-react'
import { useTranslations } from 'next-intl'

import type { MessageTemplate } from '@/types'
import { splitVariables } from '@/lib/whatsapp/template-text'
import { cn } from '@/lib/utils'

type Parts = Pick<MessageTemplate, 'header_type' | 'header_content' | 'body_text' | 'footer_text' | 'buttons'>

/** Template text with its {{1}} placeholders in the accent colour. */
export function TemplateText({ text }: { text: string }) {
  return splitVariables(text).map((part, i) =>
    part.variable ? (
      <span key={i} className="font-bold text-primary">
        {part.text}
      </span>
    ) : (
      part.text
    ),
  )
}

const MEDIA = { image: ImageIcon, video: Video, document: FileText } as const

/**
 * A template drawn as the WhatsApp message it sends: header, body, footer
 * and buttons. `clamp` shortens the body for cards; `time` adds the
 * timestamp row the phone preview shows.
 */
export function TemplateMessage({
  template,
  clamp = false,
  time,
  className,
  bodyClassName,
}: {
  template: Parts
  clamp?: boolean
  time?: React.ReactNode
  className?: string
  bodyClassName?: string
}) {
  const t = useTranslations('Settings.templates')
  const media = template.header_type && template.header_type !== 'text' ? template.header_type : null
  const MediaIcon = media ? MEDIA[media] : null
  return (
    <div className={cn('overflow-hidden rounded-lg bg-card shadow-soft', className)}>
      <div className={cn('p-4', bodyClassName)}>
        {media && MediaIcon ? (
          <div className="mb-3 flex h-18 items-center justify-center gap-2 rounded-lg bg-muted text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            <MediaIcon className="size-4" aria-hidden />
            {t(`mediaHeader.${media}`)}
          </div>
        ) : template.header_content ? (
          <p className={cn('mb-1 text-sm font-semibold text-foreground', clamp && 'line-clamp-1')}>
            <TemplateText text={template.header_content} />
          </p>
        ) : null}
        <p className={cn('text-sm leading-relaxed break-words whitespace-pre-wrap text-foreground', clamp && 'line-clamp-5')}>
          <TemplateText text={template.body_text} />
        </p>
        {template.footer_text ? (
          <p className={cn('mt-1.5 text-2sm text-muted-foreground', clamp && 'line-clamp-1')}>{template.footer_text}</p>
        ) : null}
        {time}
      </div>
      {template.buttons?.length ? (
        <div className="divide-y divide-border border-t border-border bg-card">
          {(clamp ? template.buttons.slice(0, 2) : template.buttons).map((button, i) => (
            <p key={i} className="truncate px-4 py-2.5 text-center text-sm font-medium text-link">
              {button.text}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  )
}
