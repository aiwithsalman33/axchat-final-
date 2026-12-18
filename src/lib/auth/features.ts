/**
 * Features a workspace's owner (or an admin) can turn on or off for each
 * staff member (account_members.allowed_features, migration 0038).
 *
 * `null` means every feature: existing members, and anyone invited with
 * "All features". The owner always has everything. Home, notifications
 * and settings are always available (settings has its own role checks).
 *
 * This decides what the app shows a member: the sidebar, mobile tabs,
 * search, the "New" menu and which pages open. It works alongside roles,
 * which decide what they may change.
 */
import type { AccountRole } from '@/lib/auth/roles';

export const FEATURES = [
  'inbox',
  'contacts',
  'leads',
  'forms',
  'deals',
  'broadcasts',
  'ads',
  'automations',
  'flows',
  'agents',
] as const;

export type Feature = (typeof FEATURES)[number];

/** Each feature's pages (the path and everything under it). */
export const FEATURE_PATHS: Record<Feature, string> = {
  inbox: '/inbox',
  contacts: '/contacts',
  leads: '/leads',
  forms: '/forms',
  deals: '/pipelines',
  broadcasts: '/broadcasts',
  ads: '/ads',
  automations: '/automations',
  flows: '/flows',
  agents: '/agents',
};

export function isFeature(v: unknown): v is Feature {
  return typeof v === 'string' && (FEATURES as readonly string[]).includes(v);
}

/**
 * A request body's feature list: `null` (all features) or the known keys,
 * de-duplicated and in FEATURES order. Returns `undefined` when the value
 * isn't a valid list, so the caller can answer 400.
 */
export function parseFeatures(v: unknown): Feature[] | null | undefined {
  if (v === null) return null;
  if (!Array.isArray(v) || v.length > 32 || !v.every(isFeature)) return undefined;
  const set = new Set<Feature>(v);
  const list = FEATURES.filter((f) => set.has(f));
  return list.length === FEATURES.length ? null : list;
}

/** Whether a member with this role and feature list can use `feature`. */
export function hasFeature(
  role: AccountRole | null | undefined,
  allowed: readonly string[] | null | undefined,
  feature: Feature
): boolean {
  if (role === 'owner' || allowed == null) return true;
  return allowed.includes(feature);
}

/** The feature whose pages contain `pathname`, if any. */
export function featureForPath(pathname: string): Feature | null {
  for (const f of FEATURES) {
    const base = FEATURE_PATHS[f];
    if (pathname === base || pathname.startsWith(`${base}/`)) return f;
  }
  return null;
}
