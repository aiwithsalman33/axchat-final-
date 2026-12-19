'use client'

import Link from 'next/link'
import { Bot, Users } from 'lucide-react'
import { useFormatter, useTranslations } from 'next-intl'

import { Avatar, AvatarBadge, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { DashboardOverview } from '@/lib/dashboard/overview'
import { derivePresence, type PresenceStatus } from '@/lib/presence'
import { cn } from '@/lib/utils'
import { initialsOf } from './initials'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormatDuration } from './use-format-duration'

const PRESENCE_CLASS: Record<PresenceStatus, string> = {
  online: 'bg-status-good',
  away: 'bg-status-warning',
  offline: 'bg-input',
}

export function TeamCard({ data, now }: { data: DashboardOverview | null; now: number }) {
  const t = useTranslations('Dashboard.overview.team')
  const format = useFormatter()
  const formatDuration = useFormatDuration()
  const members = data?.replies.team ?? []
  const maxOpen = Math.max(1, ...members.map((m) => m.open))
  const target = data?.replyTargetMinutes ?? 5

  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="size-4.5 text-muted-foreground" aria-hidden />
          {t('title')}
        </CardTitle>
        <CardDescription>{t('description')}</CardDescription>
        <CardAction>
          <Link href="/settings?tab=members" className="text-2sm font-medium text-link hover:underline">
            {t('link')}
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent className="px-3">
        {!data ? (
          <Skeleton className="mx-2 h-40" />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="px-2">{t('member')}</TableHead>
                <TableHead className="px-2 text-right">{t('open')}</TableHead>
                <TableHead className="px-2 text-right">{t('replies')}</TableHead>
                <TableHead className="px-2 text-right">{t('median')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((m) => {
                const presence = derivePresence(m.presence ?? undefined, m.lastSeenAt, now)
                const name = m.name || t('teammate')
                return (
                  <TableRow key={m.userId}>
                    <TableCell className="px-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <Avatar size="sm">
                          {m.avatarUrl ? <AvatarImage src={m.avatarUrl} alt="" /> : null}
                          <AvatarFallback className="text-xs">{initialsOf(name)}</AvatarFallback>
                          <AvatarBadge className={PRESENCE_CLASS[presence]} />
                        </Avatar>
                        <span className="truncate">{name}</span>
                        <span className="sr-only">{t(`presence.${presence}`)}</span>
                      </div>
                    </TableCell>
                    <TableCell className="px-2 text-right tabular-nums">
                      <span className="inline-flex items-center gap-2">
                        {format.number(m.open)}
                        <span className="inline-flex h-1.5 w-12 overflow-hidden rounded-full bg-secondary">
                          <span
                            className="block h-full rounded-full bg-primary transition-[width] duration-300"
                            style={{ width: `${Math.max(m.open > 0 ? 8 : 0, (m.open / maxOpen) * 100)}%` }}
                          />
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className="px-2 text-right tabular-nums">{format.number(m.replies)}</TableCell>
                    <TableCell
                      className={cn(
                        'px-2 text-right tabular-nums',
                        m.medianMinutes != null && m.medianMinutes > target && 'text-status-serious',
                      )}
                    >
                      {m.medianMinutes == null ? t('none') : formatDuration(m.medianMinutes)}
                    </TableCell>
                  </TableRow>
                )
              })}
              {data.replies.ai.replies > 0 ? (
                <TableRow>
                  <TableCell className="px-2">
                    <div className="flex items-center gap-2">
                      <Avatar size="sm">
                        <AvatarFallback className="bg-secondary text-foreground/75">
                          <Bot className="size-4" />
                        </AvatarFallback>
                      </Avatar>
                      {t('ai')}
                    </div>
                  </TableCell>
                  <TableCell className="px-2 text-right text-muted-foreground">{t('none')}</TableCell>
                  <TableCell className="px-2 text-right tabular-nums">{format.number(data.replies.ai.replies)}</TableCell>
                  <TableCell className="px-2 text-right tabular-nums">
                    {data.replies.ai.medianMinutes == null ? t('none') : formatDuration(data.replies.ai.medianMinutes)}
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}
