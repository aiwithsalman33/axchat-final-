'use client'

import { useId, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createClient } from '@/lib/data/client'
import {
  createPipelineWithStages,
  MAX_PIPELINE_NAME,
  type CreatedPipeline,
  type DefaultStageKey,
} from '@/lib/pipelines/create-pipeline'
import { cn } from '@/lib/utils'

export interface PipelineOption {
  id: string
  name: string
  stages: { id: string; name: string }[]
}

export interface DealTarget {
  pipelineId: string | null
  stageId: string | null
}

const NEW_PIPELINE = '__new__'

const baseSelect =
  'h-9 w-full min-w-0 rounded-lg border border-input bg-background px-3 py-1.5 text-sm text-foreground shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-input/30'

/** Kept out of the component (React Compiler): create, or null when it failed. */
async function createNamedPipeline(name: string, stageName: (key: DefaultStageKey) => string): Promise<CreatedPipeline | null> {
  return createPipelineWithStages(createClient(), { name, stageName }).catch(() => null)
}

/**
 * Where a lead's deal goes: pipeline (blank = the workspace's first) and
 * stage (blank = the pipeline's first), with "+ New pipeline…" to make
 * one with the standard stages right here. Used by hosted and website
 * forms (Forms → Settings / Embed) and Meta lead forms (Settings → Meta
 * Ads & Leads). Pipelines created here stay in the list until the parent
 * reloads its own.
 */
export function DealTargetFields({
  pipelines,
  value,
  onChange,
  disabled = false,
  canCreate,
  selectClassName,
}: {
  pipelines: PipelineOption[]
  value: DealTarget
  onChange: (next: DealTarget) => void
  disabled?: boolean
  /** Owners and admins (who can add pipelines on the Deals page). */
  canCreate: boolean
  selectClassName?: string
}) {
  const t = useTranslations('Pipelines.target')
  const tStages = useTranslations('Pipelines.page')
  const ids = { pipeline: useId(), stage: useId(), name: useId() }
  const [created, setCreated] = useState<PipelineOption[]>([])
  const [dialogOpen, setDialogOpen] = useState(false)
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)

  const list = [...pipelines, ...created.filter((c) => !pipelines.some((p) => p.id === c.id))]
  const stages = list.find((p) => p.id === value.pipelineId)?.stages ?? []
  const selectClass = cn(baseSelect, selectClassName)

  const create = async () => {
    const trimmed = name.trim()
    if (!trimmed || creating) return
    setCreating(true)
    const pipeline = await createNamedPipeline(trimmed, (key) => tStages(`defaultStages.${key}`))
    setCreating(false)
    if (!pipeline) {
      toast.error(t('createFailed'))
      return
    }
    setCreated((c) => [...c, pipeline])
    onChange({ pipelineId: pipeline.id, stageId: null })
    setName('')
    setDialogOpen(false)
    toast.success(t('created', { name: pipeline.name }))
  }

  return (
    <>
      {list.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={ids.pipeline}>{t('pipeline')}</Label>
            <select
              id={ids.pipeline}
              className={selectClass}
              value={value.pipelineId ?? ''}
              disabled={disabled}
              onChange={(e) => {
                if (e.target.value === NEW_PIPELINE) setDialogOpen(true)
                else onChange({ pipelineId: e.target.value || null, stageId: null })
              }}
            >
              <option value="">{t('pipelineDefault')}</option>
              {list.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              {canCreate ? <option value={NEW_PIPELINE}>{t('newPipeline')}</option> : null}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={ids.stage}>{t('stage')}</Label>
            <select
              id={ids.stage}
              className={selectClass}
              value={value.stageId ?? ''}
              disabled={disabled || !value.pipelineId}
              onChange={(e) => onChange({ pipelineId: value.pipelineId, stageId: e.target.value || null })}
            >
              <option value="">{t('stageDefault')}</option>
              {stages.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">{t('noPipelines')}</p>
          {canCreate ? (
            <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => setDialogOpen(true)}>
              {t('newPipeline')}
            </Button>
          ) : null}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={(open) => !creating && setDialogOpen(open)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('newTitle')}</DialogTitle>
            <DialogDescription>{t('newDescription')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor={ids.name}>{t('nameLabel')}</Label>
            <Input
              id={ids.name}
              value={name}
              maxLength={MAX_PIPELINE_NAME}
              placeholder={t('namePlaceholder')}
              autoFocus
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void create()
                }
              }}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={creating} onClick={() => setDialogOpen(false)}>
              {t('cancel')}
            </Button>
            <Button type="button" disabled={creating || !name.trim()} onClick={() => void create()}>
              {creating ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              {creating ? t('creating') : t('create')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
