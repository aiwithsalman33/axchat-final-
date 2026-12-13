-- Up Migration
--
-- Website embed forms, second pass (docs/website-embed.md).
--
-- 1. forms.embed_last_seen_at / embed_last_seen_origin: the embed script
--    pings once per page view (page URL only, no visitor data), so the
--    dashboard can say "Script detected on <site>". Written by the
--    service role only, at most every few minutes per form.
--
-- 2. form_responses.is_test / meta_leads.is_test: "Send test submission"
--    makes a clearly marked test response and lead, so a workspace can
--    tell them apart (and filter them out).
--
-- 3. form_responses.merged_at: a multi-step form or calculator may send
--    the same submission id several times; later calls merge into the
--    same response (latest value per key). This records the last merge.
--
-- 4. form_audit_events: who created, edited, paused, resumed, rotated
--    or deleted a form, and when. Ids and setting names only: never
--    answers. Admins and owners read their workspace's events; only the
--    service role writes, so a member can't forge or erase them.
--
-- 5. An index for the per-workspace monthly quota of embed submissions.
--
-- SECURITY
--   * Nothing new is granted to anon or to members beyond SELECT on the
--     audit events (admins). The rotate action changes forms.public_id
--     through the service role after an admin check in the route.

-- ------------------------------------------------------------
-- 1. Script detection
-- ------------------------------------------------------------
ALTER TABLE public.forms
  ADD COLUMN embed_last_seen_at timestamptz,
  ADD COLUMN embed_last_seen_origin text
    CHECK (embed_last_seen_origin IS NULL OR char_length(embed_last_seen_origin) <= 300);

COMMENT ON COLUMN public.forms.embed_last_seen_at IS 'When the embed script last pinged from an allowed site (website forms).';
COMMENT ON COLUMN public.forms.embed_last_seen_origin IS 'The site that ping came from (scheme://host).';

-- ------------------------------------------------------------
-- 2. Test submissions
-- ------------------------------------------------------------
ALTER TABLE public.form_responses ADD COLUMN is_test boolean NOT NULL DEFAULT false;
ALTER TABLE public.meta_leads ADD COLUMN is_test boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.form_responses.is_test IS 'Made by "Send test submission" in the dashboard.';
COMMENT ON COLUMN public.meta_leads.is_test IS 'A test lead (from a test submission).';

-- ------------------------------------------------------------
-- 3. Merged submissions
-- ------------------------------------------------------------
ALTER TABLE public.form_responses ADD COLUMN merged_at timestamptz;

COMMENT ON COLUMN public.form_responses.merged_at IS
  'When a later call with the same submission id last merged into this response.';

-- ------------------------------------------------------------
-- 4. Audit log
-- ------------------------------------------------------------
CREATE TABLE public.form_audit_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  uuid NOT NULL REFERENCES public.accounts (id) ON DELETE CASCADE,
  form_id     uuid NOT NULL REFERENCES public.forms (id) ON DELETE CASCADE,
  actor_id    uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  action      text NOT NULL
                CHECK (action IN ('create', 'edit', 'publish', 'pause', 'resume', 'rotate', 'delete', 'retry')),
  details     jsonb NOT NULL DEFAULT '{}'::jsonb
                CHECK (jsonb_typeof(details) = 'object' AND pg_column_size(details) <= 4096),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX form_audit_events_form_idx ON public.form_audit_events (account_id, form_id, created_at DESC);

-- An event belongs to its form's account.
CREATE FUNCTION public.form_audit_account_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path TO 'public'
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM forms f WHERE f.id = NEW.form_id AND f.account_id = NEW.account_id) THEN
    RAISE EXCEPTION 'form_audit_events.form_id must be a form of the same account' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.form_audit_account_guard() FROM PUBLIC;

CREATE TRIGGER form_audit_account_guard
  BEFORE INSERT OR UPDATE ON public.form_audit_events
  FOR EACH ROW EXECUTE FUNCTION public.form_audit_account_guard();

ALTER TABLE public.form_audit_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY form_audit_events_select ON public.form_audit_events
  FOR SELECT USING (public.is_account_member(account_id, 'admin'::public.account_role_enum));

REVOKE ALL ON TABLE public.form_audit_events FROM PUBLIC;
GRANT SELECT ON public.form_audit_events TO wacrm_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.form_audit_events TO wacrm_service;

COMMENT ON TABLE public.form_audit_events IS
  'Who changed a form and how (create, edit, publish, pause, resume, rotate, delete, retry). Never answers.';

-- ------------------------------------------------------------
-- 5. Monthly quota
-- ------------------------------------------------------------
CREATE INDEX form_responses_account_embed_month_idx
  ON public.form_responses (account_id, submitted_at)
  WHERE origin = 'embed';

-- Down Migration

DROP INDEX IF EXISTS public.form_responses_account_embed_month_idx;
DROP TABLE IF EXISTS public.form_audit_events;
DROP FUNCTION IF EXISTS public.form_audit_account_guard();
ALTER TABLE public.form_responses DROP COLUMN IF EXISTS merged_at;
ALTER TABLE public.meta_leads DROP COLUMN IF EXISTS is_test;
ALTER TABLE public.form_responses DROP COLUMN IF EXISTS is_test;
ALTER TABLE public.forms
  DROP COLUMN IF EXISTS embed_last_seen_origin,
  DROP COLUMN IF EXISTS embed_last_seen_at;
