import {
  Coins,
  Cpu,
  FileText,
  ImageIcon,
  Inbox,
  KeyRound,
  LayoutGrid,
  LifeBuoy,
  Megaphone,
  PlugZap,
  Shield,
  Shuffle,
  Tags,
  User,
  UsersRound,
  Zap,
  type LucideIcon,
} from 'lucide-react';

/**
 * Settings information architecture for the redesigned page.
 *
 * The flat tab strip became a grouped left rail with a new Overview
 * landing. The URL query param stays `?tab=` (deep-linkable, and it
 * keeps the existing links in sidebar.tsx / header.tsx working) — we
 * just map the old values onto the new sections.
 */
export const SETTINGS_SECTIONS = [
  'overview',
  'profile',
  'security',
  'logo',
  'whatsapp',
  'meta',
  'ai-model',
  'templates',
  'quick-replies',
  'inbox',
  'fields',
  'deals',
  'members',
  'assignment',
  'api',
  'support',
] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export const DEFAULT_SECTION: SettingsSection = 'overview';

/** Rail grouping. `adminOnly` items are hidden for non-admins. */
export interface SectionMeta {
  id: SettingsSection;
  label: string;
  icon: LucideIcon;
  group: 'top' | 'account' | 'workspace' | 'developer' | 'help';
}

export const SECTION_META: Record<SettingsSection, SectionMeta> = {
  overview: { id: 'overview', label: 'Overview', icon: LayoutGrid, group: 'top' },
  profile: { id: 'profile', label: 'Your profile', icon: User, group: 'account' },
  security: { id: 'security', label: 'Login & security', icon: Shield, group: 'account' },
  logo: { id: 'logo', label: 'Logo & theme', icon: ImageIcon, group: 'workspace' },
  whatsapp: { id: 'whatsapp', label: 'WhatsApp', icon: PlugZap, group: 'workspace' },
  meta: { id: 'meta', label: 'Meta Ads & Leads', icon: Megaphone, group: 'workspace' },
  'ai-model': { id: 'ai-model', label: 'AI model', icon: Cpu, group: 'workspace' },
  templates: { id: 'templates', label: 'Templates', icon: FileText, group: 'workspace' },
  'quick-replies': { id: 'quick-replies', label: 'Quick replies', icon: Zap, group: 'workspace' },
  inbox: { id: 'inbox', label: 'Inbox', icon: Inbox, group: 'workspace' },
  fields: { id: 'fields', label: 'Fields & tags', icon: Tags, group: 'workspace' },
  deals: { id: 'deals', label: 'Deals & currency', icon: Coins, group: 'workspace' },
  members: { id: 'members', label: 'Team members', icon: UsersRound, group: 'workspace' },
  assignment: { id: 'assignment', label: 'Auto-assign', icon: Shuffle, group: 'workspace' },
  api: { id: 'api', label: 'API keys', icon: KeyRound, group: 'developer' },
  support: { id: 'support', label: 'Help & support', icon: LifeBuoy, group: 'help' },
};

export const RAIL_GROUPS: { label: string | null; group: SectionMeta['group'] }[] = [
  { label: null, group: 'top' },
  { label: 'Account', group: 'account' },
  { label: 'Workspace', group: 'workspace' },
  { label: 'Developer', group: 'developer' },
  { label: 'Help', group: 'help' },
  // Billing joins here when it exists.
];

function isSection(value: string | null): value is SettingsSection {
  return !!value && (SETTINGS_SECTIONS as readonly string[]).includes(value);
}

/**
 * Resolve a raw `?tab=` value to a section. Legacy tabs from the old
 * flat layout collapse onto their new home (Tags + Custom fields → the
 * merged "Fields & tags" section). Anything unknown falls back to the
 * Overview landing.
 */
export function resolveSection(raw: string | null): SettingsSection {
  if (raw === 'tags' || raw === 'custom-fields') return 'fields';
  // The Appearance section (theme + mode) was removed in the user-panel
  // redesign; old links land on the Overview.
  if (raw === 'appearance') return DEFAULT_SECTION;
  if (isSection(raw)) return raw;
  return DEFAULT_SECTION;
}

/** The segments along the top of Settings, each with the sections under it. */
export const SEGMENTS = [
  { id: 'overview', sections: ['overview'] },
  { id: 'integrations', sections: ['whatsapp', 'meta', 'ai-model'] },
  { id: 'account', sections: ['profile', 'logo', 'security'] },
  { id: 'team', sections: ['members', 'assignment'] },
  { id: 'workspace', sections: ['quick-replies', 'inbox', 'fields', 'deals'] },
  { id: 'developer', sections: ['api'] },
  { id: 'help', sections: ['support'] },
] as const satisfies readonly { id: string; sections: readonly SettingsSection[] }[];

export type SegmentId = (typeof SEGMENTS)[number]['id'];

export function segmentOf(section: SettingsSection): (typeof SEGMENTS)[number] {
  return SEGMENTS.find((s) => (s.sections as readonly SettingsSection[]).includes(section)) ?? SEGMENTS[0];
}
