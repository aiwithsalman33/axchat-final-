"use client"

import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import {
  CircleAlert,
  History,
  MoreHorizontal,
  PauseCircle,
  X,
  Plus,
  Trash2,
  MessageSquare,
  FileText,
  Tag,
  TagIcon,
  UserCheck,
  UserCog,
  PencilLine,
  Briefcase,
  Hourglass,
  GitBranch,
  Webhook,
  CircleSlash,
  Zap,
  Loader2,
  ArrowDown,
  ArrowUp,
  MousePointerClick,
  List,
} from "lucide-react"

import { EditorTopBar, UnsavedNote } from "@/components/editor/top-bar"
import {
  BRANCH_PILL,
  BRANCH_TONES,
  INSERT_BUTTON,
  PANEL_CLASS,
  StepCardBody,
  stepCardClass,
} from "@/components/editor/step-card"
import { ZoomBar } from "@/components/editor/zoom-bar"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type {
  AccountMember,
  AutomationStepType,
  AutomationTriggerType,
  CustomField,
  InteractiveMessagePayload,
  KeywordMatchTriggerConfig,
  MessageTemplate,
  Tag as TagRecord,
} from "@/types"
import {
  InteractiveBuilder,
  blankButtonsPayload,
  blankListPayload,
} from "@/components/interactive/interactive-builder"
import { interactivePayloadPreviewText } from "@/lib/whatsapp/interactive"
import { createClient } from "@/lib/data/client";
import {
  childPath,
  insertAt,
  mapAtPath,
  moveAt,
  removeAt,
  type ParentScope,
  type StepPath,
} from "@/lib/automations/builder-tree"
import {
  validateStepsForActivation,
  validateTriggerForActivation,
  type ValidationIssue,
} from "@/lib/automations/validate"
import { cn } from "@/lib/utils"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  LEGACY_CONDITION_TIMEZONE,
  browserTimeZone,
  editConditionConfig,
  listTimeZones,
} from "@/lib/automations/time-of-day"
import { LeadTriggerConfig, TemplateSendDetails } from "./lead-rule-fields"
import { FormTriggerConfig, formRuleFields, useAutomationForms } from "./form-rule-fields"

// ------------------------------------------------------------
// Types (builder-local — mirror the flattened rows we POST)
// ------------------------------------------------------------

export interface BuilderStep {
  /** Client id; the API assigns real UUIDs server-side. */
  cid: string
  id?: string
  step_type: AutomationStepType
  step_config: Record<string, unknown>
  branches?: { yes: BuilderStep[]; no: BuilderStep[] }
}

export interface BuilderInitial {
  id?: string
  name: string
  description: string
  trigger_type: AutomationTriggerType
  trigger_config: Record<string, unknown>
  is_active: boolean
  steps: BuilderStep[]
}

// ------------------------------------------------------------
// Step metadata — one source of truth for icon + label
// ------------------------------------------------------------

interface StepMeta {
  label: string
  icon: typeof Zap
}

const STEP_META: Record<AutomationStepType, StepMeta> = {
  send_message: { label: "send_message", icon: MessageSquare },
  send_buttons: { label: "send_buttons", icon: MousePointerClick },
  send_list: { label: "send_list", icon: List },
  send_template: { label: "send_template", icon: FileText },
  add_tag: { label: "add_tag", icon: Tag },
  remove_tag: { label: "remove_tag", icon: TagIcon },
  assign_conversation: { label: "assign_conversation", icon: UserCheck },
  assign_owner: { label: "assign_owner", icon: UserCog },
  update_contact_field: { label: "update_contact_field", icon: PencilLine },
  create_deal: { label: "create_deal", icon: Briefcase },
  wait: { label: "wait", icon: Hourglass },
  condition: { label: "condition", icon: GitBranch },
  send_webhook: { label: "send_webhook", icon: Webhook },
  close_conversation: { label: "close_conversation", icon: CircleSlash },
}

const ADDABLE_STEPS: AutomationStepType[] = [
  "send_message",
  "send_buttons",
  "send_list",
  "send_template",
  "add_tag",
  "remove_tag",
  "assign_conversation",
  "assign_owner",
  "update_contact_field",
  "create_deal",
  "wait",
  "condition",
  "send_webhook",
  "close_conversation",
]

const TRIGGER_OPTIONS: { value: AutomationTriggerType }[] = [
  { value: "new_message_received" },
  { value: "first_inbound_message" },
  { value: "keyword_match" },
  { value: "interactive_reply" },
  { value: "new_contact_created" },
  { value: "conversation_assigned" },
  { value: "tag_added" },
  { value: "time_based" },
  { value: "meta_lead_received" },
  { value: "form_submitted" },
]

/** The automation's trigger, for step editors that behave differently per trigger. */
const TriggerTypeContext = createContext<AutomationTriggerType>("new_message_received")
/** Its settings (a form rule's picked forms decide which answers a template can use). */
const TriggerConfigContext = createContext<Record<string, unknown>>({})

function cid(): string {
  return (
    "c_" +
    (typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36))
  )
}

function newStepId(): string | undefined {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : undefined
}

// The send_buttons / send_list step_config IS an InteractiveMessagePayload,
// but step_config is typed generically as Record<string, unknown>. These two
// helpers hold the single unavoidable structural cast in one place so a
// payload-shape change has one seam to update instead of four scattered
// `as unknown as` sites.
function toStepConfig(p: InteractiveMessagePayload): Record<string, unknown> {
  return p as unknown as Record<string, unknown>
}
function asInteractive(cfg: Record<string, unknown>): InteractiveMessagePayload {
  return cfg as unknown as InteractiveMessagePayload
}

function blankConfig(type: AutomationStepType): Record<string, unknown> {
  switch (type) {
    case "send_message":
      return { text: "" }
    case "send_buttons":
      return toStepConfig(blankButtonsPayload())
    case "send_list":
      return toStepConfig(blankListPayload())
    case "send_template":
      return { template_name: "", language: "en_US" }
    case "add_tag":
    case "remove_tag":
      return { tag_id: "" }
    case "assign_conversation":
    case "assign_owner":
      return { mode: "round_robin" }
    case "update_contact_field":
      return { field: "name", value: "" }
    case "create_deal":
      return { pipeline_id: "", stage_id: "", title: "", value: 0 }
    case "wait":
      return { amount: 1, unit: "hours" }
    case "condition":
      return { subject: "tag_presence", operand: "", value: "" }
    case "send_webhook":
      return { url: "", headers: {}, body_template: "" }
    case "close_conversation":
      return {}
    default:
      return {}
  }
}

// ------------------------------------------------------------
// Account resources (tags, members, approved templates, pipelines)
//
// Loaded once at the builder root and shared via context so the
// tag / agent / template pickers below can offer existing resources
// by name instead of asking the user to paste raw UUIDs. Every picker
// falls back to a raw input when its list is empty (fresh account or
// an older deployment), so an automation is always authorable.
// ------------------------------------------------------------

interface AutomationResources {
  tags: TagRecord[]
  members: AccountMember[]
  templates: MessageTemplate[]
  customFields: CustomField[]
  pipelines: PipelineOption[]
  stages: PipelineStageOption[]
  /** "loading" until the first read; "syncing" while pulling templates from Meta. */
  templatesState: "loading" | "syncing" | "ready"
  templatesError: string | null
  /** Pull approved templates from the connected WhatsApp number, then re-read them. */
  syncTemplates: () => Promise<void>
}

interface PipelineOption {
  id: string
  name: string
}

interface PipelineStageOption {
  id: string
  name: string
  pipeline_id: string
  position: number
}

const ResourcesContext = createContext<AutomationResources>({
  tags: [],
  members: [],
  templates: [],
  customFields: [],
  pipelines: [],
  stages: [],
  templatesState: "ready",
  templatesError: null,
  syncTemplates: async () => {},
})

/** Approved templates only: anything else is refused by Meta at send time. */
async function readApprovedTemplates(): Promise<MessageTemplate[]> {
  const { data } = await createClient()
    .from("message_templates")
    .select("*")
    .eq("status", "APPROVED")
    .order("name")
  return (data as MessageTemplate[] | null) ?? []
}

function useResources(): AutomationResources {
  return useContext(ResourcesContext)
}

function ResourcesProvider({ children }: { children: ReactNode }) {
  const [tags, setTags] = useState<TagRecord[]>([])
  const [members, setMembers] = useState<AccountMember[]>([])
  const [templates, setTemplates] = useState<MessageTemplate[]>([])
  const [customFields, setCustomFields] = useState<CustomField[]>([])
  const [pipelines, setPipelines] = useState<PipelineOption[]>([])
  const [stages, setStages] = useState<PipelineStageOption[]>([])
  const [templatesState, setTemplatesState] = useState<AutomationResources["templatesState"]>("loading")
  const [templatesError, setTemplatesError] = useState<string | null>(null)

  // The number is already connected, so its approved templates live on
  // Meta: pull them in (the same sync as the Templates page) and re-read.
  const syncTemplates = useCallback(async () => {
    setTemplatesState("syncing")
    setTemplatesError(null)
    try {
      const res = await fetch("/api/whatsapp/templates/sync", { method: "POST" })
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string }
        setTemplatesError(json.error ?? `HTTP ${res.status}`)
      }
      setTemplates(await readApprovedTemplates())
    } catch (err) {
      setTemplatesError(err instanceof Error ? err.message : String(err))
    } finally {
      setTemplatesState("ready")
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    const db = createClient()

    // Tags, templates and custom fields come straight from the DB — RLS
    // scopes them to the caller's account. Only APPROVED templates can
    // actually be sent (anything else 400s at send time), matching the
    // broadcast picker.
    void (async () => {
      const [tagsRes, templatesRes, customFieldsRes, pipelinesRes, stagesRes] =
        await Promise.all([
          db.from("tags").select("*").order("name"),
          readApprovedTemplates(),
          db.from("custom_fields").select("*").order("field_name"),
          db.from("pipelines").select("id, name").order("name"),
          db
            .from("pipeline_stages")
            .select("id, name, pipeline_id, position")
            .order("position"),
        ])
      if (cancelled) return
      setTags((tagsRes.data as TagRecord[] | null) ?? [])
      setTemplates(templatesRes)
      setCustomFields((customFieldsRes.data as CustomField[] | null) ?? [])
      setPipelines((pipelinesRes.data as PipelineOption[] | null) ?? [])
      setStages((stagesRes.data as PipelineStageOption[] | null) ?? [])
      // None synced yet: fetch them from the connected number once.
      if (templatesRes.length === 0) await syncTemplates()
      else setTemplatesState("ready")
    })()

    // Members go through the API so we inherit its email-visibility
    // rules (agents/viewers don't see emails). Unreachable on older
    // deployments → pickers fall back to a raw agent-id input.
    void (async () => {
      try {
        const res = await fetch("/api/account/members", { cache: "no-store" })
        if (!res.ok) return
        const json = (await res.json()) as { members?: AccountMember[] }
        if (!cancelled) setMembers(json.members ?? [])
      } catch {
        // Members endpoint absent — caller falls back to raw input.
      }
    })()

    return () => {
      cancelled = true
    }
  }, [syncTemplates])

  return (
    <ResourcesContext.Provider
      value={{ tags, members, templates, customFields, pipelines, stages, templatesState, templatesError, syncTemplates }}
    >
      {children}
    </ResourcesContext.Provider>
  )
}

const SELECT_CLASS =
  "h-(--control-h) w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground focus:border-primary"

/** Tag dropdown by name + color, storing the tag's id. Falls back to a
 *  raw id input when no tags exist yet. */
function TagSelect({
  value,
  onChange,
  t,
}: {
  value: string
  onChange: (v: string) => void
  t: ReturnType<typeof useTranslations>
}) {
  const { tags } = useResources()
  if (tags.length === 0) {
    return (
      <Input
        placeholder={t("tags.placeholder")}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    )
  }
  const selected = tags.find((t) => t.id === value)
  return (
    <div className="flex items-center gap-2">
      <span
        className="size-3.5 shrink-0 rounded-full border border-border"
        style={{ backgroundColor: selected?.color ?? "transparent" }}
        aria-hidden
      />
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={SELECT_CLASS}
      >
        <option value="">{t("tags.select")}</option>
        {tags.map((tg) => (
          <option key={tg.id} value={tg.id}>
            {tg.name}
          </option>
        ))}
        {/* Preserve a saved tag that's since been deleted so editing an
            existing automation doesn't silently drop it. */}
        {value && !selected && (
          <option value={value}>{t("tags.unknown", { id: value })}</option>
        )}
      </select>
    </div>
  )
}

/** Contact-field dropdown for "Update Contact Field": built-in columns plus
 *  any account custom fields (stored as `custom:<id>`). A saved custom field
 *  that's since been deleted is preserved as a labelled option so editing an
 *  existing automation doesn't silently drop it. */
function ContactFieldSelect({
  value,
  onChange,
  t,
}: {
  value: string
  onChange: (v: string) => void
  t: ReturnType<typeof useTranslations>
}) {
  const { customFields } = useResources()
  const customValue = value.startsWith("custom:") ? value : ""
  const knownCustom =
    customValue && customFields.some((f) => `custom:${f.id}` === customValue)
  return (
    <select
      value={value || "name"}
      onChange={(e) => onChange(e.target.value)}
      className={SELECT_CLASS}
    >
      <option value="name">{t("fields.name")}</option>
      <option value="email">{t("fields.email")}</option>
      <option value="company">{t("fields.company")}</option>
      {customFields.length > 0 && (
        <optgroup label={t("fields.customFields")}>
          {customFields.map((f) => (
            <option key={f.id} value={`custom:${f.id}`}>
              {f.field_name}
            </option>
          ))}
        </optgroup>
      )}
      {customValue && !knownCustom && (
        <option value={customValue}>{t("fields.unknown", { id: customValue })}</option>
      )}
    </select>
  )
}

/** Agent dropdown by name, storing the member's user_id. Falls back to
 *  a raw id input when the member list is unavailable. */
function AgentSelect({
  value,
  onChange,
  t,
}: {
  value: string
  onChange: (v: string) => void
  t: ReturnType<typeof useTranslations>
}) {
  const { members } = useResources()
  if (members.length === 0) {
    return (
      <Input
        placeholder={t("agents.placeholder")}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    )
  }
  const selected = members.find((m) => m.user_id === value)
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={SELECT_CLASS}
    >
      <option value="">{t("agents.select")}</option>
      {members.map((m) => (
        <option key={m.user_id} value={m.user_id}>
          {m.full_name || m.email || m.user_id}
        </option>
      ))}
      {value && !selected && (
        <option value={value}>{t("agents.unknown", { id: value })}</option>
      )}
    </select>
  )
}

/** Pipeline + stage picker for Create Deal. The automation stores ids because
 *  the engine writes directly to deals, but authors should choose by name. */
function DealPipelineFields({
  pipelineId,
  stageId,
  onChange,
  t,
}: {
  pipelineId: string
  stageId: string
  onChange: (patch: { pipeline_id: string; stage_id: string }) => void
  t: ReturnType<typeof useTranslations>
}) {
  const { pipelines, stages } = useResources()

  if (pipelines.length === 0) {
    return (
      <>
        <FieldBlock label={t("pipelines.pipelineIdLabel")}>
          <Input
            value={pipelineId}
            onChange={(e) =>
              onChange({ pipeline_id: e.target.value, stage_id: stageId })
            }
          />
        </FieldBlock>
        <FieldBlock label={t("pipelines.stageIdLabel")}>
          <Input
            value={stageId}
            onChange={(e) =>
              onChange({ pipeline_id: pipelineId, stage_id: e.target.value })
            }
          />
        </FieldBlock>
      </>
    )
  }

  const selectedPipeline = pipelines.find((p) => p.id === pipelineId)
  const stageOptions = stages.filter((s) => s.pipeline_id === pipelineId)
  const selectedStage = stageOptions.find((s) => s.id === stageId)

  return (
    <>
      <FieldBlock label={t("pipelines.pipelineLabel")}>
        <select
          value={pipelineId}
          onChange={(e) => {
            const nextPipelineId = e.target.value
            const firstStage = stages.find(
              (s) => s.pipeline_id === nextPipelineId
            )
            onChange({
              pipeline_id: nextPipelineId,
              stage_id: firstStage?.id ?? "",
            })
          }}
          className={SELECT_CLASS}
        >
          <option value="">{t("pipelines.selectPipeline")}</option>
          {pipelines.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
          {pipelineId && !selectedPipeline && (
            <option value={pipelineId}>{t("pipelines.unknownPipeline", { id: pipelineId })}</option>
          )}
        </select>
      </FieldBlock>
      <FieldBlock label={t("pipelines.stageLabel")}>
        <select
          value={stageId}
          onChange={(e) =>
            onChange({ pipeline_id: pipelineId, stage_id: e.target.value })
          }
          className={SELECT_CLASS}
          disabled={!pipelineId || stageOptions.length === 0}
        >
          <option value="">
            {pipelineId ? t("pipelines.selectStage") : t("pipelines.selectPipelineFirst")}
          </option>
          {stageOptions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
          {stageId && pipelineId && !selectedStage && (
            <option value={stageId}>{t("pipelines.unknownStage", { id: stageId })}</option>
          )}
        </select>
      </FieldBlock>
    </>
  )
}

/** Template dropdown showing approved templates by name + language,
 *  storing both template_name and language. Falls back to manual name +
 *  language inputs when no approved templates are synced yet. */
function SendTemplateFields({
  templateName,
  language,
  onChange,
  config,
  onPatch,
  t,
}: {
  templateName: string
  language: string
  onChange: (patch: { template_name: string; language: string }) => void
  config: Record<string, unknown>
  onPatch: (patch: Record<string, unknown>) => void
  t: ReturnType<typeof useTranslations>
}) {
  const { templates, templatesState, templatesError, syncTemplates } = useResources()
  const triggerType = useContext(TriggerTypeContext)
  const triggerConfig = useContext(TriggerConfigContext)
  const forms = useAutomationForms(triggerType === "form_submitted")
  const formFields = formRuleFields(forms, triggerConfig)

  // The number is connected, so templates come from it: no typing names.
  if (templates.length === 0) {
    const busy = templatesState !== "ready"
    return (
      <FieldBlock label={t("templates.templateLabel")}>
        <div className="flex flex-col gap-2 rounded-lg border border-dashed border-border p-3 text-sm">
          <p className="text-muted-foreground">
            {busy ? t("templates.syncing") : t("templates.noneApproved")}
          </p>
          {templateName ? (
            <p className="text-xs text-muted-foreground">
              {t("templates.unknown", { name: templateName, lang: language || t("templates.unknownLang") })}
            </p>
          ) : null}
          {templatesError && !busy ? <p className="text-xs text-destructive">{templatesError}</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void syncTemplates()}>
              {busy ? t("templates.syncing") : t("templates.sync")}
            </Button>
            <a href="/templates" className={buttonVariants({ size: "sm", variant: "ghost" })}>
              {t("templates.manage")}
            </a>
          </div>
        </div>
      </FieldBlock>
    )
  }

  // Encode name + language in the option value so two templates that
  // share a name across languages stay distinct.
  const toValue = (name: string, lang: string) => `${name}::${lang}`
  const current = templateName ? toValue(templateName, language) : ""
  const hasMatch = templates.some(
    (t) => toValue(t.name, t.language ?? "en_US") === current,
  )

  const selected = templates.find((tmpl) => toValue(tmpl.name, tmpl.language ?? "en_US") === current)

  return (
    <>
    <FieldBlock label={t("templates.templateLabel")}>
      <div className="flex gap-2">
      <select
        value={current}
        onChange={(e) => {
          const [name, lang] = e.target.value.split("::")
          onChange({ template_name: name ?? "", language: lang ?? "" })
        }}
        className={SELECT_CLASS}
      >
        <option value="">{t("templates.select")}</option>
        {templates.map((tmpl) => {
          const lang = tmpl.language ?? "en_US"
          return (
            <option key={tmpl.id} value={toValue(tmpl.name, lang)}>
              {tmpl.name} ({lang})
            </option>
          )
        })}
        {current && !hasMatch && (
          <option value={current}>
            {t("templates.unknown", { name: templateName, lang: language || t("templates.unknownLang") })}
          </option>
        )}
      </select>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-auto shrink-0"
        disabled={templatesState !== "ready"}
        onClick={() => void syncTemplates()}
        title={t("templates.sync")}
      >
        {templatesState === "syncing" ? t("templates.syncing") : t("templates.refresh")}
      </Button>
      </div>
    </FieldBlock>
    <TemplateSendDetails
      template={selected}
      config={config}
      onChange={onPatch}
      leadRule={triggerType === "meta_lead_received" || triggerType === "form_submitted"}
      formFields={triggerType === "form_submitted" ? formFields : null}
    />
    </>
  )
}

// ------------------------------------------------------------
// Main builder component
// ------------------------------------------------------------

export function AutomationBuilder({ initial }: { initial: BuilderInitial }) {
  const router = useRouter()
  const t = useTranslations("Automations.builder")
  const isEditing = !!initial.id
  const [state, setState] = useState<BuilderInitial>(initial)
  const tFlow = useTranslations("Flows.header")
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  // The trigger's panel is open on a new automation: that is where it starts.
  const [selectedId, setSelectedId] = useState<string | null>(initial.id ? null : TRIGGER_ID)
  const [zoom, setZoom] = useState(1)
  const stageRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)

  // Every edit goes through here, so "Unsaved changes" can't be missed.
  function edit(updater: (s: BuilderInitial) => BuilderInitial) {
    setDirty(true)
    setState(updater)
  }

  function patchTop<K extends keyof BuilderInitial>(key: K, value: BuilderInitial[K]) {
    edit((s) => ({ ...s, [key]: value }))
  }

  // --- Step tree mutations (immutable) ---

  function updateStep(path: StepPath, updater: (s: BuilderStep) => BuilderStep) {
    edit((s) => ({ ...s, steps: mapAtPath(s.steps, path, updater) }))
  }

  function addStepAt(parent: ParentScope, index: number, type: AutomationStepType) {
    const node: BuilderStep = {
      cid: cid(),
      id: newStepId(),
      step_type: type,
      step_config: blankConfig(type),
      branches: type === "condition" ? { yes: [], no: [] } : undefined,
    }
    edit((s) => ({ ...s, steps: insertAt(s.steps, parent, index, node) }))
    setSelectedId(node.cid)
  }

  function deleteStepAt(path: StepPath) {
    edit((s) => ({ ...s, steps: removeAt(s.steps, path) }))
  }

  function moveStepAt(path: StepPath, direction: -1 | 1) {
    edit((s) => ({ ...s, steps: moveAt(s.steps, path, direction) }))
  }

  /** Saves everything. `isActive` also switches the automation on or off. */
  async function save(isActive: boolean) {
    setSaving(true)
    try {
      const payload = {
        name: state.name || t("untitled"),
        description: state.description || null,
        trigger_type: state.trigger_type,
        trigger_config: state.trigger_config,
        is_active: isActive,
        steps: toApiSteps(state.steps),
      }

      const res = isEditing
        ? await fetch(`/api/automations/${initial.id}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await fetch(`/api/automations`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
          })

      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        // If the server blocked activation with validation issues,
        // surface the first concrete problem so the user can fix it
        // without opening DevTools for the full array.
        const firstIssue: { path?: string; message?: string } | undefined =
          body?.issues?.[0]
        if (firstIssue?.message) {
          toast.error(firstIssue.message, {
            description: firstIssue.path ? t("toasts.issueAt", { path: firstIssue.path }) : undefined,
          })
        } else {
          toast.error(body?.error ?? t("toasts.saveFailed"))
        }
        return
      }
      setDirty(false)
      setState((s) => ({ ...s, is_active: isActive }))
      toast.success(isEditing ? t("toasts.saved") : t("toasts.created"))
      if (!isEditing && body?.automation?.id) {
        router.replace(`/automations/${body.automation.id}/edit`)
      }
    } finally {
      setSaving(false)
    }
  }

  const { issues, nodes } = useMemo(() => {
    const steps = toApiSteps(state.steps) as Parameters<typeof validateStepsForActivation>[0]
    return {
      issues: [
        ...validateTriggerForActivation(state.trigger_type, state.trigger_config),
        ...validateStepsForActivation(steps, state.trigger_type),
      ],
      nodes: indexSteps(state.steps),
    }
  }, [state.steps, state.trigger_type, state.trigger_config])

  const selected = selectedId ? nodes.get(selectedId) : undefined

  // Delete a step from the canvas (its trash icon) or with Delete / Backspace.
  const deleteStep = (cid: string) => {
    const place = nodes.get(cid)
    if (!place) return
    deleteStepAt(place.path)
    if (selectedId === cid) setSelectedId(null)
  }
  const deleteStepRef = useRef(deleteStep)
  deleteStepRef.current = deleteStep
  useEffect(() => {
    if (!selectedId) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      e.preventDefault()
      deleteStepRef.current(selectedId)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [selectedId])
  const triggerIssues = issues.filter((i) => i.path.startsWith("trigger"))
  const live = state.is_active

  // Widest step tree that fits the stage, never larger than life.
  function fit() {
    const stage = stageRef.current
    const content = contentRef.current
    if (!stage || !content) return
    const width = (content.scrollWidth * stage.clientWidth) / content.getBoundingClientRect().width
    setZoom(Math.max(MIN_ZOOM, Math.min(1, (stage.clientWidth - 48) / width)))
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <EditorTopBar
        backHref="/automations"
        back={t("automations")}
        backLabel={t("backToAutomations")}
        name={state.name}
        onNameChange={(name) => patchTop("name", name)}
        namePlaceholder={t("untitled")}
        renameLabel={t("rename")}
        status={{ live, label: live ? tFlow("published") : t("draft") }}
      >
        {dirty ? <UnsavedNote label={tFlow("edited")} title={tFlow("unsavedHint")} /> : null}
        {isEditing ? (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={tFlow("more")} />}>
              <MoreHorizontal className="size-5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onClick={() => router.push(`/automations/${initial.id}/logs`)}>
                <History className="size-4" />
                {t("viewLogs")}
              </DropdownMenuItem>
              {live ? (
                <DropdownMenuItem disabled={saving} onClick={() => void save(false)}>
                  <PauseCircle className="size-4" />
                  {tFlow("unpublish")}
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
        {live ? null : (
          <Button variant="outline" onClick={() => void save(false)} disabled={saving || (isEditing && !dirty)}>
            {t("saveDraft")}
          </Button>
        )}
        <Button
          onClick={() => void save(true)}
          disabled={saving || (live && !dirty)}
          title={live && !dirty ? tFlow("upToDate") : undefined}
        >
          {saving ? <Loader2 className="size-4 animate-spin" /> : null}
          {tFlow("publish")}
        </Button>
      </EditorTopBar>

      <ResourcesProvider>
        <TriggerTypeContext.Provider value={state.trigger_type}>
          <TriggerConfigContext.Provider value={state.trigger_config as Record<string, unknown>}>
            <div
              className="relative flex min-h-0 flex-1 overflow-hidden"
              onKeyDown={(e) => {
                if (e.key === "Escape" && !e.defaultPrevented) setSelectedId(null)
              }}
            >
              <div className="relative min-w-0 flex-1">
                <div
                  ref={stageRef}
                  className="absolute inset-0 overflow-auto bg-[radial-gradient(circle,color-mix(in_oklab,var(--primary)_18%,var(--border))_1.1px,transparent_1.1px)] [background-size:22px_22px]"
                  onClick={(e) => {
                    if (!(e.target as HTMLElement).closest("button,[role=menu]")) setSelectedId(null)
                  }}
                >
                  <div
                    ref={contentRef}
                    style={{ zoom }}
                    className="mx-auto flex w-fit min-w-full flex-col items-center px-6 pt-12 pb-28"
                  >
                    <button
                      type="button"
                      aria-pressed={selectedId === TRIGGER_ID}
                      onClick={() => setSelectedId(TRIGGER_ID)}
                      className={stepCardClass(selectedId === TRIGGER_ID)}
                    >
                      <StepCardBody
                        icon={<StepIcon icon={Zap} />}
                        title={t("numbered", { step: "1", name: t(`triggers.${state.trigger_type}.label`) })}
                        code="trigger"
                        problem={triggerIssues.length > 0 ? "error" : null}
                      />
                    </button>
                    <StepList
                      steps={state.steps}
                      scope={{ kind: "root" }}
                      nodes={nodes}
                      issues={issues}
                      selectedId={selectedId}
                      onSelect={setSelectedId}
                      onDelete={deleteStep}
                      addStepAt={addStepAt}
                    />
                  </div>
                </div>
                <div className="absolute bottom-5 left-5">
                  <ZoomBar
                    zoom={zoom}
                    onZoomIn={() => setZoom((z) => Math.min(1.5, Math.round(z * 10 + 1) / 10))}
                    onZoomOut={() => setZoom((z) => Math.max(MIN_ZOOM, Math.round(z * 10 - 1) / 10))}
                    onFit={fit}
                  />
                </div>
              </div>

              {selectedId === TRIGGER_ID ? (
                <SettingsPanel
                  step="1"
                  title={t(`triggers.${state.trigger_type}.label`)}
                  code="trigger"
                  issues={triggerIssues}
                  dirty={dirty}
                  onClose={() => setSelectedId(null)}
                >
                  <TriggerFields
                    type={state.trigger_type}
                    config={state.trigger_config}
                    onTypeChange={(tVal) => patchTop("trigger_type", tVal)}
                    onConfigChange={(c) => patchTop("trigger_config", c)}
                    t={t}
                  />
                </SettingsPanel>
              ) : selected ? (
                <SettingsPanel
                  key={selected.step.cid}
                  step={selected.label}
                  title={t(`steps.${STEP_META[selected.step.step_type].label}`)}
                  code={selected.step.step_type}
                  issues={issuesOf(issues, selected.issuePath)}
                  dirty={dirty}
                  onClose={() => setSelectedId(null)}
                  actions={
                    <>
                      <Button
                        variant="outline"
                        size="icon"
                        disabled={selected.index === 0}
                        aria-label={t("moveUp")}
                        title={t("moveUp")}
                        onClick={() => moveStepAt(selected.path, -1)}
                      >
                        <ArrowUp className="size-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        disabled={selected.index === selected.total - 1}
                        aria-label={t("moveDown")}
                        title={t("moveDown")}
                        onClick={() => moveStepAt(selected.path, 1)}
                      >
                        <ArrowDown className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => {
                          deleteStepAt(selected.path)
                          setSelectedId(null)
                        }}
                        className="text-status-critical-text hover:bg-status-critical-bg hover:text-status-critical-text"
                      >
                        <Trash2 className="size-4" />
                        {t("delete")}
                      </Button>
                    </>
                  }
                >
                  <StepEditor step={selected.step} onChange={(next) => updateStep(selected.path, () => next)} />
                </SettingsPanel>
              ) : null}
            </div>
          </TriggerConfigContext.Provider>
        </TriggerTypeContext.Provider>
      </ResourcesProvider>
    </div>
  )
}

const TRIGGER_ID = "trigger"
const MIN_ZOOM = 0.4

/** Where a step sits: its address, its number ("3", "4a") and its path in the validator's issues. */
interface StepPlace {
  step: BuilderStep
  path: StepPath
  index: number
  total: number
  label: string
  issuePath: string
}

/** Every step by client id. The trigger is step 1, so the root list starts at 2. */
function indexSteps(steps: BuilderStep[]): Map<string, StepPlace> {
  const out = new Map<string, StepPlace>()
  const walk = (list: BuilderStep[], base: StepPath, scope: ParentScope, first: number, letters: string, prefix: string) => {
    list.forEach((step, index) => {
      const path = childPath(base, scope, index)
      const issuePath = `${prefix}steps[${index}]`
      out.set(step.cid, { step, path, index, total: list.length, label: `${first + index}${letters}`, issuePath })
      for (const branch of ["yes", "no"] as const) {
        walk(
          step.branches?.[branch] ?? [],
          path,
          { kind: "branch", parentCid: step.cid, branch },
          first + index + 1,
          letters + (branch === "yes" ? "a" : "b"),
          `${issuePath}.${branch}.`,
        )
      }
    })
  }
  walk(steps, [], { kind: "root" }, 2, "", "")
  return out
}

/** The issues of one step, without those of the steps in its branches. */
function issuesOf(issues: ValidationIssue[], path: string): ValidationIssue[] {
  return issues.filter(
    (i) => i.path === path || (i.path.startsWith(`${path}.`) && !i.path.slice(path.length).includes("steps[")),
  )
}

// ------------------------------------------------------------
// Settings panel — docked beside the canvas while a step is selected.
// ------------------------------------------------------------

function SettingsPanel({
  step,
  title,
  code,
  issues,
  dirty,
  actions,
  onClose,
  children,
}: {
  step: string
  title: string
  code: string
  issues: ValidationIssue[]
  dirty: boolean
  actions?: ReactNode
  onClose: () => void
  children: ReactNode
}) {
  const t = useTranslations("Flows.builder")
  return (
    <aside aria-label={title} className={PANEL_CLASS}>
      <header className="flex items-start gap-2 border-b border-border px-6 pt-6 pb-4">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">{t("stepLabel", { step })}</p>
          <h2 className="mt-1 text-xl font-semibold text-foreground">{title}</h2>
          <code className="mt-2 inline-block max-w-full truncate rounded-md bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
            {code}
          </code>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label={t("closePanel")}>
          <X className="size-4.5" />
        </Button>
      </header>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
        {children}
        {issues.length > 0 ? (
          <ul className="space-y-1.5">
            {issues.map((issue) => (
              <li key={issue.path + issue.message} className="flex items-start gap-2 text-xs text-status-critical-text">
                <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                {issue.message}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <footer className="flex min-h-17 shrink-0 items-center gap-2 border-t border-border px-6 py-3.5">
        <p role="status" className="flex-1 text-2sm text-muted-foreground">
          {dirty ? t("unsaved") : t("saved")}
        </p>
        {actions}
      </footer>
    </aside>
  )
}

// ------------------------------------------------------------
// Trigger settings
// ------------------------------------------------------------

function TriggerFields({
  type,
  config,
  onTypeChange,
  onConfigChange,
  t,
}: {
  type: AutomationTriggerType
  config: Record<string, unknown>
  onTypeChange: (t: AutomationTriggerType) => void
  onConfigChange: (c: Record<string, unknown>) => void
  t: ReturnType<typeof useTranslations>
}) {
  return (
    <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-2sm font-medium text-foreground">
                {t("triggerType")}
              </label>
              <select
                value={type}
                onChange={(e) => onTypeChange(e.target.value as AutomationTriggerType)}
                className="w-full h-(--control-h) rounded-lg border border-input bg-card px-3 text-sm text-foreground"
              >
                {TRIGGER_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {t(`triggers.${o.value}.label`)}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-muted-foreground">
                {t(`triggers.${type}.hint`)}
              </p>
            </div>
            {type === "keyword_match" && (
              <KeywordMatchConfig
                config={config as unknown as KeywordMatchTriggerConfig}
                onChange={onConfigChange}
                t={t}
              />
            )}
            {type === "interactive_reply" && (
              <InteractiveReplyConfig config={config} onChange={onConfigChange} t={t} />
            )}
            {type === "meta_lead_received" && (
              <LeadTriggerConfig config={config} onChange={onConfigChange} />
            )}
            {type === "form_submitted" && (
              <FormTriggerConfig config={config} onChange={onConfigChange} />
            )}
            {type === "tag_added" && (
              <div>
                <label className="mb-1.5 block text-2sm font-medium text-foreground">
                  {t("config.tagLabel")}
                </label>
                <TagSelect
                  value={(config.tag_id as string) ?? ""}
                  onChange={(v) => onConfigChange({ ...config, tag_id: v })}
                  t={t}
                />
              </div>
            )}
            {type === "time_based" && (
              <div>
                <label className="mb-1.5 block text-2sm font-medium text-foreground">
                  {t("schedule")}
                </label>
                <Input
                  placeholder={t("schedulePlaceholder")}
                  value={(config.schedule as string) ?? ""}
                  onChange={(e) =>
                    onConfigChange({ ...config, schedule: e.target.value })
                  }
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("scheduleHint")}
                </p>
              </div>
            )}
    </div>
  )
}

function KeywordMatchConfig({
  config,
  onChange,
  t,
}: {
  config: KeywordMatchTriggerConfig
  onChange: (c: Record<string, unknown>) => void
  t: ReturnType<typeof useTranslations>
}) {
  const keywords = config?.keywords ?? []
  // Keep a local draft string so the comma and trailing space aren't
  // stripped on every keystroke (which made multi-word, comma-separated
  // entry like "SEO, search engine optimization" impossible to type).
  // We only parse into the keywords array on blur, then re-display the
  // cleaned, rejoined form. Seeded once on mount; this component remounts
  // when the trigger type changes, so the seed stays in sync.
  const [draft, setDraft] = useState(keywords.join(", "))

  // Persist the default the <select> displays. The dropdown falls back to
  // "contains" for display, but leaving it untouched would otherwise omit
  // match_type from the saved config — and activation validation then
  // rejected it (trigger.match_type). Seed once on mount; the component
  // remounts when the trigger type changes, matching the keywords draft.
  useEffect(() => {
    if (config?.match_type == null) {
      onChange({ ...config, match_type: "contains" })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function commit() {
    const parsed = draft
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
    setDraft(parsed.join(", "))
    onChange({ ...config, keywords: parsed })
  }

  return (
    <div className="space-y-2">
      <div>
        <label className="mb-1.5 block text-2sm font-medium text-foreground">
          {t("keywords")}
        </label>
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              commit()
            }
          }}
          placeholder={t("keywordsHint")}
        />
      </div>
      <div>
        <label className="mb-1.5 block text-2sm font-medium text-foreground">
          {t("config.matchType")}
        </label>
        <select
          value={config?.match_type ?? "contains"}
          onChange={(e) =>
            onChange({
              ...config,
              match_type: e.target.value as "exact" | "contains" | "word",
            })
          }
          className="w-full h-(--control-h) rounded-lg border border-input bg-card px-3 text-sm text-foreground"
        >
          <option value="contains">{t("config.matchContains")}</option>
          <option value="word">{t("config.matchWord")}</option>
          <option value="exact">{t("config.matchExact")}</option>
        </select>
        {/* Only worth explaining for `word` — "contains" and "exact" read
            for themselves, and this is the one that changes which messages
            fire an automation in a way that isn't obvious. */}
        {config?.match_type === "word" && (
          <p className="mt-1 text-xs text-muted-foreground">
            {t("config.matchWordHint")}
          </p>
        )}
      </div>
    </div>
  )
}

function InteractiveReplyConfig({
  config,
  onChange,
  t,
}: {
  config: Record<string, unknown>
  onChange: (c: Record<string, unknown>) => void
  t: ReturnType<typeof useTranslations>
}) {
  const ids = (config?.reply_ids as string[] | undefined) ?? []
  // Same local-draft-then-commit pattern as KeywordMatchConfig so
  // commas + spaces survive keystrokes.
  const [draft, setDraft] = useState(ids.join(", "))

  function commit() {
    const parsed = draft
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
    setDraft(parsed.join(", "))
    onChange({ ...config, reply_ids: parsed })
  }

  return (
    <div>
      <label className="mb-1.5 block text-2sm font-medium text-foreground">
        {t("replyIds")}
      </label>
      <Input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault()
            commit()
          }
        }}
        placeholder={t("replyIdsHint")}
        className="font-mono"
      />
      <p className="mt-1 text-xs text-muted-foreground">{t("replyIdsHelp")}</p>
    </div>
  )
}

// ------------------------------------------------------------
// Step list + card + connectors
// ------------------------------------------------------------

interface StepListProps {
  steps: BuilderStep[]
  /** Which bucket this list reads and writes. */
  scope: ParentScope
  nodes: Map<string, StepPlace>
  issues: ValidationIssue[]
  selectedId: string | null
  onSelect: (cid: string) => void
  onDelete: (cid: string) => void
  addStepAt: (parent: ParentScope, index: number, type: AutomationStepType) => void
}

function StepIcon({ icon: Icon }: { icon: typeof Zap }) {
  return (
    <span className="flex size-9.5 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
      <Icon className="size-[19px]" />
    </span>
  )
}

/**
 * Steps from top to bottom with a "+" on every connector. A condition ends
 * its list's connector: it goes on in its two branches instead.
 */
function StepList({ steps, scope, ...rest }: StepListProps) {
  const t = useTranslations("Automations.builder")
  const { nodes, issues, selectedId, onSelect, onDelete, addStepAt } = rest
  return (
    <div className="flex flex-col items-center">
      <AddButton last={steps.length === 0} onPick={(type) => addStepAt(scope, 0, type)} />
      {steps.map((step, index) => {
        const place = nodes.get(step.cid)
        const meta = STEP_META[step.step_type]
        const own = place ? issuesOf(issues, place.issuePath) : []
        return (
          <Fragment key={step.cid}>
            <div className="group/step relative">
              <button
                type="button"
                aria-pressed={selectedId === step.cid}
                title={previewFor(step, t) || undefined}
                onClick={() => onSelect(step.cid)}
                className={stepCardClass(selectedId === step.cid)}
              >
                <StepCardBody
                  icon={<StepIcon icon={meta.icon} />}
                  title={t("numbered", { step: place?.label ?? "", name: t(`steps.${meta.label}`) })}
                  code={step.step_type}
                  problem={own.length > 0 ? "error" : null}
                />
              </button>
              <button
                type="button"
                aria-label={t("deleteStep")}
                title={t("deleteStep")}
                onClick={(e) => {
                  e.stopPropagation()
                  onDelete(step.cid)
                }}
                className={cn(
                  "absolute -top-2.5 -right-2.5 grid size-7 place-items-center rounded-full border border-border bg-card text-muted-foreground shadow-card transition",
                  "hover:border-status-critical-text hover:bg-status-critical-bg hover:text-status-critical-text",
                  "focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  selectedId === step.cid ? "opacity-100" : "opacity-100 md:opacity-0 md:group-hover/step:opacity-100",
                )}
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
            {step.step_type === "condition" ? (
              <ConditionBranches step={step} {...rest} />
            ) : (
              <AddButton last={index === steps.length - 1} onPick={(type) => addStepAt(scope, index + 1, type)} />
            )}
          </Fragment>
        )
      })}
    </div>
  )
}

const LINE = "border-[color-mix(in_oklab,var(--muted-foreground)_55%,var(--border))]"

function ConditionBranches({ step, ...rest }: { step: BuilderStep } & Omit<StepListProps, "steps" | "scope">) {
  const t = useTranslations("Flows.builder")
  return (
    <>
      <div className={cn("h-5 border-l-[1.5px]", LINE)} aria-hidden />
      {/* Equal columns, so the connector above meets them in the middle. */}
      <div className="grid grid-cols-2">
        {(["yes", "no"] as const).map((branch) => (
          <div key={branch} className="flex flex-col items-center px-4">
            <div className="relative -mx-4 h-5 self-stretch" aria-hidden>
              <span
                className={cn(
                  "absolute inset-y-0 w-1/2 border-t-[1.5px]",
                  LINE,
                  branch === "yes" ? "right-0 rounded-tl-xl border-l-[1.5px]" : "left-0 rounded-tr-xl border-r-[1.5px]",
                )}
              />
            </div>
            <span className={cn(BRANCH_PILL, branch === "yes" ? BRANCH_TONES.yes : BRANCH_TONES.else)}>
              {t(branch === "yes" ? "branchYes" : "branchElse")}
            </span>
            <StepList
              {...rest}
              steps={step.branches?.[branch] ?? []}
              scope={{ kind: "branch", parentCid: step.cid, branch }}
            />
          </div>
        ))}
      </div>
    </>
  )
}

function AddButton({ last, onPick }: { last: boolean; onPick: (t: AutomationStepType) => void }) {
  const t = useTranslations("Automations.builder")
  return (
    <div className="flex flex-col items-center">
      <div className={cn("h-5 border-l-[1.5px]", LINE)} aria-hidden />
      <DropdownMenu>
        <DropdownMenuTrigger className={INSERT_BUTTON} aria-label={t("addStep")} title={t("addStep")}>
          <Plus className="size-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-80 min-w-60 overflow-y-auto">
          {ADDABLE_STEPS.map((tp) => {
            const Icon = STEP_META[tp].icon
            return (
              <DropdownMenuItem key={tp} onClick={() => onPick(tp)}>
                <Icon className="size-4" />
                {t(`steps.${STEP_META[tp].label}`)}
              </DropdownMenuItem>
            )
          })}
        </DropdownMenuContent>
      </DropdownMenu>
      {last ? null : <div className={cn("h-5 border-l-[1.5px]", LINE)} aria-hidden />}
    </div>
  )
}

// ------------------------------------------------------------
// Per-step config editor
// ------------------------------------------------------------

function ConditionEditor({
  step,
  onChange,
}: {
  step: BuilderStep
  onChange: (s: BuilderStep) => void
}) {
  const t = useTranslations("Automations.builder")
  const cfg = step.step_config
  const set = (patch: Record<string, unknown>) =>
    onChange({ ...step, step_config: editConditionConfig(cfg, patch, browserTimeZone()) })
  const subject = (cfg.subject as string) ?? "tag_presence"
  const timezone = (cfg.timezone as string | undefined) ?? LEGACY_CONDITION_TIMEZONE

  return (
    <>
      <FieldBlock label={t("config.subjectLabel")}>
        <select
          value={subject}
          onChange={(e) => set({ subject: e.target.value })}
          className="w-full h-(--control-h) rounded-lg border border-input bg-card px-3 text-sm text-foreground"
        >
          <option value="tag_presence">{t("config.subjects.tag_presence")}</option>
          <option value="contact_field">{t("config.subjects.contact_field")}</option>
          <option value="message_content">{t("config.subjects.message_content")}</option>
          <option value="time_of_day">{t("config.subjects.time_of_day")}</option>
          <option value="lead_replied">{t("config.subjects.lead_replied")}</option>
        </select>
      </FieldBlock>
      {subject === "lead_replied" && (
        <p className="mb-2 text-xs text-muted-foreground">{t("config.leadRepliedHint")}</p>
      )}
      {subject !== "message_content" && subject !== "lead_replied" && (
        <FieldBlock label={t("config.operandLabel")}>
          <Input
            placeholder={
              subject === "time_of_day"
                ? t("config.placeholderTime")
                : subject === "contact_field"
                ? t("config.placeholderContact")
                : subject === "tag_presence"
                ? t("config.placeholderTag")
                : ""
            }
            value={(cfg.operand as string) ?? ""}
            onChange={(e) => set({ operand: e.target.value })}
          />
        </FieldBlock>
      )}
      {subject === "time_of_day" && (
        <FieldBlock label={t("config.timezoneLabel")}>
          <Select value={timezone} onValueChange={(v) => v && set({ timezone: v })}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-h-72">
              {listTimeZones(timezone).map((zone) => (
                <SelectItem key={zone} value={zone}>
                  {zone}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FieldBlock>
      )}
      {(subject === "contact_field" || subject === "message_content") && (
        <FieldBlock label={t("config.valueLabel")}>
          <Input
            value={(cfg.value as string) ?? ""}
            onChange={(e) => set({ value: e.target.value })}
          />
        </FieldBlock>
      )}
    </>
  )
}


function StepEditor({
  step,
  onChange,
}: {
  step: BuilderStep
  onChange: (s: BuilderStep) => void
}) {
  const t = useTranslations("Automations.builder")
  const cfg = step.step_config
  const set = (patch: Record<string, unknown>) =>
    onChange({ ...step, step_config: { ...cfg, ...patch } })

  switch (step.step_type) {
    case "send_message":
      return (
        <FieldBlock label={t("config.messageText")}>
          <Textarea
            value={(cfg.text as string) ?? ""}
            onChange={(e) => set({ text: e.target.value })}
            placeholder={t("config.placeholderMessageText")}
            className="min-h-24"
          />
        </FieldBlock>
      )
    case "send_buttons":
    case "send_list":
      // The whole step_config IS the interactive payload; the shared
      // builder edits it in place (and enforces Meta's limits + preview).
      // `wait_for_reply` rides on the step_config beside the payload. The
      // composer rebuilds the payload from scratch when switching between
      // buttons and list, so re-attach it on every change.
      return (
        <>
          <InteractiveBuilder
            value={asInteractive(cfg)}
            onChange={(payload) =>
              onChange({
                ...step,
                step_config: {
                  ...toStepConfig(payload),
                  ...(cfg.wait_for_reply ? { wait_for_reply: true } : {}),
                },
              })
            }
          />
          <label className="flex items-start gap-2 text-xs text-foreground">
            <input
              type="checkbox"
              checked={cfg.wait_for_reply === true}
              onChange={(e) => set({ wait_for_reply: e.target.checked })}
              className="mt-0.5 size-4 accent-primary"
            />
            <span>
              {t("config.waitForReply")}
              <span className="block text-muted-foreground">
                {t("config.waitForReplyHint")}
              </span>
            </span>
          </label>
        </>
      )
    case "send_template":
      return (
        <SendTemplateFields
          templateName={(cfg.template_name as string) ?? ""}
          language={(cfg.language as string) ?? ""}
          onChange={(patch) => set(patch)}
          config={cfg}
          onPatch={set}
          t={t}
        />
      )
    case "add_tag":
    case "remove_tag":
      return (
        <FieldBlock label={t("config.tagLabel")}>
          <TagSelect
            value={(cfg.tag_id as string) ?? ""}
            onChange={(v) => set({ tag_id: v })}
            t={t}
          />
        </FieldBlock>
      )
    case "assign_conversation":
    case "assign_owner":
      return (
        <>
          <FieldBlock label={t("config.modeLabel")}>
            <select
              value={(cfg.mode as string) ?? "round_robin"}
              onChange={(e) => set({ mode: e.target.value })}
              className="w-full h-(--control-h) rounded-lg border border-input bg-card px-3 text-sm text-foreground"
            >
              <option value="round_robin">{t("config.modes.round_robin")}</option>
              <option value="specific">{t("config.modes.specific")}</option>
            </select>
          </FieldBlock>
          {cfg.mode !== "specific" && (
            <p className="text-xs text-muted-foreground">{t("config.roundRobinHint")}</p>
          )}
          {cfg.mode === "specific" && (
            <FieldBlock label={t("config.agentLabel")}>
              <AgentSelect
                value={(cfg.agent_id as string) ?? ""}
                onChange={(v) => set({ agent_id: v })}
                t={t}
              />
            </FieldBlock>
          )}
        </>
      )
    case "update_contact_field":
      return (
        <>
          <FieldBlock label={t("config.fieldLabel")}>
            <ContactFieldSelect
              value={(cfg.field as string) ?? "name"}
              onChange={(v) => set({ field: v })}
              t={t}
            />
          </FieldBlock>
          <FieldBlock label={t("config.valueLabel")}>
            <Input
              value={(cfg.value as string) ?? ""}
              onChange={(e) => set({ value: e.target.value })}
              placeholder={t.raw("config.placeholderValue")}
            />
          </FieldBlock>
        </>
      )
    case "create_deal":
      return (
        <>
          <DealPipelineFields
            pipelineId={(cfg.pipeline_id as string) ?? ""}
            stageId={(cfg.stage_id as string) ?? ""}
            onChange={(patch) => set(patch)}
            t={t}
          />
          <FieldBlock label={t("config.titleLabel")}>
            <Input
              value={(cfg.title as string) ?? ""}
              onChange={(e) => set({ title: e.target.value })}
            />
          </FieldBlock>
          <FieldBlock label={t("config.valueLabel")}>
            <Input
              type="number"
              value={(cfg.value as number) ?? 0}
              onChange={(e) => set({ value: Number(e.target.value) })}
            />
          </FieldBlock>
        </>
      )
    case "wait":
      return (
        <div className="grid grid-cols-2 gap-2">
          <FieldBlock label={t("config.amountLabel")}>
            <Input
              type="number"
              min={1}
              value={(cfg.amount as number) ?? 1}
              onChange={(e) => set({ amount: Math.max(1, Number(e.target.value)) })}
            />
          </FieldBlock>
          <FieldBlock label={t("config.unitLabel")}>
            <select
              value={(cfg.unit as string) ?? "hours"}
              onChange={(e) => set({ unit: e.target.value })}
              className="w-full h-(--control-h) rounded-lg border border-input bg-card px-3 text-sm text-foreground"
            >
              <option value="minutes">{t("config.units.minutes")}</option>
              <option value="hours">{t("config.units.hours")}</option>
              <option value="days">{t("config.units.days")}</option>
            </select>
          </FieldBlock>
        </div>
      )
    case "condition":
      return <ConditionEditor step={step} onChange={onChange} />
    case "send_webhook":
      return (
        <>
          <FieldBlock label={t("config.urlLabel")}>
            <Input
              value={(cfg.url as string) ?? ""}
              onChange={(e) => set({ url: e.target.value })}
            />
          </FieldBlock>
          <FieldBlock label={t("config.bodyTemplateLabel")}>
            <Textarea
              value={(cfg.body_template as string) ?? ""}
              onChange={(e) => set({ body_template: e.target.value })}
              className="min-h-20 font-mono text-xs"
            />
          </FieldBlock>
        </>
      )
    case "close_conversation":
      return (
        <p className="text-xs text-muted-foreground">
          {t("config.closeConversationHint", { defaultValue: "Sets the conversation status to \"closed\". No configuration needed." })}
        </p>
      )
    default:
      return null
  }
}

function FieldBlock({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="mb-2 last:mb-0">
      <label className="mb-1.5 block text-2sm font-medium text-foreground">{label}</label>
      {children}
    </div>
  )
}

function previewFor(
  step: BuilderStep,
  t: ReturnType<typeof useTranslations>,
): string {
  switch (step.step_type) {
    case "send_message":
      return (step.step_config.text as string) || t("preview.noText")
    case "send_buttons":
    case "send_list": {
      const preview =
        interactivePayloadPreviewText(asInteractive(step.step_config)) || t("preview.noBody")
      return step.step_config.wait_for_reply
        ? t("preview.withWaitForReply", { preview })
        : preview
    }
    case "send_template":
      return (step.step_config.template_name as string) || t("preview.pickTemplate")
    case "wait": {
      const unit = (step.step_config.unit as string | undefined) ?? ""
      const unitLabel =
        unit === "minutes" || unit === "hours" || unit === "days"
          ? t(`preview.units.${unit}`)
          : unit
      return t("preview.wait", {
        amount: String(step.step_config.amount ?? "?"),
        unit: unitLabel,
      })
    }
    case "condition": {
      const subject = String(step.step_config.subject ?? "?")
      const key = `config.subjects.${subject}`
      return t("preview.when", { subject: t.has(key) ? t(key) : subject })
    }
    case "send_webhook":
      return (step.step_config.url as string) || t("preview.noUrl")
    default:
      return ""
  }
}

// ------------------------------------------------------------
// Serialize builder tree → API payload (flattened shape)
// ------------------------------------------------------------

interface ApiStep {
  id?: string
  step_type: string
  step_config: Record<string, unknown>
  branches?: { yes?: ApiStep[]; no?: ApiStep[] }
}

export function toApiSteps(steps: BuilderStep[]): ApiStep[] {
  return steps.map((s) => ({
    ...(s.id ? { id: s.id } : {}),
    step_type: s.step_type,
    step_config: s.step_config,
    branches: s.branches
      ? { yes: toApiSteps(s.branches.yes), no: toApiSteps(s.branches.no) }
      : undefined,
  }))
}

/**
 * Convert server-returned step tree (from loadStepsTree) into the
 * builder-local shape with client ids.
 */
export interface ServerStepNode {
  id: string
  step_type: string
  step_config: Record<string, unknown>
  branches: { yes: ServerStepNode[]; no: ServerStepNode[] }
}

export function fromServerSteps(nodes: ServerStepNode[]): BuilderStep[] {
  return nodes.map((n) => ({
    cid: cid(),
    id: n.id,
    step_type: n.step_type as AutomationStepType,
    step_config: n.step_config ?? {},
    branches:
      n.step_type === "condition"
        ? {
            yes: fromServerSteps(n.branches?.yes ?? []),
            no: fromServerSteps(n.branches?.no ?? []),
          }
        : undefined,
  }))
}
