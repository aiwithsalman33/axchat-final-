-- Up Migration
--
-- Indian rupee is the default deal currency.
--
-- 1. New workspaces and deals start in INR instead of USD.
--
-- 2. Workspaces still on USD move to INR. USD was only ever the built-in
--    default, and nothing records whether anyone picked it, so a
--    workspace that does work in dollars sets it back once in
--    Settings → Deals & currency.
--
-- 3. Existing deals: only the ones without an amount move to INR (they
--    took USD from the old default, e.g. website-form leads). A deal with
--    an amount keeps its currency: relabelling $500 as ₹500 would change
--    what it is worth. Triggers are off for this update, so updated_at
--    (idle deals, won this month) doesn't move.
--
-- 4. dashboard_overview() also returns deal values per currency, so a
--    workspace with deals in more than one currency no longer sees them
--    added up as if they were one. Its body is patched in place: the new
--    keys go next to the existing ones, which stay.

ALTER TABLE public.accounts ALTER COLUMN default_currency SET DEFAULT 'INR';
ALTER TABLE public.deals ALTER COLUMN currency SET DEFAULT 'INR';

ALTER TABLE public.deals DISABLE TRIGGER USER;
UPDATE public.deals d
   SET currency = 'INR'
  FROM public.accounts a
 WHERE a.id = d.account_id
   AND a.default_currency = 'USD'
   AND coalesce(d.currency, 'USD') = 'USD'
   AND coalesce(d.value, 0) = 0;
ALTER TABLE public.deals ENABLE TRIGGER USER;

UPDATE public.accounts SET default_currency = 'INR' WHERE default_currency = 'USD';

DO $migrate$
DECLARE
  def text := pg_get_functiondef('public.dashboard_overview(integer, text)'::regprocedure);
  kpi constant text := $q$'dealsWonValue', ($q$;
  kpi_new constant text := $q$'dealsWonByCurrency', (SELECT COALESCE(jsonb_object_agg(w.currency, w.total), '{}'::jsonb) FROM (SELECT COALESCE(currency, '') AS currency, sum(value) AS total FROM deals WHERE account_id = v_account AND status = 'won' AND closed_at >= v_start GROUP BY 1) w), $q$;
  stage constant text := $q$'dealCount', (SELECT count(*)$q$;
  stage_new constant text := $q$'valueByCurrency', (SELECT COALESCE(jsonb_object_agg(o.currency, o.total), '{}'::jsonb) FROM (SELECT COALESCE(d.currency, '') AS currency, sum(d.value) AS total FROM deals d WHERE d.stage_id = s.id AND d.status = 'open' GROUP BY 1) o), $q$;
BEGIN
  IF strpos(def, kpi) = 0 OR strpos(def, stage) = 0 THEN
    RAISE EXCEPTION 'dashboard_overview() is not the expected version';
  END IF;
  def := replace(def, kpi, kpi_new || kpi);
  def := replace(def, stage, stage_new || stage);
  EXECUTE def;
END;
$migrate$;

-- Down Migration

-- Workspaces and deals keep INR: which ones were on USD isn't recorded.
ALTER TABLE public.accounts ALTER COLUMN default_currency SET DEFAULT 'USD';
ALTER TABLE public.deals ALTER COLUMN currency SET DEFAULT 'USD';

DO $migrate$
DECLARE
  def text := pg_get_functiondef('public.dashboard_overview(integer, text)'::regprocedure);
BEGIN
  def := regexp_replace(def, $q$'dealsWonByCurrency', .*? GROUP BY 1\) w\), $q$, '');
  def := regexp_replace(def, $q$'valueByCurrency', .*? GROUP BY 1\) o\), $q$, '');
  EXECUTE def;
END;
$migrate$;
