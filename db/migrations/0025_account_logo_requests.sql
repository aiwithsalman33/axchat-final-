-- Up Migration
--
-- Workspace logos need a platform admin's approval.
--
-- A workspace admin's upload no longer changes the logo: it becomes a
-- request here, and the logo in public.account_logos (migration 0024)
-- only changes when a platform admin approves it in /admin/logos.
-- Platform admins changing a logo themselves skip the queue.
--
--   * One row per workspace: a new upload replaces any earlier request,
--     pending or rejected.
--   * status 'pending' → waiting for review. Approving copies the image
--     into account_logos and deletes the row. Rejecting keeps the row
--     as 'rejected' with an optional note, so the workspace can see why;
--     the image bytes are dropped then (data becomes NULL).
--
-- SECURITY
--   Service role only (RLS on, no policies, no grants to wacrm_app),
--   like account_logos: the app's own routes and admin actions decide
--   who may read or change which workspace's request.

CREATE TABLE public.account_logo_requests (
  account_id    uuid PRIMARY KEY REFERENCES public.accounts (id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'pending',
  data          bytea,
  mime          text,
  requested_by  uuid,
  requested_at  timestamptz NOT NULL DEFAULT now(),
  reviewed_by   uuid,
  reviewed_at   timestamptz,
  review_note   text,
  CONSTRAINT account_logo_requests_status_check
    CHECK (status IN ('pending', 'rejected')),
  CONSTRAINT account_logo_requests_pending_has_image_check
    CHECK (status <> 'pending' OR (data IS NOT NULL AND mime IS NOT NULL)),
  CONSTRAINT account_logo_requests_mime_check
    CHECK (mime IS NULL OR mime IN ('image/png', 'image/jpeg', 'image/webp')),
  CONSTRAINT account_logo_requests_size_check
    CHECK (data IS NULL OR octet_length(data) BETWEEN 1 AND 1048576),
  CONSTRAINT account_logo_requests_note_length_check
    CHECK (review_note IS NULL OR char_length(review_note) <= 500)
);

CREATE INDEX account_logo_requests_pending_idx
  ON public.account_logo_requests (requested_at)
  WHERE status = 'pending';

ALTER TABLE public.account_logo_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.account_logo_requests FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.account_logo_requests TO wacrm_service;

-- Down Migration

DROP TABLE IF EXISTS public.account_logo_requests;
