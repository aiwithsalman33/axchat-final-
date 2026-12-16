-- Up Migration
--
-- New accounts need a platform admin's approval.
--
-- auth.users.approved_at is NULL until an admin approves the account
-- (/admin/approvals). Without it the session create hook
-- (src/lib/auth/native/auth.ts) refuses every sign-in, the same way it
-- does for disabled_at. Platform admins never need approval.
--
-- Accounts that could already sign in keep working: every user with a
-- verified email, and every platform admin, is approved here. Sign-ups
-- that never confirmed their email have not been used yet, so they go
-- through approval like a new account.

ALTER TABLE auth.users ADD COLUMN approved_at timestamptz;

UPDATE auth.users u
   SET approved_at = now()
 WHERE u.email_verified
    OR EXISTS (SELECT 1 FROM auth.platform_admins p WHERE p.user_id = u.id);

-- Down Migration

ALTER TABLE auth.users DROP COLUMN IF EXISTS approved_at;
