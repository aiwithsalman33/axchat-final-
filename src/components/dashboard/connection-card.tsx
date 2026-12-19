import Link from 'next/link'
import type { ComponentType } from 'react'

import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { IconTile } from '@/components/ui/icon-tile'
import { Skeleton } from '@/components/ui/skeleton'

export type ConnectionTone = 'good' | 'warning' | 'critical' | 'neutral'

const BADGE = { good: 'success', warning: 'warning', critical: 'danger', neutral: 'secondary' } as const

/** One connected service on Home: what it is, its state, and the way to its settings. */
export function ConnectionCard({
  href,
  icon,
  title,
  tone,
  status,
  detail,
  action,
  primary = false,
}: {
  href: string
  icon: ComponentType<{ className?: string }>
  title: string
  tone: ConnectionTone
  status: string
  detail?: string | null
  action: string
  /** The service isn't set up yet, so the button is the thing to do. */
  primary?: boolean
}) {
  return (
    <div className="flex min-w-0 items-center gap-4 rounded-2xl border border-border bg-card px-6 py-5 shadow-card transition-[border-color,box-shadow] duration-150 hover:border-primary-soft-2 hover:shadow-[0_8px_24px_-10px_rgb(99_85_235/0.2)]">
      <IconTile icon={icon} size="lg" className="size-12 rounded-full [&_svg]:size-5.5" />
      <div className="min-w-0 flex-1">
        <p className="text-md font-semibold text-foreground">{title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <Badge variant={BADGE[tone]}>{status}</Badge>
          {detail ? <span className="text-2sm text-muted-foreground tabular-nums">{detail}</span> : null}
        </div>
      </div>
      <Link href={href} className={buttonVariants({ variant: primary ? 'default' : 'outline', size: 'sm' })}>
        {action}
        <span className="sr-only">: {title}</span>
      </Link>
    </div>
  )
}

export function ConnectionCardSkeleton() {
  return (
    <div aria-hidden className="flex items-center gap-4 rounded-2xl border border-border bg-card px-6 py-5 shadow-card">
      <Skeleton className="size-12 rounded-full" />
      <div className="flex-1 space-y-2">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-4 w-56 max-w-full" />
      </div>
    </div>
  )
}
