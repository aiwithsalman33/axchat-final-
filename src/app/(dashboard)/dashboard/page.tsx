'use client'

import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'

import { createClient } from '@/lib/data/client';
import { useAuth } from '@/hooks/use-auth'
import { useFeatures } from '@/hooks/use-features'
import { useRealtime } from '@/hooks/use-realtime'
import { ErrorState } from '@/components/ui/error-state'
import { loadActivity } from '@/lib/dashboard/queries'
import { cn } from '@/lib/utils'
import type { ActivityItem } from '@/lib/dashboard/types'
import {
  browserTimeZone,
  loadOverview,
  needsSetup,
  parseOverviewRange,
  type DashboardOverview,
  type OverviewRange,
} from '@/lib/dashboard/overview'

import { ActivityFeed } from '@/components/dashboard/activity-feed'
import { AnalyticsBarCard } from '@/components/dashboard/analytics-bar-card'
import { AttentionRow } from '@/components/dashboard/attention-row'
import { CampaignsCard } from '@/components/dashboard/campaigns-card'
import { KpiRow } from '@/components/dashboard/kpi-row'
import { LeadsCard } from '@/components/dashboard/leads-card'
import { MessageVolumeCard } from '@/components/dashboard/message-volume-card'
import { MetaHealthChip } from '@/components/dashboard/meta-health-chip'
import { OverviewHeader } from '@/components/dashboard/overview-header'
import { PipelineCard } from '@/components/dashboard/pipeline-card'
import { ReplyQueueCard } from '@/components/dashboard/reply-queue-card'
import { SetupBar, SetupChecklist } from '@/components/dashboard/setup-checklist'
import { TeamCard } from '@/components/dashboard/team-card'
import { QuickActionsCard } from '@/components/dashboard/quick-actions-card'
import { WhatsAppHealthChip } from '@/components/dashboard/whatsapp-health-chip'

const POLL_MS = 60_000
const REALTIME_DEBOUNCE_MS = 2_000

export default function DashboardPage() {
  return (
    <Suspense fallback={null}>
      <DashboardPageInner />
    </Suspense>
  )
}

function DashboardPageInner() {
  const t = useTranslations('Dashboard.overview')
  const router = useRouter()
  const searchParams = useSearchParams()
  const range = parseOverviewRange(searchParams.get('range'))
  const { defaultCurrency, profile } = useAuth()
  // Staff only see the cards of the features their workspace gave them.
  const { canSee } = useFeatures()
  const pipelineCards = canSee('leads') || canSee('deals') || canSee('broadcasts')

  const [overview, setOverview] = useState<DashboardOverview | null>(null)
  const [failed, setFailed] = useState(false)
  const [activity, setActivity] = useState<ActivityItem[] | null>(null)
  const [activityLoading, setActivityLoading] = useState(true)
  const [now, setNow] = useState(() => Date.now())
  const requestRef = useRef(0)
  const debounceRef = useRef<number | null>(null)

  const refresh = useCallback((days: OverviewRange) => {
    const request = ++requestRef.current
    loadOverview(createClient(), days, browserTimeZone())
      .then((data) => {
        if (request !== requestRef.current) return
        setOverview(data)
        setFailed(false)
        setNow(Date.now())
      })
      .catch((err) => {
        if (request !== requestRef.current) return
        console.error('[dashboard] overview failed:', err)
        setFailed(true)
      })
  }, [])

  useEffect(() => {
    refresh(range)
  }, [range, refresh])

  useEffect(() => {
    loadActivity(createClient(), 50)
      .then(setActivity)
      .catch((err) => console.error('[dashboard] activity failed:', err))
      .finally(() => setActivityLoading(false))
  }, [])

  useEffect(() => {
    const tick = window.setInterval(() => {
      setNow(Date.now())
      if (document.visibilityState === 'visible') refresh(range)
    }, POLL_MS)
    return () => window.clearInterval(tick)
  }, [range, refresh])

  useEffect(
    () => () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current)
    },
    [],
  )

  const scheduleRefresh = useCallback(() => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current)
    debounceRef.current = window.setTimeout(() => refresh(range), REALTIME_DEBOUNCE_MS)
  }, [range, refresh])

  useRealtime({
    channelName: 'dashboard-overview',
    onMessageEvent: scheduleRefresh,
    onConversationEvent: scheduleRefresh,
  })

  const handleRangeChange = useCallback(
    (next: OverviewRange) => {
      const params = new URLSearchParams(searchParams.toString())
      params.set('range', String(next))
      setFailed(false)
      router.replace(`/dashboard?${params.toString()}`, { scroll: false })
    },
    [router, searchParams],
  )

  const data = overview?.days === range ? overview : null

  // A one-person workspace has nothing to compare, so the Team card
  // only shows once there is a teammate.
  const showTeam = (data?.replies.team.length ?? 0) > 1

  if (failed && !data) {
    return (
      <ErrorState title={t('loadFailed')} onRetry={() => refresh(range)} />
    )
  }

  // What needs acting on first, then message volume beside the connections
  // and shortcuts, the headline figures, the breakdown beside the reply
  // queue, and the pipeline and activity. First run (no conversations yet)
  // shows the full checklist instead of an empty dashboard.
  const firstRun = data ? needsSetup(data.setup) : false
  return (
    <div className="space-y-6">
      <OverviewHeader
        data={data}
        now={now}
        range={range}
        onRangeChange={handleRangeChange}
        name={profile?.full_name?.trim().split(/\s+/)[0]}
      />

      {firstRun ? null : <AttentionRow data={data} now={now} />}

      {data && firstRun ? (
        <>
          <div className="grid grid-cols-1 gap-4 empty:hidden lg:grid-cols-2">
            <WhatsAppHealthChip />
            <MetaHealthChip />
          </div>
          <SetupChecklist setup={data.setup} />
        </>
      ) : (
        <>
          {data ? <SetupBar setup={data.setup} /> : null}

          {/* The line chart beside the connections and shortcuts. */}
          <section
            aria-label={t('sections.conversations.title')}
            className={cn(
              'grid grid-cols-1 gap-5',
              canSee('inbox') && 'xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]',
            )}
          >
            {canSee('inbox') ? <MessageVolumeCard data={data} /> : null}
            <div className="flex min-w-0 flex-col gap-5">
              <WhatsAppHealthChip />
              <MetaHealthChip />
              <QuickActionsCard />
            </div>
          </section>

          <section aria-label={t('sections.performance.title')} className="space-y-5">
            <KpiRow data={data} currency={defaultCurrency} />
            {/* The bar chart beside who is waiting. */}
            <div
              className={cn(
                'grid grid-cols-1 gap-5',
                canSee('inbox') && 'xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]',
              )}
            >
              <AnalyticsBarCard data={data} currency={defaultCurrency} />
              {canSee('inbox') ? <ReplyQueueCard data={data} now={now} /> : null}
            </div>
            {showTeam ? <TeamCard data={data} now={now} /> : null}
          </section>

          {pipelineCards ? (
            // Leads hides itself for workspaces without Meta leads; the
            // remaining cards then share the row.
            <section
              aria-label={t('sections.pipeline.title')}
              className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-flow-col md:max-xl:[&>:last-child:nth-child(odd)]:col-span-2 xl:auto-cols-fr xl:grid-cols-none"
            >
              {canSee('broadcasts') ? <CampaignsCard data={data} compact /> : null}
              {canSee('leads') ? <LeadsCard /> : null}
              {canSee('deals') ? <PipelineCard data={data} currency={defaultCurrency} /> : null}
            </section>
          ) : null}

          <ActivityFeed items={activity} loading={activityLoading} />
        </>
      )}
    </div>
  )
}
