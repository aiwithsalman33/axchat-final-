"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";

import { IconButton } from "@/components/ui/icon-button";
import { WorkspaceMark, useWorkspaceTitle } from "@/components/workspace-logo";
import { useAuth } from "@/hooks/use-auth";
import { useRailCollapsed } from "@/hooks/use-rail-collapsed";
import { cn } from "@/lib/utils";
import { useFeatures } from "@/hooks/use-features";
import { ICONS, PRIMARY_NAV, SECONDARY_NAV, isActive, type NavEntry } from "./nav-config";
import { ProfileRow } from "./profile-row";

/** Hidden visually (kept for screen readers) when the rail is collapsed. */
const LABEL = "in-data-[rail=collapsed]:sr-only";

const itemClass = (active: boolean) =>
  cn(
    "group relative flex h-9.5 items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-150 in-data-[rail=collapsed]:justify-center in-data-[rail=collapsed]:px-0",
    active
      ? "bg-primary-soft font-medium text-primary-soft-foreground"
      : "font-medium text-foreground/85 hover:bg-secondary hover:text-foreground"
  );

function SidebarLink({ entry, pathname, badge }: { entry: NavEntry; pathname: string; badge?: number }) {
  const t = useTranslations("Shell");
  const active = isActive(entry.href, pathname);
  const Icon = entry.icon;
  const title = t(`title.${entry.title}`);
  return (
    <Link href={entry.href} aria-current={active ? "page" : undefined} title={title} className={itemClass(active)}>
      <Icon className="size-4.5 shrink-0 stroke-[1.75]" aria-hidden />
      <span className={cn("min-w-0 flex-1 truncate", LABEL)}>{title}</span>
      {badge ? (
        <>
          <span
            aria-hidden
            className="min-w-5 rounded-full bg-primary px-1.5 text-center text-2xs leading-5 font-semibold text-primary-foreground tabular-nums in-data-[rail=collapsed]:absolute in-data-[rail=collapsed]:top-0 in-data-[rail=collapsed]:right-0 in-data-[rail=collapsed]:min-w-4 in-data-[rail=collapsed]:px-1 in-data-[rail=collapsed]:leading-4"
          >
            {badge > 99 ? "99+" : badge}
          </span>
          <span className="sr-only">{t("unreadChats", { count: badge })}</span>
        </>
      ) : null}
    </Link>
  );
}

/**
 * "Team: Axxeler [Change]". Change opens the workspace's logo and theme;
 * it is for admins and owners, since everyone else can only look at that
 * page. Hidden when the rail is collapsed.
 */
function TeamBox() {
  const t = useTranslations("Shell");
  const { account, canEditSettings } = useAuth();
  if (!account?.name) return null;
  return (
    <div className="mx-3 mb-3 flex min-h-12 items-center gap-2 rounded-lg border border-border bg-card py-2 pr-2 pl-3.5 in-data-[rail=collapsed]:hidden">
      <p className="min-w-0 flex-1 truncate text-2sm font-medium text-foreground" title={account.name}>
        {t.rich("workspaceCard.team", { name: account.name, b: (c) => <span className="font-semibold">{c}</span> })}
      </p>
      {canEditSettings ? (
        <Link
          href="/settings?tab=logo"
          aria-label={t("workspaceCard.changeLabel")}
          className="shrink-0 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary-soft-2 hover:bg-primary-soft hover:text-primary-soft-foreground"
        >
          {t("workspaceCard.change")}
        </Link>
      ) : null}
    </div>
  );
}

/**
 * Desktop navigation (lg+): a white sidebar beside the page. Logo and the
 * collapse button, the everyday pages, a hairline, reports / settings /
 * help, then the team box and who is signed in. Collapsed, it narrows to
 * icons (names become tooltips and stay for screen readers). Hidden below
 * lg, where the bottom tab bar takes over. `unread` (chats) comes from
 * the shell, which subscribes once.
 */
export function Rail({ unread }: { unread: number }) {
  const t = useTranslations("Shell");
  const tSidebar = useTranslations("Sidebar");
  const pathname = usePathname();
  const [collapsed, toggleCollapsed] = useRailCollapsed();
  const title = useWorkspaceTitle();
  const { user } = useAuth();
  const { canSee } = useFeatures();

  const renderEntry = (entry: NavEntry) => (
    <li key={entry.href}>
      <SidebarLink entry={entry} pathname={pathname} badge={entry.href === "/inbox" ? unread : undefined} />
    </li>
  );

  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-(--rail-w) flex-col border-r border-sidebar-border bg-sidebar lg:flex">
      <div className="flex h-17 shrink-0 items-center gap-2 border-b border-sidebar-border pr-3 pl-4 in-data-[rail=collapsed]:h-auto in-data-[rail=collapsed]:flex-col in-data-[rail=collapsed]:px-0 in-data-[rail=collapsed]:py-3">
        <Link
          href="/dashboard"
          aria-label={t("homeLink")}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md p-1 text-foreground"
        >
          <WorkspaceMark className="size-8" />
          <span className={cn("min-w-0 truncate text-h3 font-bold", LABEL)}>{title}</span>
        </Link>
        <IconButton
          size="sm"
          label={collapsed ? t("expandSidebar") : t("collapseSidebar")}
          title={collapsed ? t("expandSidebar") : t("collapseSidebar")}
          icon={collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          onClick={toggleCollapsed}
          className="text-muted-foreground"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <nav aria-label={t("primaryNav")}>
          <ul className="space-y-px">{PRIMARY_NAV.filter((e) => canSee(e.feature)).map(renderEntry)}</ul>
        </nav>
        <nav aria-label={t("secondaryNav")} className="mt-3 border-t border-sidebar-border pt-3">
          <ul className="space-y-px">
            {SECONDARY_NAV.filter((e) => canSee(e.feature)).map(renderEntry)}
            {user?.platform_admin ? (
              <li>
                <Link href="/admin" title={tSidebar("adminPanel")} className={itemClass(false)}>
                  <ICONS.admin className="size-4.5 shrink-0 stroke-[1.75]" aria-hidden />
                  <span className={cn("min-w-0 flex-1 truncate", LABEL)}>{tSidebar("adminPanel")}</span>
                </Link>
              </li>
            ) : null}
          </ul>
        </nav>
      </div>
      <TeamBox />
      <div className="border-t border-sidebar-border px-3 py-3 in-data-[rail=collapsed]:px-1">
        <ProfileRow />
      </div>
    </aside>
  );
}
