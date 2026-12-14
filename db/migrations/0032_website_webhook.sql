-- Up Migration
--
-- Website forms from a server (docs/website-embed.md, "From my server").
--
-- 1. form_responses.origin gains 'webhook': a response posted by the
--    business's own server to /api/hooks/website/<public_id> with the
--    form's secret (no browser, no Origin header).
--
-- 2. form_webhook_secrets: one secret per website form, stored only as its
--    SHA-256 hash. The plaintext is shown once, when it is made. No member
--    role can read the table, not even the hash: the server (service role)
--    checks it after loading the form by its public id.
--
-- 3. form_rejections: the last requests a website form refused (wrong
--    site, wrong secret, paused, spam, too many, too large, unreadable),
--    so the dashboard can say why and how to fix it. The public reply
--    stays generic. Origin (scheme://host[:port], never a path) and a
--    keyed hash of the IP only: no field values. Admins read their own
--    workspace's rows; only the service role writes. The app keeps the
--    newest 50 per form and the cron removes rows older than 30 days.
--
-- 4. forms.embed_last_rejected_at / _reason: the newest refusal, for the
--    form's status chip in the list ("Last attempt blocked: …").
--
-- 5. The monthly quota counts website submissions from both paths.
--
-- SECURITY
--   * Nothing new is granted to anon. Members get SELECT on the refusals
--     (admins, through RLS) and nothing on the secrets.
--   * A secret or a refusal must belong to its form's account, even for
--     the service role (guard triggers).

-- ------------------------------------------------------------
-- 1. Webhook responses
-- ------------------------------------------------------------
ALTER TABLE public.form_responses DROP CONSTRAINT form_responses_origin_check;
ALTER TABLE public.form_responses
  ADD CONSTRAINT form_responses_origin_check CHECK (origin IN ('hosted', 'embed', 'webhook'));

COMMENT ON COLUMN public.form_responses.origin IS
  'Where the response came from: the hosted page, a website''s embed script, or the business''s server (webhook).';

-- ------------------------------------------------------------
-- 2. Webhook secrets
-- ------------------------------------------------------------
CREATE TABLE public.form_webhook_secrets (
  form_id     uuid PRIMARY KEY REFERENCES public.forms (id) ON DELETE CASCADE,
  account_id  uuid NOT NULL REFERENCES public.accounts (id) ON DELETE CASCADE,
  secret_hash text NOT NULL CHECK (secret_hash ~ '^[0-9a-f]{64}$'),
  created_by  uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX form_webhook_secrets_account_idx ON public.form_webhook_secrets (account_id);

-- A secret or a refusal belongs to its form's account.
CREATE FUNCTION public.form_child_account_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER
  SET search_path TO 'public'
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM forms f WHERE f.id = NEW.form_id AND f.account_id = NEW.account_id) THEN
    RAISE EXCEPTION '%.form_id must be a form of the same account', TG_TABLE_NAME USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.form_child_account_guard() FROM PUBLIC;

CREATE TRIGGER form_webhook_secrets_account_guard
  BEFORE INSERT OR UPDATE ON public.form_webhook_secrets
  FOR EACH ROW EXECUTE FUNCTION public.form_child_account_guard();

ALTER TABLE public.form_webhook_secrets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.form_webhook_secrets FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.form_webhook_secrets TO wacrm_service;

COMMENT ON TABLE public.form_webhook_secrets IS
  'SHA-256 hash of each website form''s webhook secret (the plaintext is shown once). Service role only.';

-- ------------------------------------------------------------
-- 3. Refused requests
-- ------------------------------------------------------------
CREATE TABLE public.form_rejections (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  uuid NOT NULL REFERENCES public.accounts (id) ON DELETE CASCADE,
  form_id     uuid NOT NULL REFERENCES public.forms (id) ON DELETE CASCADE,
  at          timestamptz NOT NULL DEFAULT now(),
  method      text NOT NULL CHECK (method IN ('script', 'webhook')),
  reason      text NOT NULL
                CHECK (reason IN ('origin_not_allowed', 'bad_secret', 'paused', 'spam', 'rate_limited', 'too_large', 'invalid_body')),
  origin      text CHECK (origin IS NULL OR char_length(origin) <= 300),
  ip_hash     text CHECK (ip_hash IS NULL OR ip_hash ~ '^[0-9a-f]{64}$')
);
CREATE INDEX form_rejections_form_idx ON public.form_rejections (account_id, form_id, at DESC);
CREATE INDEX form_rejections_at_idx ON public.form_rejections (at);

CREATE TRIGGER form_rejections_account_guard
  BEFORE INSERT OR UPDATE ON public.form_rejections
  FOR EACH ROW EXECUTE FUNCTION public.form_child_account_guard();

ALTER TABLE public.form_rejections ENABLE ROW LEVEL SECURITY;
CREATE POLICY form_rejections_select ON public.form_rejections
  FOR SELECT USING (public.is_account_member(account_id, 'admin'::public.account_role_enum));

REVOKE ALL ON TABLE public.form_rejections FROM PUBLIC;
GRANT SELECT ON public.form_rejections TO wacrm_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.form_rejections TO wacrm_service;

COMMENT ON TABLE public.form_rejections IS
  'Requests a website form refused, and why (for the dashboard''s "Blocked requests"). Never field values.';

-- ------------------------------------------------------------
-- 4. Newest refusal per form
-- ------------------------------------------------------------
ALTER TABLE public.forms
  ADD COLUMN embed_last_rejected_at timestamptz,
  ADD COLUMN embed_last_rejected_reason text
    CHECK (embed_last_rejected_reason IS NULL OR embed_last_rejected_reason IN
      ('origin_not_allowed', 'bad_secret', 'paused', 'spam', 'rate_limited', 'too_large', 'invalid_body'));

COMMENT ON COLUMN public.forms.embed_last_rejected_at IS 'When a website form last refused a request (service role).';
COMMENT ON COLUMN public.forms.embed_last_rejected_reason IS 'Why (see form_rejections.reason).';

-- ------------------------------------------------------------
-- 5. Monthly quota over both paths
-- ------------------------------------------------------------
CREATE INDEX form_responses_account_website_month_idx
  ON public.form_responses (account_id, submitted_at)
  WHERE origin IN ('embed', 'webhook');

-- Down Migration

DROP INDEX IF EXISTS public.form_responses_account_website_month_idx;
ALTER TABLE public.forms
  DROP COLUMN IF EXISTS embed_last_rejected_reason,
  DROP COLUMN IF EXISTS embed_last_rejected_at;
DROP TABLE IF EXISTS public.form_rejections;
DROP TABLE IF EXISTS public.form_webhook_secrets;
DROP FUNCTION IF EXISTS public.form_child_account_guard();
-- Webhook responses stay, counted as website (embed) responses.
UPDATE public.form_responses SET origin = 'embed' WHERE origin = 'webhook';
ALTER TABLE public.form_responses DROP CONSTRAINT form_responses_origin_check;
ALTER TABLE public.form_responses
  ADD CONSTRAINT form_responses_origin_check CHECK (origin IN ('hosted', 'embed'));
