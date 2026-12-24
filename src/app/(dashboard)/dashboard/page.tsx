'use client'

import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { LifeBuoy, RefreshCw } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { createClient } from '@/lib/data/client';
import { useAuth } from '@/hooks/use-auth'
import { useFeatures } from '@/hooks/use-features'
import { useRealtime } from '@/hooks/use-realtime'
import { PageHeader } from '@/components/layout/page-header'
import { ErrorState } from '@/components/ui/error-state'
import { IconButton } from '@/components/ui/icon-button'
import { fetchHomeCounts, type HomeCounts } from '@/lib/dashboard/home'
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
import { ChatVolumeCard } from '@/components/dashboard/chat-volume-card'
import { AiAgentCard, HomeTiles, SetupTeamCard, useTeamCardDismissed } from '@/components/dashboard/home-cards'
import { LeadsCard } from '@/components/dashboard/leads-card'
import { MetaHealthChip } from '@/components/dashboard/meta-health-chip'
import { PipelineCard } from '@/components/dashboard/pipeline-card'
import { ReplyQueueCard } from '@/components/dashboard/reply-queue-card'
import { SetupBar, SetupChecklist } from '@/components/dashboard/setup-checklist'
import { TeamCard } from '@/components/dashboard/team-card'
import { QuickActionsCard } from '@/components/dashboard/quick-actions-card'
import { WhatsAppBanner } from '@/components/dashboard/whatsapp-banner'
import { HelpDock } from '@/components/dashboard/help-dock'
import { ProductTour } from '@/components/dashboard/product-tour'
import { buttonVariants } from '@/components/ui/button'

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
  const { defaultCurrency, profile, canEditSettings } = useAuth()
  // Staff only see the cards of the features their workspace gave them.
  const { canSee } = useFeatures()
  const pipelineCards = canSee('leads') || canSee('deals') || canSee('broadcasts')

  const [overview, setOverview] = useState<DashboardOverview | null>(null)
  const [counts, setCounts] = useState<HomeCounts | null>(null)
  const [failed, setFailed] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [teamDismissed, dismissTeam] = useTeamCardDismissed()
  const [activity, setActivity] = useState<ActivityItem[] | null>(null)
  const [activityLoading, setActivityLoading] = useState(true)
  const [now, setNow] = useState(() => Date.now())
  const requestRef = useRef(0)
  const debounceRef = useRef<number | null>(null)

  const refresh = useCallback((days: OverviewRange) => {
    const request = ++requestRef.current
    // The tiles show a dash for a count that didn't load.
    fetchHomeCounts()
      .then((next) => {
        if (request === requestRef.current) setCounts(next)
      })
      .catch((err) => console.error('[dashboard] counts failed:', err))
    return loadOverview(createClient(), days, browserTimeZone())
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
    void refresh(range)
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
      if (document.visibilityState === 'visible') void refresh(range)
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
    debounceRef.current = window.setTimeout(() => void refresh(range), REALTIME_DEBOUNCE_MS)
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
      <div className="space-y-6">
        <ErrorState title={t('loadFailed')} onRetry={() => void refresh(range)} />
        <HelpDock />
      </div>
    )
  }

  // The WhatsApp banner, the line chart beside the AI and team cards, and
  // the four headline tiles; then what needs acting on, the bar chart beside
  // the reply queue, and the pipeline and activity. First run (no
  // conversations yet) shows the setup checklist instead of empty cards.
  const firstRun = data ? needsSetup(data.setup) : false
  const firstName = profile?.full_name?.trim().split(/\s+/)[0]
  const teamCard = canEditSettings && !teamDismissed
  const sideCards = canSee('agents') || teamCard
  return (
    <div className="space-y-6">
      <PageHeader
        description={firstName ? t('home.subtitle', { name: firstName }) : t('home.subtitleNoName')}
        actions={
          <>
          <Link href="/settings?tab=support" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            <LifeBuoy aria-hidden />
            {t('home.helpCenter')}
          </Link>
          <IconButton
            label={t('home.refresh')}
            title={t('home.refresh')}
            icon={<RefreshCw className={cn(refreshing && 'animate-spin')} />}
            disabled={refreshing}
            onClick={() => {
              setRefreshing(true)
              void refresh(range).finally(() => setRefreshing(false))
            }}
          />
          </>
        }
      />

      <WhatsAppBanner />

      {canSee('inbox') || sideCards ? (
        <div className={cn('grid grid-cols-1 gap-5', canSee('inbox') && sideCards && 'lg:grid-cols-2')}>
          {canSee('inbox') ? <ChatVolumeCard data={data} range={range} onRangeChange={handleRangeChange} /> : null}
          {sideCards ? (
            <div className="flex min-w-0 flex-col gap-5">
              {canSee('agents') ? <AiAgentCard counts={counts} /> : null}
              {teamCard ? (
                <SetupTeamCard memberCount={data?.setup.memberCount ?? null} onDismiss={dismissTeam} />
              ) : canSee('agents') ? (
                <QuickActionsCard />
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <HomeTiles data={data} counts={counts} currency={defaultCurrency} />

      {data && firstRun ? (
        <SetupChecklist setup={data.setup} />
      ) : (
        <>
          <AttentionRow data={data} now={now} />
          {data ? <SetupBar setup={data.setup} /> : null}

          <section aria-label={t('sections.performance.title')} className="space-y-5">
            {/* The bar chart beside who is waiting. */}
            <div
              className={cn(
                'grid grid-cols-1 gap-5',
                canSee('inbox') && 'xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]',
              )}
            >
              <AnalyticsBarCard data={data} currency={defaultCurrency} range={range} onRangeChange={handleRangeChange} />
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

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <ActivityFeed items={activity} loading={activityLoading} />
            <div className="flex min-w-0 flex-col gap-5">
              <MetaHealthChip />
              {teamCard ? <QuickActionsCard /> : null}
            </div>
          </div>
        </>
      )}

      {/* Pinned footer: always last, outside every condition above. */}
      <HelpDock />
      <ProductTour />
    </div>
  )
}
