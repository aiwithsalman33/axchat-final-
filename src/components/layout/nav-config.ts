import {
  Bell,
  BookOpen,
  Bot,
  ChartColumn,
  ChartLine,
  CodeXml,
  FileCheck,
  FileText,
  Filter,
  GitPullRequest,
  CircleHelp,
  LogOut,
  Megaphone,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Tag,
  User,
  UserCheck,
  UserPlus,
  Users,
  Zap,
  type LucideIcon,
} from "lucide-react";

import type { Feature } from "@/lib/auth/features";

/**
 * One icon per concept, for the whole app. Use these instead of picking
 * an icon where it is drawn, so a lead or a contact looks the same in the
 * sidebar, the menus, search results and notifications.
 */
export const ICONS = {
  home: ChartLine,
  inbox: MessageCircle,
  contacts: Users,
  leads: Filter,
  forms: FileText,
  deals: Tag,
  broadcasts: Megaphone,
  templates: FileCheck,
  ads: ChartColumn,
  automations: Zap,
  flows: GitPullRequest,
  aiAgent: Bot,
  settings: Settings,
  notifications: Bell,
  search: Search,
  create: Plus,
  phoneNumber: Phone,
  profile: User,
  support: CircleHelp,
  guide: BookOpen,
  developer: CodeXml,
  admin: ShieldCheck,
  signOut: LogOut,
  /** Someone handed you a conversation. */
  conversationAssigned: UserPlus,
  /** Someone handed you a lead. */
  leadAssigned: UserCheck,
} as const satisfies Record<string, LucideIcon>;

/**
 * The user panel's navigation, in one place: the desktop sidebar, the
 * mobile tab bar + "More" sheet, the page heading and the command
 * palette's "Pages" group all read from here.
 *
 * `nav` keys live under Shell.nav (short labels for the mobile tab
 * bar); `title` keys under Shell.title (the sidebar). The page heading is
 * the title too, unless the entry sets `heading` (Shell.heading).
 */
export interface NavEntry {
  href: string;
  nav: string;
  title: string;
  heading?: string;
  icon: LucideIcon;
  /** Hidden for members who don't have this feature (features.ts). */
  feature?: Feature;
}

/** The daily work: the sidebar's main list. */
export const PRIMARY_NAV: NavEntry[] = [
  { href: "/dashboard", nav: "home", title: "home", icon: ICONS.home },
  { href: "/inbox", nav: "inbox", title: "inbox", icon: ICONS.inbox, feature: "inbox" },
  { href: "/contacts", nav: "contacts", title: "contacts", icon: ICONS.contacts, feature: "contacts" },
  { href: "/leads", nav: "leads", title: "leads", icon: ICONS.leads, feature: "leads" },
  { href: "/forms", nav: "forms", title: "forms", icon: ICONS.forms, feature: "forms" },
  { href: "/pipelines", nav: "deals", title: "deals", heading: "deals", icon: ICONS.deals, feature: "deals" },
  { href: "/broadcasts", nav: "broadcasts", title: "broadcasts", heading: "broadcasts", icon: ICONS.broadcasts, feature: "broadcasts" },
  { href: "/templates", nav: "templates", title: "templates", icon: ICONS.templates },
  { href: "/automations", nav: "automate", title: "automations", icon: ICONS.automations, feature: "automations" },
  { href: "/flows", nav: "flows", title: "flows", icon: ICONS.flows, feature: "flows" },
  { href: "/agents", nav: "aiAgent", title: "aiAgent", icon: ICONS.aiAgent, feature: "agents" },
];

/** Below the hairline: reports, settings and help. */
export const SECONDARY_NAV: NavEntry[] = [
  { href: "/ads", nav: "ads", title: "ads", icon: ICONS.ads, feature: "ads" },
  { href: "/guide", nav: "guide", title: "guide", icon: ICONS.guide },
  { href: "/settings", nav: "settings", title: "settings", icon: ICONS.settings },
  { href: "/settings?tab=support", nav: "support", title: "support", icon: ICONS.support },
  { href: "/settings?tab=api", nav: "developer", title: "developer", icon: ICONS.developer },
];

/** Reached from the bell (desktop) or the More sheet (mobile). */
export const NOTIFICATIONS_NAV: NavEntry = {
  href: "/notifications",
  nav: "notifications",
  title: "notifications",
  icon: ICONS.notifications,
};

/** Mobile bottom tabs, in order; everything else lives under "More". */
export const MOBILE_TABS = ["/dashboard", "/inbox", "/contacts", "/pipelines"] as const;

export const ALL_NAV: NavEntry[] = [...PRIMARY_NAV, ...SECONDARY_NAV, NOTIFICATIONS_NAV];

export function isActive(href: string, pathname: string): boolean {
  return pathname === href || pathname.startsWith(href + "/");
}

/** The entry whose section the path is in (for the page heading). */
export function entryFor(pathname: string): NavEntry | undefined {
  return ALL_NAV.find((e) => isActive(e.href, pathname));
}

/**
 * The flow editor takes the whole window: no sidebar, no page heading
 * (it has its own header). /flows/<id>/runs is a normal page.
 */
export function isEditorRoute(pathname: string): boolean {
  return /^\/flows\/[^/]+\/?$/.test(pathname);
}

/**
 * Pages that fill the viewport and manage their own scrolling (the
 * inbox's columns, the flow canvas). Everything else scrolls with the
 * document.
 */
export function isFillRoute(pathname: string): boolean {
  return pathname === "/inbox" || pathname.startsWith("/inbox/") || isEditorRoute(pathname);
}
