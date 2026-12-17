-- Up Migration
--
-- One approval for a workspace's logo and theme colour.
--
-- Until now a new logo waited for a platform admin (migration 0025)
-- while accounts.brand_color changed at once. Both now go into the same
-- request, reviewed with one decision in /admin/logos. The table keeps
-- its name; it still holds one row per workspace.
--
--   * logo_change   'set' → data/mime hold the new image, 'remove' → go
--                   back to the product mark, NULL → logo not touched.
--   * color_change  whether the request changes the theme colour;
--                   brand_color is the new one, NULL = product default.
--
-- A pending request changes at least one of the two. Colours already in
-- use stay. The app no longer lets a workspace write accounts.brand_color
-- itself (src/lib/data/registry.ts).

ALTER TABLE public.account_logo_requests
  ADD COLUMN logo_change  text,
  ADD COLUMN color_change boolean NOT NULL DEFAULT false,
  ADD COLUMN brand_color  text;

-- Every request so far asked for a new logo.
UPDATE public.account_logo_requests SET logo_change = 'set';

ALTER TABLE public.account_logo_requests
  DROP CONSTRAINT account_logo_requests_pending_has_image_check,
  ADD CONSTRAINT account_logo_requests_logo_change_check
    CHECK (logo_change IS NULL OR logo_change IN ('set', 'remove')),
  ADD CONSTRAINT account_logo_requests_brand_color_check
    CHECK (brand_color IS NULL OR (color_change AND brand_color ~ '^#[0-9a-f]{6}$')),
  ADD CONSTRAINT account_logo_requests_has_change_check
    CHECK (logo_change IS NOT NULL OR color_change),
  ADD CONSTRAINT account_logo_requests_image_check
    CHECK (
      CASE WHEN status = 'pending' AND logo_change IS NOT DISTINCT FROM 'set'
        THEN data IS NOT NULL AND mime IS NOT NULL
        ELSE data IS NULL AND mime IS NULL
      END
    );

-- Down Migration

-- Requests without an image can't be expressed in the old table.
DELETE FROM public.account_logo_requests WHERE logo_change IS DISTINCT FROM 'set';
ALTER TABLE public.account_logo_requests
  DROP CONSTRAINT IF EXISTS account_logo_requests_image_check,
  DROP CONSTRAINT IF EXISTS account_logo_requests_has_change_check,
  DROP CONSTRAINT IF EXISTS account_logo_requests_brand_color_check,
  DROP CONSTRAINT IF EXISTS account_logo_requests_logo_change_check,
  DROP COLUMN IF EXISTS brand_color,
  DROP COLUMN IF EXISTS color_change,
  DROP COLUMN IF EXISTS logo_change,
  ADD CONSTRAINT account_logo_requests_pending_has_image_check
    CHECK (status <> 'pending' OR (data IS NOT NULL AND mime IS NOT NULL));
