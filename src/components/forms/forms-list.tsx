'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useFormatter, useNow, useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { ClipboardList, Code2, Copy, Download, Globe, Link2, Lock, LockOpen, MoreHorizontal, Pause, Pencil, Play, Plus, Search, Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { publicFormUrl, type FormListRow, type FormStatus } from '@/lib/forms/forms-api'
import { cn } from '@/lib/utils'
import { appOrigin, copyText, FormStatusBadge, WebsiteFormStatusBadge } from './form-status'
import { NewFormDialog } from './new-form-dialog'
import { NewWebsiteFormDialog } from './embed/new-website-form-dialog'
import { ExportResponsesDialog } from './export-responses-dialog'

type ListItem = FormListRow & { created_by_name: string | null }
interface ListResponse {
  forms: ListItem[]
  canEdit: boolean
  canExport: boolean
}

const FILTERS = ['all', 'draft', 'published', 'closed'] as const
type Filter = (typeof FILTERS)[number]

function StatusBadge({ f }: { f: ListItem }) {
  return f.kind === 'embed' ? (
    <WebsiteFormStatusBadge
      status={f.status as FormStatus}
      connection={f.connection}
      lastSeenAt={f.embed_last_seen_at}
      lastResponseAt={f.last_response_at}
      lastRejectedAt={f.embed_last_rejected_at}
      lastRejectedReason={f.embed_last_rejected_reason}
    />
  ) : (
    <FormStatusBadge status={f.status as FormStatus} />
  )
}

function WebsiteBadge({ label }: { label: string }) {
  return (
    <span className="mt-0.5 inline-flex items-center gap-1 text-xs text-muted-foreground">
      <Globe className="size-3" aria-hidden /> {label}
    </span>
  )
}

/** The Forms page: every form of the workspace, with quick actions. */
export function FormsList() {
  const t = useTranslations('Forms')
  const format = useFormatter()
  const now = useNow({ updateInterval: 60_000 })
  const router = useRouter()
  const searchParams = useSearchParams()
  // General forms (hosted /f pages) and Website forms (a site's own form
  // through embed.js or the webhook) are separate sections (?type=website).
  const section: 'general' | 'website' = searchParams.get('type') === 'website' ? 'website' : 'general'
  const setSection = (next: 'general' | 'website') => {
    const sp = new URLSearchParams(searchParams.toString())
    if (next === 'website') sp.set('type', 'website')
    else sp.delete('type')
    router.replace(`/forms${sp.size ? `?${sp.toString()}` : ''}`, { scroll: false })
  }
  const [data, setData] = useState<ListResponse | null>(null)
  const [failed, setFailed] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [newOpen, setNewOpen] = useState(false)
  const [websiteOpen, setWebsiteOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [deleting, setDeleting] = useState<ListItem | null>(null)
  const [busy, setBusy] = useState(false)
  const req = useRef(0)

  useEffect(() => {
    const h = setTimeout(() => setQ(search.trim()), 300)
    return () => clearTimeout(h)
  }, [search])

  const load = useCallback(async () => {
    const mine = ++req.current
    setFailed(false)
    try {
      const sp = new URLSearchParams()
      if (filter !== 'all') sp.set('status', filter)
      if (q) sp.set('q', q)
      const res = await fetch(`/api/forms?${sp.toString()}`, { cache: 'no-store' })
      if (!res.ok) throw new Error()
      const body = (await res.json()) as ListResponse
      if (mine === req.current) setData(body)
    } catch {
      if (mine === req.current) setFailed(true)
    }
  }, [filter, q])

  useEffect(() => {
    void load()
  }, [load])

  const act = async (path: string, init: RequestInit, done: string) => {
    setBusy(true)
    try {
      const res = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json' } })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(typeof body.error === 'string' ? body.error : '')
      toast.success(done)
      return body
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : t('actionFailed'))
      return null
    } finally {
      setBusy(false)
    }
  }

  const copyLink = async (f: ListItem) => {
    const ok = await copyText(publicFormUrl(appOrigin(), f.public_id))
    if (ok) toast.success(t('linkCopied'))
    else toast.error(t('actionFailed'))
  }

  const duplicate = async (f: ListItem) => {
    const body = await act(`/api/forms/${f.id}/duplicate`, { method: 'POST' }, t('duplicated'))
    if (body?.id) router.push(`/forms/${body.id}/edit`)
  }

  const setStatus = async (f: ListItem, action: 'close' | 'reopen') => {
    if (await act(`/api/forms/${f.id}/status`, { method: 'POST', body: JSON.stringify({ action }) }, t(f.kind === 'embed' ? (action === 'close' ? 'paused' : 'resumed') : action === 'close' ? 'closed' : 'reopened'))) {
      void load()
    }
  }

  const remove = async () => {
    if (!deleting) return
    const body = await act(`/api/forms/${deleting.id}`, { method: 'DELETE' }, t('deleted'))
    if (body) {
      setDeleting(null)
      void load()
    }
  }

  const canEdit = data?.canEdit ?? false
  const canExport = data?.canExport ?? false
  const allForms = data?.forms ?? []
  const websiteCount = allForms.filter((f) => f.kind === 'embed').length
  const generalCount = allForms.length - websiteCount
  const forms = allForms.filter((f) => (section === 'website') === (f.kind === 'embed'))
  const filtered = filter !== 'all' || q !== ''

  const actions = (f: ListItem) => (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon-sm" aria-label={t('actions', { title: f.title })} disabled={busy} />}
      >
        <MoreHorizontal aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem onClick={() => router.push(`/forms/${f.id}/edit`)}>
          <Pencil aria-hidden /> {canEdit ? t('edit') : t('open')}
        </DropdownMenuItem>
        {f.status !== 'draft' && f.kind !== 'embed' ? (
          <DropdownMenuItem onClick={() => void copyLink(f)}>
            <Link2 aria-hidden /> {t('copyLink')}
          </DropdownMenuItem>
        ) : null}
        {canEdit ? (
          <>
            <DropdownMenuItem onClick={() => void duplicate(f)}>
              <Copy aria-hidden /> {t('duplicate')}
            </DropdownMenuItem>
            {f.status === 'published' ? (
              <DropdownMenuItem onClick={() => void setStatus(f, 'close')}>
                {f.kind === 'embed' ? <Pause aria-hidden /> : <Lock aria-hidden />} {t(f.kind === 'embed' ? 'pause' : 'close')}
              </DropdownMenuItem>
            ) : null}
            {f.status === 'closed' ? (
              <DropdownMenuItem onClick={() => void setStatus(f, 'reopen')}>
                {f.kind === 'embed' ? <Play aria-hidden /> : <LockOpen aria-hidden />} {t(f.kind === 'embed' ? 'resume' : 'reopen')}
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => setDeleting(f)}>
              <Trash2 aria-hidden /> {t('delete')}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )

  const when = (iso: string | null) => (iso ? format.relativeTime(new Date(iso), now) : '—')

  return (
    <div className="space-y-4">
      {/* Two kinds of form, two sections. */}
      <div role="tablist" aria-label={t('sections.label')} className="grid gap-2.5 sm:grid-cols-2">
        {(
          [
            { id: 'general', icon: ClipboardList, count: generalCount },
            { id: 'website', icon: Code2, count: websiteCount },
          ] as const
        ).map(({ id, icon: Icon, count }) => {
          const active = section === id
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSection(id)}
              className={cn(
                'flex items-center gap-3 rounded-2xl border bg-card p-3.5 text-left shadow-card transition-colors',
                active ? 'border-primary ring-1 ring-primary' : 'border-border hover:border-primary-soft-2 hover:bg-card-2',
              )}
            >
              <span
                className={cn(
                  'grid size-10 shrink-0 place-items-center rounded-xl',
                  active ? 'bg-primary text-primary-foreground' : 'bg-primary-soft text-link',
                )}
              >
                <Icon className="size-5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  {t(`sections.${id}`)}
                  {data ? <span className="text-xs font-medium tabular-nums text-muted-foreground">{count}</span> : null}
                </span>
                <span className="block truncate text-xs text-muted-foreground">{t(`sections.${id}Desc`)}</span>
              </span>
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3.5 shadow-card">
        <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
          <TabsList>
            {FILTERS.map((f) => (
              <TabsTrigger key={f} value={f}>
                {f === 'all' ? t('filters.all') : t(`status.${f}`)}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="flex flex-1 items-center justify-end gap-2">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('filters.search')}
              aria-label={t('filters.search')}
              className="ps-8"
            />
          </div>
          {canExport && (data?.forms.length ?? 0) > 0 ? (
            <Button variant="outline" onClick={() => setExportOpen(true)}>
              <Download aria-hidden /> {t('downloadResponses')}
            </Button>
          ) : null}
          {canEdit ? (
            section === 'website' ? (
              <Button onClick={() => setWebsiteOpen(true)}>
                <Plus aria-hidden /> {t('newWebsiteForm')}
              </Button>
            ) : (
              <Button onClick={() => setNewOpen(true)}>
                <Plus aria-hidden /> {t('newForm')}
              </Button>
            )
          ) : null}
        </div>
      </div>

      {failed ? (
        <ErrorState title={t('loadFailed')} onRetry={() => void load()} />
      ) : !data ? (
        <Card className="space-y-3 p-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </Card>
      ) : forms.length === 0 ? (
        <EmptyState
          icon={section === 'website' ? Globe : ClipboardList}
          title={filtered ? t('emptyFiltered') : section === 'website' ? t('sections.websiteEmptyTitle') : t('emptyTitle')}
          description={filtered ? undefined : section === 'website' ? t('sections.websiteEmptyDesc') : t('emptyDescription')}
          action={
            canEdit && !filtered ? (
              section === 'website' ? (
                <Button onClick={() => setWebsiteOpen(true)}>
                  <Plus aria-hidden /> {t('newWebsiteForm')}
                </Button>
              ) : (
                <Button onClick={() => setNewOpen(true)}>
                  <Plus aria-hidden /> {t('newForm')}
                </Button>
              )
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Desktop: table */}
          <Card className="hidden overflow-hidden rounded-2xl p-0 shadow-card md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('columns.title')}</TableHead>
                  <TableHead>{t('columns.status')}</TableHead>
                  <TableHead className="text-end">{t('columns.responses')}</TableHead>
                  <TableHead>{t('columns.lastResponse')}</TableHead>
                  <TableHead>{t('columns.createdBy')}</TableHead>
                  <TableHead className="w-10">
                    <span className="sr-only">{t('columns.actions')}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {forms.map((f) => (
                  <TableRow key={f.id}>
                    <TableCell className="max-w-80">
                      <Link href={`/forms/${f.id}/edit`} className="block truncate font-medium text-foreground hover:underline">
                        {f.title}
                      </Link>
                      {f.kind === 'embed' ? <WebsiteBadge label={t('websiteForm')} /> : null}
                    </TableCell>
                    <TableCell>
                      <StatusBadge f={f} />
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {f.response_count.toLocaleString()}
                      {f.spam_count ? <span className="block text-xs text-muted-foreground">{t('spamCount', { count: f.spam_count })}</span> : null}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{when(f.last_response_at)}</TableCell>
                    <TableCell className="max-w-40 truncate text-muted-foreground">{f.created_by_name ?? '—'}</TableCell>
                    <TableCell>{actions(f)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>

          {/* Mobile: cards */}
          <div className="space-y-2 md:hidden">
            {forms.map((f) => (
              <Card key={f.id} className="flex items-start gap-3 p-4">
                <Link href={`/forms/${f.id}/edit`} className="min-w-0 flex-1 space-y-1.5">
                  <span className="block truncate font-medium text-foreground">{f.title}</span>
                  <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <StatusBadge f={f} />
                    {f.kind === 'embed' ? <WebsiteBadge label={t('websiteForm')} /> : null}
                    <span>{t('responsesCount', { count: f.response_count })}</span>
                    {f.spam_count ? <span>· {t('spamCount', { count: f.spam_count })}</span> : null}
                    {f.last_response_at ? <span>· {when(f.last_response_at)}</span> : null}
                  </span>
                </Link>
                {actions(f)}
              </Card>
            ))}
          </div>
        </>
      )}

      <NewFormDialog open={newOpen} onOpenChange={setNewOpen} />
      <NewWebsiteFormDialog open={websiteOpen} onOpenChange={setWebsiteOpen} onCreated={() => void load()} />
      <ExportResponsesDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        forms={(data?.forms ?? []).map((f) => ({ id: f.id, title: f.title }))}
      />

      <Dialog open={deleting !== null} onOpenChange={(o) => !o && !busy && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('deleteTitle', { title: deleting?.title ?? '' })}</DialogTitle>
            <DialogDescription>
              {deleting && deleting.response_count > 0
                ? t('deleteWithResponses', { count: deleting.response_count })
                : t('deleteEmpty')}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)} disabled={busy}>
              {t('cancel')}
            </Button>
            <Button variant="destructive" onClick={() => void remove()} disabled={busy} className={cn(busy && 'opacity-70')}>
              <Trash2 aria-hidden /> {t('delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

