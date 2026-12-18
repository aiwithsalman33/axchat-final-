"use client";

import { useCallback } from "react";

import { useAuth } from "@/hooks/use-auth";
import { hasFeature, type Feature } from "@/lib/auth/features";

/**
 * Which features the signed-in member can see (src/lib/auth/features.ts).
 * While the profile loads every feature counts as visible, so the
 * navigation doesn't flicker; pages are gated by <FeatureGate>, which
 * waits for the profile.
 */
export function useFeatures() {
  const { profile, accountRole, profileLoading } = useAuth();
  const allowed = profile?.allowed_features ?? null;
  const canSee = useCallback(
    (feature: Feature | undefined | null) =>
      !feature || profileLoading || hasFeature(accountRole, allowed, feature),
    [accountRole, allowed, profileLoading],
  );
  return { canSee, loading: profileLoading };
}
