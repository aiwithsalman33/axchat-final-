-- Up Migration
--
-- Profile photos. Settings → Your profile uploaded straight to an
-- object-store bucket that this stack never wired up, so every upload
-- failed ("File uploads are temporarily unavailable"). Photos are now
-- stored here, like workspace logos (0024), and served by the app at
-- /api/profile/avatar/<user_id>?v=<ms>; that URL goes into
-- account_members.avatar_url, which every avatar in the UI already reads.
--
--   * PNG / JPEG / WebP / GIF, up to 2 MB (checked by the app too).
--   * Deleting the user deletes their photo.
--
-- SECURITY
--   Service role only (RLS on, no policies, no grants to wacrm_app).
--   The app serves a photo to the user, their workspace teammates and
--   platform admins; only the user changes their own.

CREATE TABLE public.profile_avatars (
  user_id     uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  data        bytea NOT NULL,
  mime        text NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profile_avatars_mime_check
    CHECK (mime IN ('image/png', 'image/jpeg', 'image/webp', 'image/gif')),
  CONSTRAINT profile_avatars_size_check
    CHECK (octet_length(data) BETWEEN 1 AND 2097152)
);

ALTER TABLE public.profile_avatars ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.profile_avatars FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profile_avatars TO wacrm_service;

-- Down Migration

DROP TABLE IF EXISTS public.profile_avatars;
