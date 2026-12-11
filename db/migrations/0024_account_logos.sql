-- Up Migration
--
-- Workspace logos. Each workspace (public.accounts) may have one logo,
-- shown in place of the product mark in that workspace's sidebar and
-- top bar. Workspace admins/owners set it in Settings → Workspace logo;
-- platform admins can replace or remove it from /admin/users/<id>.
--
--   * account_logos holds the image bytes (PNG / JPEG / WebP, ≤ 1 MB,
--     checked by the app). Kept in its own table so a `select *` on
--     accounts never drags the bytes along.
--
--   * accounts.logo_updated_at is NULL when there is no logo, otherwise
--     the time it last changed. The browser reads it with the account
--     row: it says whether to show a logo and versions the logo URL so
--     a new upload is never served from a stale cache.
--
-- SECURITY
--   account_logos is read and written by the service role only, behind
--   the app's own role checks (/api/account/logo for workspace admins,
--   /api/admin/workspaces/<id>/logo for platform admins): RLS on, no
--   policies, no grants to wacrm_app. Deleting a workspace deletes its
--   logo (ON DELETE CASCADE).

CREATE TABLE public.account_logos (
  account_id  uuid PRIMARY KEY REFERENCES public.accounts (id) ON DELETE CASCADE,
  data        bytea NOT NULL,
  mime        text NOT NULL,
  updated_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT account_logos_mime_check
    CHECK (mime IN ('image/png', 'image/jpeg', 'image/webp')),
  CONSTRAINT account_logos_size_check
    CHECK (octet_length(data) BETWEEN 1 AND 1048576)
);

ALTER TABLE public.account_logos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.account_logos FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.account_logos TO wacrm_service;

ALTER TABLE public.accounts ADD COLUMN logo_updated_at timestamptz;

-- Down Migration

ALTER TABLE public.accounts DROP COLUMN IF EXISTS logo_updated_at;
DROP TABLE IF EXISTS public.account_logos;
