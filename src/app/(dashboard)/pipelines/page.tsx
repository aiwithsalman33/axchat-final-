"use client";

import { Suspense, useState, useEffect, useRef, useCallback, useMemo } from "react";
import { UrlIntent } from "@/components/layout/url-intent";
import { createClient } from "@/lib/data/client";
import { getCurrentUser } from "@/lib/auth/client";
import type { Pipeline, PipelineStage, Deal } from "@/types";
import { PipelineBoard } from "@/components/pipelines/pipeline-board";
import { DealsList } from "@/components/pipelines/deals-list";
import { PipelineSettings } from "@/components/pipelines/pipeline-settings";
import { DealForm } from "@/components/pipelines/deal-form";
import { DealsAnalytics } from "@/components/pipelines/deals-analytics";
import { PipelineKpis } from "@/components/pipelines/pipeline-analytics";
import { DealFormTitlesContext } from "@/components/pipelines/deal-card";
import { ExportDealsDialog } from "@/components/pipelines/export-deals-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChevronDown, Download, FileInput, Filter, GitBranch, Loader2, Plus, Search, Settings } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/ui/empty-state";
import {
  applyDrop,
  optimisticDeal,
  type DealsDb,
  type DropAction,
} from "@/lib/pipelines/board-drop";
import { toast } from "sonner";
import { useCan } from "@/hooks/use-can";
import { useAuth } from "@/hooks/use-auth";
import { GatedButton } from "@/components/ui/gated-button";
import { useTranslations } from "next-intl";
import { createPipelineWithStages, type CreatedPipeline } from "@/lib/pipelines/create-pipeline";
import { dealSource, type DealSourceFilter } from "@/lib/pipelines/deal-source";
import { DEALS_VIEWS, readDealsView, saveDealsView, type DealsView } from "@/lib/pipelines/deals-view";

// Pipeline creation is admin-class (settings-tier write under
// the new RLS); deal creation is operational and only requires
// agent+. The two CTAs gate on different `useCan` capabilities,
// not on different copy.

// Spec-defined seed — name and color per the product spec. Names are
// message keys under `Pipelines.page.defaultStages` so the seeded
// stages come out in the UI language.

/** How many form leads have no deal yet; null when it couldn't be read (only the import button needs it). */
async function fetchPendingFormLeads(): Promise<number | null> {
  try {
    const res = await fetch("/api/deals/form-leads", { cache: "no-store" });
    if (!res.ok) return null;
    const body = (await res.json()) as { pending?: number };
    return body.pending ?? 0;
  } catch {
    return null;
  }
}

/**
 * POST /api/deals/form-leads. Outside the component: the React Compiler
 * doesn't handle a throw inside try/catch.
 */
async function requestFormLeadsImport(
  pipelineId: string,
): Promise<{ ok: true; created: number; more: boolean } | { ok: false; error: string }> {
  try {
    const res = await fetch("/api/deals/form-leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pipelineId }),
    });
    const body = (await res.json().catch(() => ({}))) as { created?: number; more?: boolean; error?: string };
    if (!res.ok) return { ok: false, error: body.error ?? "" };
    return { ok: true, created: body.created ?? 0, more: Boolean(body.more) };
  } catch {
    return { ok: false, error: "" };
  }
}

export default function PipelinesPage() {
  const t = useTranslations("Pipelines.page");
  const tForm = useTranslations("Pipelines.form");
  const tGate = useTranslations("GatedButton");
  const db = createClient();
  const canEditSettings = useCan("edit-settings");
  const canCreateDeals = useCan("send-messages");
  const { accountId } = useAuth();

  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [selectedPipelineId, setSelectedPipelineId] = useState<string>("");
  const [stages, setStages] = useState<PipelineStage[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [loading, setLoading] = useState(true);
  // A deal to open once its pipeline's deals are loaded (?deal=<id>
  // from the command palette).
  const [pendingDealId, setPendingDealId] = useState<string | null>(null);

  // Dialog / sheet state
  const [newPipelineOpen, setNewPipelineOpen] = useState(false);
  const [newPipelineName, setNewPipelineName] = useState("");
  const [creating, setCreating] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Deal form state is lifted here so both the top-bar "Add Deal" and
  // the per-column "+" trigger the same Sheet.
  const [dealFormOpen, setDealFormOpen] = useState(false);
  const [editingDeal, setEditingDeal] = useState<Deal | null>(null);
  const [defaultStageId, setDefaultStageId] = useState<string>("");

  // Form leads: the website forms (for the badge and the filter), the
  // board's filters, and how many form leads have no deal yet.
  const [forms, setForms] = useState<{ id: string; title: string }[]>([]);
  const [sourceFilter, setSourceFilter] = useState<"all" | DealSourceFilter>("all");
  const [formFilter, setFormFilter] = useState("");
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  // Board or list, remembered in this browser. The first render is always
  // the loading skeleton, so reading it here can't mismatch on hydration.
  const [view, setView] = useState<DealsView>(readDealsView);
  const [pendingFormLeads, setPendingFormLeads] = useState(0);
  const [importing, setImporting] = useState(false);

  // Guard against double-seeding (React StrictMode double-effect in dev).
  const seedAttempted = useRef(false);

  const loadPipelines = useCallback(async () => {
    const { data, error } = await db
      .from("pipelines")
      .select("*")
      .order("created_at");
    if (error) {
      console.error("Failed to load pipelines:", error.message);
      return [];
    }
    return data ?? [];
  }, [db]);

  const loadStages = useCallback(
    async (pipelineId: string) => {
      const { data } = await db
        .from("pipeline_stages")
        .select("*")
        .eq("pipeline_id", pipelineId)
        .order("position");
      return data ?? [];
    },
    [db],
  );

  const loadDeals = useCallback(
    async (pipelineId: string) => {
      const { data } = await db
        .from("deals")
        .select("*, contact:contacts(*), assignee:profiles!deals_assigned_to_fkey(*)")
        .eq("pipeline_id", pipelineId)
        .order("created_at", { ascending: false });
      return (data ?? []) as Deal[];
    },
    [db],
  );

  const seedDefaultPipeline = useCallback(async (): Promise<CreatedPipeline | null> => {
    const {
      data: { user },
    } = await getCurrentUser();
    if (!user) return null;
    // pipelines.account_id is NOT NULL post-017 with no DB default.
    if (!accountId) return null;

    return createPipelineWithStages(db, {
      name: t("defaultPipelineName"),
      userId: user.id,
      accountId,
      stageName: (key) => t(`defaultStages.${key}`),
    }).catch((err: unknown) => {
      console.error("Failed to seed pipeline:", err instanceof Error ? err.message : err);
      return null;
    });
  }, [db, accountId, t]);

  // Initial load + seed-if-empty
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      let list = await loadPipelines();

      if (list.length === 0 && accountId && !seedAttempted.current) {
        seedAttempted.current = true;
        const seeded = await seedDefaultPipeline();
        if (seeded) list = await loadPipelines();
      }

      if (cancelled) return;
      setPipelines(list);
      if (list.length > 0) {
        setSelectedPipelineId((prev) =>
          prev && list.some((p) => p.id === prev) ? prev : list[0].id,
        );
      } else {
        setSelectedPipelineId("");
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadPipelines, seedDefaultPipeline, accountId]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/forms", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { forms?: { id: string; title: string }[] } | null) => {
        if (!cancelled && body?.forms) setForms(body.forms.map((f) => ({ id: f.id, title: f.title })));
      })
      .catch(() => {
        // The badge falls back to "Website form"; the filter just lists no forms.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadPendingFormLeads = useCallback(async () => {
    const n = await fetchPendingFormLeads();
    if (n !== null) setPendingFormLeads(n);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchPendingFormLeads().then((n) => {
      if (!cancelled && n !== null) setPendingFormLeads(n);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load stages + deals whenever selected pipeline changes.
  // Clearing on no-selection is a legitimate sync with URL/prop
  // state; the load completion uses async setters inside promise
  // callbacks (not synchronous in the effect body).
  useEffect(() => {
    if (!selectedPipelineId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStages([]);
      setDeals([]);
      return;
    }
    let cancelled = false;
    (async () => {
      const [s, d] = await Promise.all([
        loadStages(selectedPipelineId),
        loadDeals(selectedPipelineId),
      ]);
      if (cancelled) return;
      setStages(s);
      setDeals(d);
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedPipelineId, loadStages, loadDeals]);

  const refreshPipelines = useCallback(async () => {
    const list = await loadPipelines();
    setPipelines(list);
    if (list.length === 0) setSelectedPipelineId("");
    else if (!list.some((p) => p.id === selectedPipelineId))
      setSelectedPipelineId(list[0].id);
  }, [loadPipelines, selectedPipelineId]);

  const refreshStages = useCallback(async () => {
    if (!selectedPipelineId) return;
    setStages(await loadStages(selectedPipelineId));
  }, [loadStages, selectedPipelineId]);

  const refreshDeals = useCallback(async () => {
    if (!selectedPipelineId) return;
    setDeals(await loadDeals(selectedPipelineId));
  }, [loadDeals, selectedPipelineId]);

  // A drop on the board: move between stages, mark won/lost on the end
  // column, or reopen a closed deal onto a stage. Optimistic, rolled
  // back by a refetch on failure. The updates are the ones the board
  // and the deal drawer already ran (lib/pipelines/board-drop.ts).
  const handleDrop = useCallback(
    async (action: DropAction) => {
      setDeals((prev) => prev.map((d) => (d.id === action.dealId ? optimisticDeal(d, action) : d)));
      const ok = await applyDrop(db as unknown as DealsDb, action);
      if (!ok) {
        toast.error(action.kind === "move" ? t("toastFailedMoveDeal") : tForm("toastFailedStatus"));
        refreshDeals();
        return;
      }
      if (action.kind === "status") {
        toast.success(action.status === "won" ? tForm("toastMarkedWon") : tForm("toastMarkedLost"));
      } else if (action.kind === "reopen") {
        toast.success(tForm("toastReopened"));
      }
      // Pick up closed_at from the deals trigger.
      if (action.kind !== "move") refreshDeals();
    },
    [db, refreshDeals, t, tForm],
  );

  // Open a deal for every form lead that has none, in this pipeline's
  // first stage (/api/deals/form-leads).
  async function importFormLeads() {
    if (!selectedPipelineId) return;
    setImporting(true);
    const r = await requestFormLeadsImport(selectedPipelineId);
    if (r.ok) {
      toast.success(t("formLeads.imported", { count: r.created }));
      if (r.more) toast.info(t("formLeads.more"));
      await Promise.all([refreshDeals(), loadPendingFormLeads()]);
    } else {
      toast.error(r.error || t("formLeads.importFailed"));
    }
    setImporting(false);
  }

  const formTitles = useMemo(() => new Map(forms.map((f) => [f.id, f.title])), [forms]);

  // The board's filters: where the deal came from, which form, and a
  // search on the title and the contact.
  const visibleDeals = useMemo(() => {
    const term = search.trim().toLowerCase();
    return deals.filter((d) => {
      if (sourceFilter !== "all" && dealSource(d) !== sourceFilter) return false;
      if ((sourceFilter === "all" || sourceFilter === "form") && formFilter && d.form_id !== formFilter) return false;
      if (!term) return true;
      return [d.title, d.contact?.name, d.contact?.phone, d.contact?.email]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term));
    });
  }, [deals, sourceFilter, formFilter, search]);

  const handleAddDeal = useCallback(
    (stageId?: string) => {
      setEditingDeal(null);
      setDefaultStageId(stageId ?? stages[0]?.id ?? "");
      setDealFormOpen(true);
    },
    [stages],
  );

  const handleEditDeal = useCallback((deal: Deal) => {
    setEditingDeal(deal);
    setDefaultStageId(deal.stage_id);
    setDealFormOpen(true);
  }, []);

  useEffect(() => {
    if (!pendingDealId) return;
    const deal = deals.find((d) => d.id === pendingDealId);
    if (!deal) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPendingDealId(null);
    handleEditDeal(deal);
  }, [pendingDealId, deals, handleEditDeal]);

  async function handleCreatePipeline() {
    const name = newPipelineName.trim();
    if (!name) return;
    setCreating(true);

    const {
      data: { user },
    } = await getCurrentUser();
    if (!user) {
      setCreating(false);
      return;
    }
    // pipelines.account_id is NOT NULL post-017 with no DB default.
    if (!accountId) {
      toast.error(t("toastNotLinkedToAccount"));
      setCreating(false);
      return;
    }

    const pipeline = await createPipelineWithStages(db, {
      name,
      userId: user.id,
      accountId,
      stageName: (key) => t(`defaultStages.${key}`),
    }).catch(() => null);

    if (!pipeline) {
      toast.error(t("toastFailedCreatePipeline"));
      setCreating(false);
      return;
    }

    setNewPipelineName("");
    setNewPipelineOpen(false);
    setSelectedPipelineId(pipeline.id);
    await refreshPipelines();
    setCreating(false);
    toast.success(t("toastPipelineCreated"));
  }

  // Counted on the Filter button, so a hidden filter is never a surprise.
  const formApplies = sourceFilter === "all" || sourceFilter === "form";
  const activeFilters = [sourceFilter !== "all", formApplies && formFilter !== "", search.trim() !== ""].filter(Boolean).length;
  const selectedPipeline = pipelines.find((p) => p.id === selectedPipelineId);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-9 w-64 animate-pulse rounded-lg bg-muted" />
        <div className="flex gap-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-96 w-72 animate-pulse rounded-xl bg-card-2" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Deep links: "+ New → Deal" (?new=1) and search results
          (?pipeline=<id>&deal=<id>). */}
      <Suspense fallback={null}>
        <UrlIntent
          param="new"
          ready={canCreateDeals && !loading && !!selectedPipelineId && stages.length > 0}
          onIntent={() => handleAddDeal()}
        />
        <UrlIntent
          param="deal"
          clear={["pipeline"]}
          ready={!loading}
          onIntent={(dealId, params) => {
            const pid = params.get("pipeline");
            if (pid && pipelines.some((p) => p.id === pid)) setSelectedPipelineId(pid);
            setPendingDealId(dealId);
          }}
        />
      </Suspense>
      <PageHeader
        actions={
          <>
            {pipelines.length > 0 ? (
              <Button
                variant="outline"
                size="lg"
                aria-expanded={filtersOpen}
                aria-controls="deal-filters"
                onClick={() => setFiltersOpen((v) => !v)}
              >
                <Filter aria-hidden />
                {t("filterButton")}
                {activeFilters > 0 ? (
                  <span className="min-w-5 rounded-full bg-primary px-1.5 text-2xs leading-5 font-semibold text-primary-foreground tabular-nums">
                    {activeFilters}
                  </span>
                ) : null}
              </Button>
            ) : null}
            <GatedButton
              size="lg"
              canAct={canCreateDeals}
              gateReason={tGate("reasons.createDeals")}
              disabled={!selectedPipelineId || stages.length === 0}
              onClick={() => handleAddDeal()}
            >
              <Plus aria-hidden />
              {t("newDeal")}
            </GatedButton>
          </>
        }
      />

      {/* Board */}
      {pipelines.length === 0 ? (
        <EmptyState
          icon={GitBranch}
          title={t("noPipelinesYet")}
          description={t("createToStartTracking")}
          action={
            <GatedButton
              canAct={canEditSettings}
              gateReason={tGate("reasons.createPipelines")}
              onClick={() => setNewPipelineOpen(true)}
            >
              <Plus aria-hidden />
              {t("createPipeline")}
            </GatedButton>
          }
        />
      ) : (
        <DealFormTitlesContext.Provider value={formTitles}>
          <div className="flex items-end justify-between gap-4 border-b border-border">
            <Tabs
              value={view}
              onValueChange={(v) => {
                setView(v as DealsView);
                saveDealsView(v as DealsView);
              }}
            >
              <TabsList variant="line" aria-label={t("view.label")} className="gap-7">
                {DEALS_VIEWS.map((v) => (
                  <TabsTrigger key={v} value={v} className="px-2">
                    {t(`view.${v}`)}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            {/* Which pipeline, and everything about pipelines themselves. */}
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" className="mb-1 min-w-0 text-muted-foreground" />}>
                <span className="sr-only">{t("pipelinesLabel")}: </span>
                <span className="truncate">{selectedPipeline?.name}</span>
                <ChevronDown aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuRadioGroup value={selectedPipelineId} onValueChange={(v) => setSelectedPipelineId(String(v))}>
                  {pipelines.map((p) => (
                    <DropdownMenuRadioItem key={p.id} value={p.id}>
                      {p.name}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled={!canEditSettings} onClick={() => setNewPipelineOpen(true)}>
                  <Plus aria-hidden />
                  {t("newPipeline")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setSettingsOpen(true)}>
                  <Settings aria-hidden />
                  {t("stageSettings")}
                </DropdownMenuItem>
                <DropdownMenuItem disabled={!canCreateDeals} onClick={() => setExportOpen(true)}>
                  <Download aria-hidden />
                  {t("export")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {/* Filters (all deals · website forms · Meta leads · other), form
              and search, behind the Filter button. They apply to all views. */}
          {filtersOpen ? (
            <div id="deal-filters" className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3">
              <SegmentedControl
                size="sm"
                aria-label={t("filters.label")}
                value={sourceFilter}
                onValueChange={(v) => setSourceFilter(v as "all" | DealSourceFilter)}
                options={[
                  { value: "all", label: t("filters.all") },
                  { value: "form", label: t("filters.formLeads") },
                  { value: "meta", label: t("filters.metaLeads") },
                  { value: "other", label: t("filters.other") },
                ]}
              />
              {(sourceFilter === "all" || sourceFilter === "form") && forms.length > 0 ? (
                <select
                  aria-label={t("filters.form")}
                  value={formFilter}
                  onChange={(e) => setFormFilter(e.target.value)}
                  className="h-8 max-w-52 min-w-0 rounded-lg border border-input bg-card px-2 text-sm text-foreground outline-none focus-visible:border-ring"
                >
                  <option value="">{t("filters.anyForm")}</option>
                  {forms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.title}
                    </option>
                  ))}
                </select>
              ) : null}
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t("filters.search")}
                  aria-label={t("filters.search")}
                  className="h-8 pl-8"
                />
              </div>
              {activeFilters > 0 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSourceFilter("all");
                    setFormFilter("");
                    setSearch("");
                  }}
                >
                  {t("filters.clear")}
                </Button>
              ) : null}
            </div>
          ) : null}
          {pendingFormLeads > 0 && canCreateDeals ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary-soft-2 bg-primary-soft/60 px-4 py-2.5">
              <p className="text-sm text-foreground">
                {t("formLeads.importHint", { pipeline: selectedPipeline?.name ?? "" })}
              </p>
              <Button
                size="sm"
                disabled={importing || !selectedPipelineId || stages.length === 0}
                onClick={() => void importFormLeads()}
              >
                {importing ? <Loader2 className="animate-spin" aria-hidden /> : <FileInput aria-hidden />}
                {t("formLeads.importButton", { count: pendingFormLeads })}
              </Button>
            </div>
          ) : null}
          {view === "analytics" ? (
            <DealsAnalytics stages={stages} deals={visibleDeals} />
          ) : (
            <>
              <PipelineKpis deals={visibleDeals} />
              {view === "list" ? (
                <DealsList
                  stages={stages}
                  deals={visibleDeals}
                  resetKey={[selectedPipelineId, sourceFilter, formFilter, search].join("|")}
                  canEdit={canCreateDeals}
                  onStageChange={handleDrop}
                  onEditDeal={handleEditDeal}
                />
              ) : (
                <PipelineBoard
                  stages={stages}
                  deals={visibleDeals}
                  onDrop={handleDrop}
                  onAddDeal={handleAddDeal}
                  onEditDeal={handleEditDeal}
                />
              )}
            </>
          )}
        </DealFormTitlesContext.Provider>
      )}

      {/* New Pipeline Dialog */}
      <Dialog open={newPipelineOpen} onOpenChange={setNewPipelineOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("newPipeline")}</DialogTitle>
          </DialogHeader>
          <div className="py-2">
            <Label>{t("pipelineName")}</Label>
            <Input
              value={newPipelineName}
              onChange={(e) => setNewPipelineName(e.target.value)}
              placeholder={t("pipelineNamePlaceholder")}
              className="mt-2"
              onKeyDown={(e) => {
                if (e.key === "Enter") handleCreatePipeline();
              }}
            />
            <p className="mt-2 text-xs text-muted-foreground">
              {t("defaultStagesDesc")}
            </p>
          </div>
          <DialogFooter className="bg-popover/50">
            <Button
              variant="outline"
              onClick={() => setNewPipelineOpen(false)}
            >
              {t("cancel")}
            </Button>
            <Button
              onClick={handleCreatePipeline}
              disabled={creating || !newPipelineName.trim()}
            >
              {creating ? t("creating") : t("createPipelineBtn")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Pipeline Settings */}
      {selectedPipeline && (
        <PipelineSettings
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          pipeline={selectedPipeline}
          stages={stages}
          onPipelinesChanged={refreshPipelines}
          onStagesChanged={refreshStages}
          onCreateNewPipeline={() => {
            setSettingsOpen(false);
            setNewPipelineOpen(true);
          }}
        />
      )}

      <ExportDealsDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        pipelines={pipelines}
        forms={forms}
        defaults={{
          pipelineId: selectedPipelineId,
          source: sourceFilter === "all" ? "" : sourceFilter,
          formId: sourceFilter === "all" || sourceFilter === "form" ? formFilter : "",
          q: search,
        }}
      />

      {/* Deal Form (Sheet) */}
      <DealForm
        open={dealFormOpen}
        onOpenChange={setDealFormOpen}
        deal={editingDeal}
        pipelineId={selectedPipelineId}
        stages={stages}
        defaultStageId={defaultStageId}
        onSaved={refreshDeals}
      />
    </div>
  );
}
