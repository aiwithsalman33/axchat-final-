-- Up Migration
--
-- Which parts of the app a staff member can see.
--
-- The main user (or an admin) of a workspace chooses, per member, which
-- features show up for them: inbox, contacts, leads, forms, deals,
-- broadcasts, ads, automations, flows, AI agents. NULL means every
-- feature (all existing members keep everything). The owner always has
-- every feature. Keys are validated by the app (src/lib/auth/features.ts).
--
--   * account_members.allowed_features      the member's features.
--   * account_invitations.allowed_features  chosen when inviting; given
--     to the person when the invitation is redeemed.
--
-- Members can update their own row (profile name, avatar), so the
-- privilege guard now also stops them from changing their features:
-- only the server, after checking the caller is an owner or admin of
-- that workspace, writes them.

ALTER TABLE public.account_members
  ADD COLUMN allowed_features text[],
  ADD CONSTRAINT account_members_allowed_features_check
    CHECK (allowed_features IS NULL OR cardinality(allowed_features) <= 32);

ALTER TABLE public.account_invitations
  ADD COLUMN allowed_features text[],
  ADD CONSTRAINT account_invitations_allowed_features_check
    CHECK (allowed_features IS NULL OR cardinality(allowed_features) <= 32);

COMMENT ON COLUMN public.account_members.allowed_features IS
  'Features this member can see; NULL = all. Ignored for the owner (0038).';
COMMENT ON COLUMN public.account_invitations.allowed_features IS
  'Features the invited person gets when they join; NULL = all (0038).';

-- The compatibility view is SELECT * frozen at creation: add the column.
CREATE OR REPLACE VIEW public.profiles
  WITH (security_invoker = true)
  AS SELECT * FROM public.account_members;

CREATE OR REPLACE FUNCTION public.enforce_profile_privilege_columns() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF current_user <> 'wacrm_app' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    RAISE EXCEPTION
      'profiles are created by the signup trigger; they cannot be inserted directly'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.account_role IS DISTINCT FROM OLD.account_role
     OR NEW.account_id IS DISTINCT FROM OLD.account_id
  THEN
    RAISE EXCEPTION
      'account_role and account_id cannot be changed directly; use the account member/invitation RPCs'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.allowed_features IS DISTINCT FROM OLD.allowed_features THEN
    RAISE EXCEPTION
      'allowed_features is set by a workspace owner or admin through the members API'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

-- redeem_invitation() (SECURITY DEFINER) marks the invitation accepted
-- and moves the person into the workspace; hand them the invitation's
-- features at that moment. Never for writes made directly by app users.
CREATE FUNCTION public.account_invitation_apply_features() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF current_user <> 'wacrm_app'
     AND OLD.accepted_at IS NULL AND NEW.accepted_at IS NOT NULL
     AND NEW.accepted_by_user_id IS NOT NULL
  THEN
    UPDATE public.account_members
       SET allowed_features = NEW.allowed_features
     WHERE user_id = NEW.accepted_by_user_id
       AND account_id = NEW.account_id
       AND account_role <> 'owner';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER account_invitation_apply_features
  AFTER UPDATE OF accepted_at ON public.account_invitations
  FOR EACH ROW EXECUTE FUNCTION public.account_invitation_apply_features();

-- Down Migration

DROP TRIGGER IF EXISTS account_invitation_apply_features ON public.account_invitations;
DROP FUNCTION IF EXISTS public.account_invitation_apply_features();

CREATE OR REPLACE FUNCTION public.enforce_profile_privilege_columns() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF current_user <> 'wacrm_app' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    RAISE EXCEPTION
      'profiles are created by the signup trigger; they cannot be inserted directly'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.account_role IS DISTINCT FROM OLD.account_role
     OR NEW.account_id IS DISTINCT FROM OLD.account_id
  THEN
    RAISE EXCEPTION
      'account_role and account_id cannot be changed directly; use the account member/invitation RPCs'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

DROP VIEW public.profiles;
ALTER TABLE public.account_invitations DROP COLUMN IF EXISTS allowed_features;
ALTER TABLE public.account_members DROP COLUMN IF EXISTS allowed_features;

CREATE VIEW public.profiles
  WITH (security_invoker = true)
  AS SELECT * FROM public.account_members;

REVOKE ALL ON public.profiles FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO wacrm_app, wacrm_service;
COMMENT ON VIEW public.profiles IS
  'Compatibility view over account_members (security_invoker). Do not use in new code.';
