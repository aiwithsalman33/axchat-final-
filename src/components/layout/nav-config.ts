import {
  Bell,
  Bot,
  ChartColumn,
  ClipboardList,
  Kanban,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Magnet,
  Megaphone,
  MessageSquare,
  Phone,
  Plus,
  Route,
  Search,
  Settings,
  ShieldCheck,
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
  home: LayoutDashboard,
  inbox: MessageSquare,
  contacts: Users,
  leads: Magnet,
  forms: ClipboardList,
  deals: Kanban,
  broadcasts: Megaphone,
  ads: ChartColumn,
  automations: Zap,
  flows: Route,
  aiAgent: Bot,
  settings: Settings,
  notifications: Bell,
  search: Search,
  create: Plus,
  phoneNumber: Phone,
  profile: User,
  support: LifeBuoy,
  admin: ShieldCheck,
  signOut: LogOut,
  /** Someone handed you a conversation. */
  conversationAssigned: UserPlus,
  /** Someone handed you a lead. */
  leadAssigned: UserCheck,
} as const satisfies Record<string, LucideIcon>;

/**
 * The user panel's navigation, in one place: the desktop sidebar, the
 * mobile tab bar + "More" sheet, the top bar title and the command
 * palette's "Pages" group all read from here.
 *
 * `nav` keys live under Shell.nav (short labels for the mobile tab
 * bar); `title` keys under Shell.title (the sidebar and the top bar
 * heading). `group` places an entry in a sidebar section
 * (Shell.navGroup); entries without one sit at the top.
 */
export interface NavEntry {
  href: string;
  nav: string;
  title: string;
  icon: LucideIcon;
  group?: NavGroup;
  /** Hidden for members who don't have this feature (features.ts). */
  feature?: Feature;
}

export type NavGroup = "crm" | "marketing" | "automation";
export const NAV_GROUPS: readonly NavGroup[] = ["crm", "marketing", "automation"];

export const PRIMARY_NAV: NavEntry[] = [
  { href: "/dashboard", nav: "home", title: "home", icon: ICONS.home },
  { href: "/inbox", nav: "inbox", title: "inbox", icon: ICONS.inbox, feature: "inbox" },
  { href: "/contacts", nav: "contacts", title: "contacts", icon: ICONS.contacts, feature: "contacts" },
  { href: "/leads", nav: "leads", title: "leads", icon: ICONS.leads, group: "crm", feature: "leads" },
  { href: "/forms", nav: "forms", title: "forms", icon: ICONS.forms, group: "crm", feature: "forms" },
  { href: "/pipelines", nav: "deals", title: "deals", icon: ICONS.deals, group: "crm", feature: "deals" },
  { href: "/broadcasts", nav: "broadcasts", title: "broadcasts", icon: ICONS.broadcasts, group: "marketing", feature: "broadcasts" },
  { href: "/ads", nav: "ads", title: "ads", icon: ICONS.ads, group: "marketing", feature: "ads" },
  { href: "/automations", nav: "automate", title: "automations", icon: ICONS.automations, group: "automation", feature: "automations" },
  { href: "/flows", nav: "flows", title: "flows", icon: ICONS.flows, group: "automation", feature: "flows" },
  { href: "/agents", nav: "aiAgent", title: "aiAgent", icon: ICONS.aiAgent, group: "automation", feature: "agents" },
];

export const SETTINGS_NAV: NavEntry = {
  href: "/settings",
  nav: "settings",
  title: "settings",
  icon: ICONS.settings,
};

/** Reached from the bell (desktop) or the More sheet (mobile). */
export const NOTIFICATIONS_NAV: NavEntry = {
  href: "/notifications",
  nav: "notifications",
  title: "notifications",
  icon: ICONS.notifications,
};

/** Mobile bottom tabs, in order; everything else lives under "More". */
export const MOBILE_TABS = ["/dashboard", "/inbox", "/contacts", "/pipelines"] as const;

export const ALL_NAV: NavEntry[] = [...PRIMARY_NAV, NOTIFICATIONS_NAV, SETTINGS_NAV];

export function isActive(href: string, pathname: string): boolean {
  return pathname === href || pathname.startsWith(href + "/");
}

/** The entry whose section the path is in (for the top bar title). */
export function entryFor(pathname: string): NavEntry | undefined {
  return ALL_NAV.find((e) => isActive(e.href, pathname));
}

/**
 * Pages that fill the viewport below the top bar and manage their own
 * scrolling (three-pane inbox, the flow canvas). Everything else
 * scrolls with the document.
 */
export function isFillRoute(pathname: string): boolean {
  if (pathname === "/inbox" || pathname.startsWith("/inbox/")) return true;
  // /flows/<id> is the editor; /flows/<id>/runs is a normal page.
  return /^\/flows\/[^/]+\/?$/.test(pathname);
}
