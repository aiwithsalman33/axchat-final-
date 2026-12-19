'use client'

import { useCallback } from 'react'
import { useFormatter, useNow, useTranslations } from 'next-intl'

import { daysAgo } from '@/lib/calendar-day'

/** "Today", "Yesterday" or "16 December 2026", and the same with the time. */
export function useDayFormat() {
  const t = useTranslations('Days')
  const format = useFormatter()
  const now = useNow({ updateInterval: 60_000 })
  const day = useCallback(
    (iso: string) => {
      const date = new Date(iso)
      const ago = daysAgo(date, now)
      if (ago === 0) return t('today')
      if (ago === 1) return t('yesterday')
      return format.dateTime(date, { day: 'numeric', month: 'long', year: 'numeric' })
    },
    [format, now, t],
  )
  const time = useCallback(
    (iso: string) => format.dateTime(new Date(iso), { hour: '2-digit', minute: '2-digit' }),
    [format],
  )
  const dayTime = useCallback((iso: string) => `${day(iso)} ${time(iso)}`, [day, time])
  return { day, time, dayTime }
}
