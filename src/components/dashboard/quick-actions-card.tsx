'use client'

import Link from 'next/link'
import { ChevronRight, type LucideIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { ICONS } from '@/components/layout/nav-config'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useCan } from '@/hooks/use-can'
import { useFeatures } from '@/hooks/use-features'
import type { Feature } from '@/lib/auth/features'

/**
 * Home shortcuts to the create flows the "+ New" menu also opens
 * (contacts and deals read `?new=1`; broadcasts and automations have
 * /new routes). Hidden for roles that can't create (send-messages).
 */
export function QuickActionsCard() {
  const t = useTranslations('Dashboard.overview.quickActions')
  const canCreate = useCan('send-messages')
  const { canSee } = useFeatures()

  const all: { href: string; label: string; icon: LucideIcon; feature: Feature }[] = [
    { href: '/contacts?new=1', label: t('contact'), icon: ICONS.contacts, feature: 'contacts' },
    { href: '/broadcasts/new', label: t('broadcast'), icon: ICONS.broadcasts, feature: 'broadcasts' },
    { href: '/automations/new', label: t('automation'), icon: ICONS.automations, feature: 'automations' },
    { href: '/pipelines?new=1', label: t('deal'), icon: ICONS.deals, feature: 'deals' },
  ]
  const items = all.filter((i) => canSee(i.feature))
  if (!canCreate || items.length === 0) return null

  return (
    <Card className="gap-2">
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="px-2">
        <ul className="grid gap-1 sm:grid-cols-2 xl:grid-flow-col xl:auto-cols-fr xl:grid-cols-none">
          {items.map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                className="group flex min-h-11 items-center gap-3 rounded-xl border border-transparent px-2.5 text-sm font-medium text-foreground transition-all hover:border-primary-soft-2 hover:bg-primary-soft/50"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-primary-soft-2 bg-primary-soft text-primary-soft-foreground transition-colors group-hover:bg-card">
                  <Icon className="size-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1 truncate">{label}</span>
                <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary-soft-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
