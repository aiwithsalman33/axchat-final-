-- Up Migration
--
-- Leads from every source on the Deals board, in the pipeline each
-- source chooses.
--
-- 1. meta_lead_forms gains the same "Add to Deals" settings website forms
--    have (forms.settings): create_deal, deal_pipeline_id, deal_stage_id.
--    A new Meta lead opens a deal there (src/lib/meta/lead-ingest.ts);
--    an unset or deleted pipeline / stage falls back to the workspace's
--    first pipeline and its first stage. On by default, like website
--    forms.
--
-- 2. deals.lead_source: where the deal's lead came from ('website_form',
--    'meta' for Meta lead ads, 'manual'), for the board's source filter,
--    its badges and the export. Set by a trigger from the lead itself,
--    never from the request, and kept when the lead is later deleted.
--    Existing deals are filled in from their leads.
--
-- SECURITY
--   * meta_lead_forms keeps its grants: members read, only the service
--     role writes (PUT /api/meta/lead-forms checks admin first). A trigger
--     refuses a pipeline of another account, or a stage that isn't in the
--     chosen pipeline, even for the service role.
--   * The lead_source trigger reads only a lead of the deal's own account
--     (SECURITY DEFINER, account-scoped), and overwrites whatever a client
--     sends for the column.

-- ------------------------------------------------------------
-- 1. Meta lead forms → Deals
-- ------------------------------------------------------------
ALTER TABLE public.meta_lead_forms
  ADD COLUMN create_deal boolean NOT NULL DEFAULT true,
  ADD COLUMN deal_pipeline_id uuid REFERENCES public.pipelines (id) ON DELETE SET NULL,
  ADD COLUMN deal_stage_id uuid REFERENCES public.pipeline_stages (id) ON DELETE SET NULL;

CREATE FUNCTION public.meta_lead_form_deal_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path TO 'public'
AS $$
BEGIN
  -- Only what is being set is checked: deleting a pipeline or stage nulls
  -- these columns (ON DELETE SET NULL), and that must never be refused.
  IF NEW.deal_pipeline_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.deal_pipeline_id IS DISTINCT FROM OLD.deal_pipeline_id
          OR NEW.account_id IS DISTINCT FROM OLD.account_id)
     AND NOT EXISTS (
       SELECT 1 FROM pipelines p WHERE p.id = NEW.deal_pipeline_id AND p.account_id = NEW.account_id
     ) THEN
    RAISE EXCEPTION 'meta_lead_forms.deal_pipeline_id must be a pipeline of the same account' USING ERRCODE = '23514';
  END IF;
  IF NEW.deal_stage_id IS NOT NULL AND NEW.deal_pipeline_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.deal_stage_id IS DISTINCT FROM OLD.deal_stage_id
          OR NEW.deal_pipeline_id IS DISTINCT FROM OLD.deal_pipeline_id)
     AND NOT EXISTS (
       SELECT 1 FROM pipeline_stages s
        WHERE s.id = NEW.deal_stage_id AND s.pipeline_id = NEW.deal_pipeline_id
     ) THEN
    RAISE EXCEPTION 'meta_lead_forms.deal_stage_id must be a stage of the chosen pipeline' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.meta_lead_form_deal_guard() FROM PUBLIC;

CREATE TRIGGER meta_lead_form_deal_guard
  BEFORE INSERT OR UPDATE OF deal_pipeline_id, deal_stage_id, account_id ON public.meta_lead_forms
  FOR EACH ROW EXECUTE FUNCTION public.meta_lead_form_deal_guard();

COMMENT ON COLUMN public.meta_lead_forms.create_deal IS 'New leads from this Meta form also open a deal.';
COMMENT ON COLUMN public.meta_lead_forms.deal_pipeline_id IS 'Where those deals go; NULL = the workspace''s first pipeline.';
COMMENT ON COLUMN public.meta_lead_forms.deal_stage_id IS 'Their stage in that pipeline; NULL = its first stage.';

-- ------------------------------------------------------------
-- 2. deals.lead_source
-- ------------------------------------------------------------
ALTER TABLE public.deals
  ADD COLUMN lead_source text CHECK (lead_source IN ('website_form', 'meta', 'manual'));

-- Fill in existing deals without touching their updated_at.
ALTER TABLE public.deals DISABLE TRIGGER set_updated_at;
UPDATE public.deals d
   SET lead_source = CASE l.source
                       WHEN 'website_form' THEN 'website_form'
                       WHEN 'manual' THEN 'manual'
                       ELSE 'meta'
                     END
  FROM public.meta_leads l
 WHERE l.id = d.lead_id AND l.account_id = d.account_id;
UPDATE public.deals SET lead_source = 'website_form' WHERE lead_source IS NULL AND form_id IS NOT NULL;
ALTER TABLE public.deals ENABLE TRIGGER set_updated_at;

CREATE INDEX deals_account_lead_source_idx ON public.deals (account_id, lead_source) WHERE lead_source IS NOT NULL;

CREATE FUNCTION public.deal_lead_source() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path TO 'public'
AS $$
DECLARE
  v_source text;
BEGIN
  IF NEW.lead_id IS NOT NULL THEN
    SELECT CASE l.source
             WHEN 'website_form' THEN 'website_form'
             WHEN 'manual' THEN 'manual'
             ELSE 'meta'
           END
      INTO v_source
      FROM meta_leads l
     WHERE l.id = NEW.lead_id AND l.account_id = NEW.account_id;
  END IF;
  IF v_source IS NULL AND NEW.form_id IS NOT NULL THEN
    v_source := 'website_form';
  END IF;
  -- A deal whose lead was deleted (lead_id set to NULL) keeps its source.
  IF v_source IS NULL AND TG_OP = 'UPDATE' THEN
    v_source := OLD.lead_source;
  END IF;
  NEW.lead_source := v_source;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.deal_lead_source() FROM PUBLIC;

CREATE TRIGGER deal_lead_source
  BEFORE INSERT OR UPDATE ON public.deals
  FOR EACH ROW EXECUTE FUNCTION public.deal_lead_source();

COMMENT ON COLUMN public.deals.lead_source IS
  'Where the deal''s lead came from (website_form, meta, manual); set by trigger from the lead.';

-- Down Migration

DROP TRIGGER IF EXISTS deal_lead_source ON public.deals;
DROP FUNCTION IF EXISTS public.deal_lead_source();
DROP INDEX IF EXISTS public.deals_account_lead_source_idx;
ALTER TABLE public.deals DROP COLUMN IF EXISTS lead_source;

DROP TRIGGER IF EXISTS meta_lead_form_deal_guard ON public.meta_lead_forms;
DROP FUNCTION IF EXISTS public.meta_lead_form_deal_guard();
ALTER TABLE public.meta_lead_forms
  DROP COLUMN IF EXISTS deal_stage_id,
  DROP COLUMN IF EXISTS deal_pipeline_id,
  DROP COLUMN IF EXISTS create_deal;
