-- Up Migration
--
-- Contacts vs leads. Every lead (Meta, website form, added by hand) is
-- linked to a contact so WhatsApp can reach it, which made the Contacts
-- page repeat the Leads panel. The Contacts page now lists the 'contacts'
-- kind only, and that kind means: a WhatsApp conversation exists (chat
-- history), or the contact is not a lead at all (added or imported by
-- hand). A lead that never chatted stays in the Leads panel only; once
-- it chats it shows in Contacts too. Same signatures; SECURITY INVOKER,
-- so the caller's RLS still applies.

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
           EXISTS (SELECT 1 FROM conversations cv WHERE cv.contact_id = c.id) AS has_chat,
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
      WHEN 'contacts' THEN has_chat OR NOT is_lead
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

CREATE OR REPLACE FUNCTION public.contact_kind_counts(
  p_tag_ids uuid[] DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_assigned text DEFAULT NULL
) RETURNS TABLE(all_count bigint, contact_count bigint, lead_count bigint, form_lead_count bigint)
  LANGUAGE sql STABLE
  SET search_path TO 'public'
AS $$
  WITH tagged AS (
    SELECT EXISTS (SELECT 1 FROM meta_leads l WHERE l.contact_id = c.id) AS is_lead,
           EXISTS (SELECT 1 FROM conversations cv WHERE cv.contact_id = c.id) AS has_chat,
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
         count(*) FILTER (WHERE has_chat OR NOT is_lead),
         count(*) FILTER (WHERE is_lead),
         count(*) FILTER (WHERE is_form_lead)
  FROM tagged;
$$;

REVOKE ALL ON FUNCTION public.filter_contacts(text, uuid[], text, integer, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.filter_contacts(text, uuid[], text, integer, integer, text) TO wacrm_app, wacrm_service;
REVOKE ALL ON FUNCTION public.contact_kind_counts(uuid[], text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.contact_kind_counts(uuid[], text, text) TO wacrm_app, wacrm_service;

CREATE INDEX IF NOT EXISTS idx_conversations_contact_id ON public.conversations (contact_id);

-- Down Migration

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

CREATE OR REPLACE FUNCTION public.contact_kind_counts(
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
