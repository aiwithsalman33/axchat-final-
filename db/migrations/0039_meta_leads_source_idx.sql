-- Up Migration
--
-- The Leads panel's source tabs (All · From Meta · Added by hand ·
-- Website forms) count and list leads by meta_leads.source on every
-- load. Without an index on source each count scans all of an
-- account's leads. This one serves both the counts and the tab's
-- newest-first list.

CREATE INDEX IF NOT EXISTS meta_leads_account_source_created_idx
  ON public.meta_leads (account_id, source, created_time DESC, id DESC);

-- Down Migration

DROP INDEX IF EXISTS public.meta_leads_account_source_created_idx;
