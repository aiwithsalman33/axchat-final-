-- Up Migration
--
-- 1. Form leads on the Deals board. A website-form response that makes a
--    lead (meta_leads, source 'website_form') also opens a deal, so the
--    sales team works it in a pipeline (src/lib/forms/form-deal.ts):
--
--      deals.lead_id  the lead the deal was opened for (NULL for deals
--                     made by hand or by an automation). At most one
--                     deal per lead, so a retried ingest or the
--                     "Import form leads" action never doubles it.
--      deals.form_id  the website form it came from, for the board's
--                     "Form leads" filter, its badge and the export.
--
--    Both are cleared, not cascaded, when the lead or form goes: the deal
--    is the team's work and stays.
--
-- 2. Contacts page tabs: All · Contacts · Leads · Form leads. A "form
--    lead" contact is one a website_form lead is linked to. It is also a
--    lead, so it still shows under Leads.
--
-- 3. Workspace theme colour. accounts.brand_color is a #rrggbb colour
--    that replaces the product's indigo across the user panel for every
--    member of that workspace (src/lib/brand-color.ts); NULL keeps the
--    default. Admins and owners set it in Settings → Workspace logo; the
--    accounts_update policy already limits updates to them.
--
-- SECURITY
--   * deals keeps its RLS. A trigger refuses a lead_id or form_id from
--     another account (like the account guards in 0020 and 0022), so a
--     member can't point a deal at someone else's lead.
--   * filter_contacts() / contact_kind_counts() stay SECURITY INVOKER and
--     STABLE: the caller's RLS applies to contacts and meta_leads.

-- ------------------------------------------------------------
-- 1. deals ← form leads
-- ------------------------------------------------------------
ALTER TABLE public.deals
  ADD COLUMN lead_id uuid REFERENCES public.meta_leads (id) ON DELETE SET NULL,
  ADD COLUMN form_id uuid REFERENCES public.forms (id) ON DELETE SET NULL;

CREATE UNIQUE INDEX deals_lead_id_key ON public.deals (lead_id) WHERE lead_id IS NOT NULL;
CREATE INDEX deals_account_form_idx ON public.deals (account_id, form_id) WHERE form_id IS NOT NULL;

CREATE FUNCTION public.deal_source_account_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.lead_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM meta_leads l WHERE l.id = NEW.lead_id AND l.account_id = NEW.account_id
  ) THEN
    RAISE EXCEPTION 'deals.lead_id must be a lead of the same account' USING ERRCODE = '23514';
  END IF;
  IF NEW.form_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM forms f WHERE f.id = NEW.form_id AND f.account_id = NEW.account_id
  ) THEN
    RAISE EXCEPTION 'deals.form_id must be a form of the same account' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.deal_source_account_guard() FROM PUBLIC;

CREATE TRIGGER deal_source_account_guard
  BEFORE INSERT OR UPDATE OF lead_id, form_id, account_id ON public.deals
  FOR EACH ROW EXECUTE FUNCTION public.deal_source_account_guard();

COMMENT ON COLUMN public.deals.lead_id IS 'The lead this deal was opened for (website forms); one deal per lead.';
COMMENT ON COLUMN public.deals.form_id IS 'The website form the deal''s lead came from.';

-- ------------------------------------------------------------
-- 2. Contacts tabs: a "form_leads" kind and its count
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.filter_contacts(
  p_kind text DEFAULT 'all',
  p_tag_ids uuid[] DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_limit integer DEFAULT 25,
  p_offset integer DEFAULT 0,
  p_assigned text DEFAULT NULL
) RETURNS TABLE(contact public.contacts, is_lead boolean, total_count bigint)
  LANGUAGE sql STABLE
  SET search_path TO 'public'
AS $$
  WITH tagged AS (
    SELECT c.id, c.created_at,
           EXISTS (SELECT 1 FROM meta_leads l WHERE l.contact_id = c.id) AS is_lead,
           EXISTS (SELECT 1 FROM meta_leads l WHERE l.contact_id = c.id AND l.source = 'website_form') AS is_form_lead
    FROM contacts c
    WHERE (
        p_tag_ids IS NULL OR cardinality(p_tag_ids) = 0
        OR EXISTS (
          SELECT 1 FROM contact_tags ct
          WHERE ct.contact_id = c.id AND ct.tag_id = ANY(p_tag_ids)
        )
      )
      AND (
        p_search IS NULL
        OR c.name ILIKE '%' || p_search || '%'
        OR c.phone ILIKE '%' || p_search || '%'
        OR c.email ILIKE '%' || p_search || '%'
      )
      AND contact_assignee_matches(c.assigned_to, p_assigned)
  ),
  matched AS (
    SELECT * FROM tagged
    WHERE CASE coalesce(p_kind, 'all')
      WHEN 'leads' THEN is_lead
      WHEN 'form_leads' THEN is_form_lead
      WHEN 'contacts' THEN NOT is_lead
      ELSE true
    END
  ),
  page AS (
    SELECT id, is_lead, count(*) OVER() AS total_count
    FROM matched
    ORDER BY created_at DESC, id
    LIMIT least(greatest(coalesce(p_limit, 25), 1), 500)
    OFFSET greatest(coalesce(p_offset, 0), 0)
  )
  SELECT c AS contact, page.is_lead, page.total_count
  FROM page
  JOIN contacts c ON c.id = page.id
  ORDER BY c.created_at DESC, c.id;
$$;

-- The return type gains a column, so the function is replaced, not altered.
DROP FUNCTION public.contact_kind_counts(uuid[], text, text);
CREATE FUNCTION public.contact_kind_counts(
  p_tag_ids uuid[] DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_assigned text DEFAULT NULL
) RETURNS TABLE(all_count bigint, contact_count bigint, lead_count bigint, form_lead_count bigint)
  LANGUAGE sql STABLE
  SET search_path TO 'public'
AS $$
  WITH tagged AS (
    SELECT EXISTS (SELECT 1 FROM meta_leads l WHERE l.contact_id = c.id) AS is_lead,
           EXISTS (SELECT 1 FROM meta_leads l WHERE l.contact_id = c.id AND l.source = 'website_form') AS is_form_lead
    FROM contacts c
    WHERE (
        p_tag_ids IS NULL OR cardinality(p_tag_ids) = 0
        OR EXISTS (
          SELECT 1 FROM contact_tags ct
          WHERE ct.contact_id = c.id AND ct.tag_id = ANY(p_tag_ids)
        )
      )
      AND (
        p_search IS NULL
        OR c.name ILIKE '%' || p_search || '%'
        OR c.phone ILIKE '%' || p_search || '%'
        OR c.email ILIKE '%' || p_search || '%'
      )
      AND contact_assignee_matches(c.assigned_to, p_assigned)
  )
  SELECT count(*),
         count(*) FILTER (WHERE NOT is_lead),
         count(*) FILTER (WHERE is_lead),
         count(*) FILTER (WHERE is_form_lead)
  FROM tagged;
$$;

REVOKE ALL ON FUNCTION public.filter_contacts(text, uuid[], text, integer, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.filter_contacts(text, uuid[], text, integer, integer, text) TO wacrm_app, wacrm_service;
REVOKE ALL ON FUNCTION public.contact_kind_counts(uuid[], text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.contact_kind_counts(uuid[], text, text) TO wacrm_app, wacrm_service;

-- ------------------------------------------------------------
-- 3. Workspace theme colour
-- ------------------------------------------------------------
ALTER TABLE public.accounts
  ADD COLUMN brand_color text,
  ADD CONSTRAINT accounts_brand_color_format CHECK (brand_color IS NULL OR brand_color ~ '^#[0-9a-f]{6}$');

COMMENT ON COLUMN public.accounts.brand_color IS
  'Workspace theme colour (#rrggbb, lower case) replacing the default indigo in the user panel; NULL = default.';

-- Down Migration

ALTER TABLE public.accounts DROP CONSTRAINT IF EXISTS accounts_brand_color_format;
ALTER TABLE public.accounts DROP COLUMN IF EXISTS brand_color;

-- Restore 0018's three-tab functions.
DROP FUNCTION IF EXISTS public.contact_kind_counts(uuid[], text, text);
CREATE FUNCTION public.contact_kind_counts(
  p_tag_ids uuid[] DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_assigned text DEFAULT NULL
) RETURNS TABLE(all_count bigint, contact_count bigint, lead_count bigint)
  LANGUAGE sql STABLE
  SET search_path TO 'public'
AS $$
  WITH tagged AS (
    SELECT EXISTS (SELECT 1 FROM meta_leads l WHERE l.contact_id = c.id) AS is_lead
    FROM contacts c
    WHERE (
        p_tag_ids IS NULL OR cardinality(p_tag_ids) = 0
        OR EXISTS (
          SELECT 1 FROM contact_tags ct
          WHERE ct.contact_id = c.id AND ct.tag_id = ANY(p_tag_ids)
        )
      )
      AND (
        p_search IS NULL
        OR c.name ILIKE '%' || p_search || '%'
        OR c.phone ILIKE '%' || p_search || '%'
        OR c.email ILIKE '%' || p_search || '%'
      )
      AND contact_assignee_matches(c.assigned_to, p_assigned)
  )
  SELECT count(*),
         count(*) FILTER (WHERE NOT is_lead),
         count(*) FILTER (WHERE is_lead)
  FROM tagged;
$$;
REVOKE ALL ON FUNCTION public.contact_kind_counts(uuid[], text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.contact_kind_counts(uuid[], text, text) TO wacrm_app, wacrm_service;

CREATE OR REPLACE FUNCTION public.filter_contacts(
  p_kind text DEFAULT 'all',
  p_tag_ids uuid[] DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_limit integer DEFAULT 25,
  p_offset integer DEFAULT 0,
  p_assigned text DEFAULT NULL
) RETURNS TABLE(contact public.contacts, is_lead boolean, total_count bigint)
  LANGUAGE sql STABLE
  SET search_path TO 'public'
AS $$
  WITH tagged AS (
    SELECT c.id, c.created_at,
           EXISTS (SELECT 1 FROM meta_leads l WHERE l.contact_id = c.id) AS is_lead
    FROM contacts c
    WHERE (
        p_tag_ids IS NULL OR cardinality(p_tag_ids) = 0
        OR EXISTS (
          SELECT 1 FROM contact_tags ct
          WHERE ct.contact_id = c.id AND ct.tag_id = ANY(p_tag_ids)
        )
      )
      AND (
        p_search IS NULL
        OR c.name ILIKE '%' || p_search || '%'
        OR c.phone ILIKE '%' || p_search || '%'
        OR c.email ILIKE '%' || p_search || '%'
      )
      AND contact_assignee_matches(c.assigned_to, p_assigned)
  ),
  matched AS (
    SELECT * FROM tagged
    WHERE CASE coalesce(p_kind, 'all')
      WHEN 'leads' THEN is_lead
      WHEN 'contacts' THEN NOT is_lead
      ELSE true
    END
  ),
  page AS (
    SELECT id, is_lead, count(*) OVER() AS total_count
    FROM matched
    ORDER BY created_at DESC, id
    LIMIT least(greatest(coalesce(p_limit, 25), 1), 500)
    OFFSET greatest(coalesce(p_offset, 0), 0)
  )
  SELECT c AS contact, page.is_lead, page.total_count
  FROM page
  JOIN contacts c ON c.id = page.id
  ORDER BY c.created_at DESC, c.id;
$$;

DROP TRIGGER IF EXISTS deal_source_account_guard ON public.deals;
DROP FUNCTION IF EXISTS public.deal_source_account_guard();
DROP INDEX IF EXISTS public.deals_account_form_idx;
DROP INDEX IF EXISTS public.deals_lead_id_key;
ALTER TABLE public.deals
  DROP COLUMN IF EXISTS form_id,
  DROP COLUMN IF EXISTS lead_id;
