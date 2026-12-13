-- Up Migration
--
-- Website embed forms. A workspace pastes a small script (/embed.js) on
-- its own website; every submission of the site's own form (or a
-- `window.axchat.submit(...)` call) is posted to
-- POST /api/embed/<public_id>/submit and lands in the CRM like a
-- response to a hosted form: lead, contact, tags, deal, automations,
-- webhooks (src/lib/forms/ingest-response.ts, unchanged).
--
-- 1. forms.kind: 'hosted' (the /f/<public_id> page, built in the
--    builder) or 'embed' (no page; the website's own fields are kept as
--    they arrive). Set when the form is made and never changed.
--
-- 2. form_responses.origin: where the response came from ('hosted' or
--    'embed'), and external_id: the submission id the embed script
--    sends, so a retried or double-fired submit is stored once. Unique
--    per form.
--
-- Deals made from embed responses need no new column: one lead per
-- response (meta_leads.form_response_id is unique, 0020) and one deal per
-- lead (deals.lead_id is unique, 0028) already make it one deal per
-- response.
--
-- SECURITY
--   * Nothing new is granted to anon. The public endpoint uses the
--     service role and takes account_id from the form row, never from
--     the request (the 0020 account guard still checks it).
--   * Members may set `kind` when they create a form (column grant), but
--     not change it afterwards: there is no UPDATE grant on it.
--   * external_id and origin are written by the service role only, like
--     every other form_responses column.

ALTER TABLE public.forms
  ADD COLUMN kind text NOT NULL DEFAULT 'hosted' CHECK (kind IN ('hosted', 'embed'));

ALTER TABLE public.form_responses
  ADD COLUMN origin text NOT NULL DEFAULT 'hosted' CHECK (origin IN ('hosted', 'embed')),
  ADD COLUMN external_id text CHECK (external_id IS NULL OR external_id ~ '^[A-Za-z0-9_-]{8,64}$');

CREATE UNIQUE INDEX form_responses_form_external_id_key
  ON public.form_responses (form_id, external_id) WHERE external_id IS NOT NULL;

GRANT INSERT (kind) ON public.forms TO wacrm_app;

COMMENT ON COLUMN public.forms.kind IS
  'hosted = the /f/<public_id> page; embed = a website''s own form posting through /embed.js.';
COMMENT ON COLUMN public.form_responses.origin IS
  'Where the response came from: the hosted page or a website embed.';
COMMENT ON COLUMN public.form_responses.external_id IS
  'The embed script''s submission id; a repeat of the same id is stored once per form.';

-- Down Migration

REVOKE INSERT (kind) ON public.forms FROM wacrm_app;
DROP INDEX IF EXISTS public.form_responses_form_external_id_key;
ALTER TABLE public.form_responses
  DROP COLUMN IF EXISTS external_id,
  DROP COLUMN IF EXISTS origin;
-- Embed forms would turn into hosted pages nobody made: close them (their responses stay).
UPDATE public.forms SET status = 'closed', closed_at = coalesce(closed_at, now()) WHERE kind = 'embed' AND status <> 'draft';
ALTER TABLE public.forms DROP COLUMN IF EXISTS kind;
