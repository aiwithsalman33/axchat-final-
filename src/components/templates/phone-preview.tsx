import { BatteryFull, CheckCheck, ChevronLeft, Phone, Video, Wifi } from 'lucide-react'
import { useTranslations } from 'next-intl'

import type { MessageTemplate } from '@/types'
import { cn } from '@/lib/utils'
import { TemplateMessage } from './template-message'

/** How the template looks on the customer's phone. */
export function PhonePreview({
  template,
  businessName,
  className,
}: {
  template: Pick<MessageTemplate, 'header_type' | 'header_content' | 'body_text' | 'footer_text' | 'buttons'>
  businessName: string
  className?: string
}) {
  const t = useTranslations('Settings.templates.phone')
  return (
    <div
      role="img"
      aria-label={`${businessName}: ${template.body_text}`}
      className={cn('relative mx-auto w-full max-w-[21rem]', className)}
    >
      {/* Side buttons. */}
      <span aria-hidden className="absolute top-24 -left-[3px] h-8 w-[3px] rounded-l-sm bg-zinc-700" />
      <span aria-hidden className="absolute top-38 -left-[3px] h-13 w-[3px] rounded-l-sm bg-zinc-700" />
      <span aria-hidden className="absolute top-54 -left-[3px] h-13 w-[3px] rounded-l-sm bg-zinc-700" />
      <span aria-hidden className="absolute top-40 -right-[3px] h-18 w-[3px] rounded-r-sm bg-zinc-700" />
      <div className="rounded-[3rem] bg-black p-[3px] shadow-[0_24px_60px_-20px_rgb(24_16_80/0.45)] ring-2 ring-zinc-400/60">
        <div className="flex h-[38rem] flex-col overflow-hidden rounded-[2.85rem]">
          <div aria-hidden className="shrink-0 bg-primary-soft-foreground text-white">
            <div className="relative flex h-13 items-center justify-between px-7 text-sm font-semibold">
              <span>9:41</span>
              <span className="absolute top-3 left-1/2 h-8 w-27 -translate-x-1/2 rounded-full bg-black" />
              <span className="flex items-center gap-1.5">
                <Wifi className="size-4" />
                <BatteryFull className="size-5" />
              </span>
            </div>
            <div className="flex items-center gap-2 px-3 pt-2 pb-3">
              <ChevronLeft className="size-5 shrink-0" />
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/20 text-sm font-semibold">
                {businessName.charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-sm font-semibold">{businessName}</span>
                <span className="block text-xs text-white/80">{t('online')}</span>
              </span>
              <Video className="size-5 shrink-0" />
              <Phone className="size-4.5 shrink-0" />
            </div>
          </div>
          <div aria-hidden className="chat-wallpaper min-h-0 flex-1 overflow-y-auto px-3 py-3">
            <p className="mx-auto mb-3 w-fit rounded-md bg-card px-3 py-1 text-2xs font-medium text-muted-foreground uppercase shadow-soft">
              {t('today')}
            </p>
            <TemplateMessage
              template={template}
              className="ml-8"
              bodyClassName="bg-primary-soft p-3 pb-2"
              time={
                <span className="mt-1 flex items-center justify-end gap-1 text-2xs text-muted-foreground">
                  9:41 <CheckCheck className="size-4 text-sky-500" />
                </span>
              }
            />
          </div>
        </div>
      </div>
    </div>
  )
}
