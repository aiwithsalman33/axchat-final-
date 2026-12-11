-- Up Migration
--
-- Support tickets. Settings → Help & support saves each request here
-- (shown to platform admins in /admin/support) and also opens WhatsApp
-- to the support number with the same write-up.
--
--   * number: a short, human reference (#1001, …) used in the WhatsApp
--     message and the admin panel.
--   * account_id / user_id are SET NULL when the workspace or user is
--     deleted; the snapshot columns (name, email, workspace_name) keep
--     the ticket readable.
--   * status: open → in_progress → resolved (and back to open).
--
-- SECURITY
--   Service role only (RLS on, no policies, no grants to wacrm_app). The
--   app's routes decide what a user may see (only their own tickets) and
--   only platform admins see or change all of them.

CREATE TABLE public.support_tickets (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number          bigint GENERATED ALWAYS AS IDENTITY (START WITH 1001) UNIQUE,
  account_id      uuid REFERENCES public.accounts (id) ON DELETE SET NULL,
  user_id         uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  workspace_name  text,
  name            text NOT NULL,
  email           text NOT NULL,
  phone           text,
  category        text NOT NULL,
  subject         text NOT NULL,
  message         text NOT NULL,
  page            text,
  status          text NOT NULL DEFAULT 'open',
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  resolved_at     timestamptz,
  resolved_by     uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  CONSTRAINT support_tickets_status_check
    CHECK (status IN ('open', 'in_progress', 'resolved')),
  CONSTRAINT support_tickets_category_check
    CHECK (category IN ('problem', 'whatsapp', 'billing', 'feature', 'other')),
  CONSTRAINT support_tickets_lengths_check
    CHECK (char_length(name) <= 120 AND char_length(email) <= 200
       AND char_length(coalesce(phone, '')) <= 40
       AND char_length(subject) BETWEEN 1 AND 150
       AND char_length(message) BETWEEN 1 AND 1500
       AND char_length(coalesce(page, '')) <= 300)
);

CREATE INDEX support_tickets_status_created_idx
  ON public.support_tickets (status, created_at DESC);
CREATE INDEX support_tickets_user_created_idx
  ON public.support_tickets (user_id, created_at DESC);

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.support_tickets FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.support_tickets TO wacrm_service;
DO $$
BEGIN
  EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %s TO wacrm_service',
                 pg_get_serial_sequence('public.support_tickets', 'number'));
END $$;

-- Down Migration

DROP TABLE IF EXISTS public.support_tickets;
