"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronsLeft, ChevronsRight } from "lucide-react";

import { WorkspaceMark, useWorkspaceTitle } from "@/components/workspace-logo";
import { useAuth } from "@/hooks/use-auth";
import { useRailCollapsed } from "@/hooks/use-rail-collapsed";
import { cn } from "@/lib/utils";
import { useFeatures } from "@/hooks/use-features";
import { NAV_GROUPS, PRIMARY_NAV, SETTINGS_NAV, isActive, type NavEntry } from "./nav-config";
import { ProfileMenu } from "./profile-menu";

/** Hidden visually (kept for screen readers) when the rail is collapsed. */
const LABEL = "in-data-[rail=collapsed]:sr-only";

function SidebarLink({ entry, pathname, badge }: { entry: NavEntry; pathname: string; badge?: number }) {
  const t = useTranslations("Shell");
  const active = isActive(entry.href, pathname);
  const Icon = entry.icon;
  const title = t(`title.${entry.title}`);
  return (
    <Link
      href={entry.href}
      aria-current={active ? "page" : undefined}
      title={title}
      className={cn(
        "group relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-[color,background-color,border-color,box-shadow] duration-150 in-data-[rail=collapsed]:justify-center in-data-[rail=collapsed]:px-0",
        active
          ? "border border-primary-soft-2 bg-primary-soft font-semibold text-primary-soft-foreground shadow-[0_1px_3px_rgb(99_85_235/0.08)]"
          : "border border-transparent font-medium text-foreground/80 hover:bg-secondary hover:text-foreground"
      )}
    >
      <Icon
        className={cn("size-4.5 shrink-0", !active && "text-muted-foreground group-hover:text-foreground")}
        aria-hidden
      />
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
 * Which workspace this is, with a way to its logo and theme. "Change" is
 * for admins and owners: everyone else can only look at that page. Hidden
 * when the rail is collapsed (the account menu still names the workspace).
 */
function WorkspaceCard() {
  const t = useTranslations("Shell");
  const { account, canEditSettings } = useAuth();
  if (!account?.name) return null;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-card-2 px-3 py-2.5 in-data-[rail=collapsed]:hidden">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted-foreground">{t("profile.workspace")}</p>
        <p className="truncate text-sm font-semibold text-foreground" title={account.name}>
          {account.name}
        </p>
      </div>
      {canEditSettings ? (
        <Link
          href="/settings?tab=logo"
          aria-label={t("workspaceCard.changeLabel")}
          className="shrink-0 rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground shadow-soft transition-colors hover:border-primary-soft-2 hover:bg-primary-soft hover:text-primary-soft-foreground"
        >
          {t("workspaceCard.change")}
        </Link>
      ) : null}
    </div>
  );
}

/**
 * Desktop navigation (lg+): a white sidebar beside the grey page. Product
 * name, the sections in groups separated by hairlines (the everyday pages,
 * CRM, Marketing, Automation, Settings), then the workspace card, the
 * account menu and the collapse button. The active section is a tint of
 * the accent colour. Collapsed, it narrows to icons (names become tooltips
 * and stay for screen readers). Hidden below lg, where the bottom tab bar takes over.
 * `unread` (chats) comes from the shell, which subscribes once.
 */
export function Rail({ unread }: { unread: number }) {
  const t = useTranslations("Shell");
  const pathname = usePathname();
  const [collapsed, toggleCollapsed] = useRailCollapsed();
  const title = useWorkspaceTitle();
  const { canSee } = useFeatures();
  const visible = PRIMARY_NAV.filter((e) => canSee(e.feature));
  const top = visible.filter((e) => !e.group);

  const renderEntry = (entry: NavEntry) => (
    <li key={entry.href}>
      <SidebarLink entry={entry} pathname={pathname} badge={entry.href === "/inbox" ? unread : undefined} />
    </li>
  );

  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-(--rail-w) flex-col border-r border-sidebar-border bg-sidebar lg:flex">
      <div className="flex h-(--topbar-h) shrink-0 items-center border-b border-sidebar-border px-4 in-data-[rail=collapsed]:justify-center in-data-[rail=collapsed]:px-0">
        <Link
          href="/dashboard"
          aria-label={t("homeLink")}
          className="flex items-center gap-2.5 rounded-md p-1 text-foreground"
        >
          <WorkspaceMark className="size-7" />
          <span className={cn("min-w-0 truncate text-md font-semibold", LABEL)}>{title}</span>
        </Link>
      </div>
      <nav aria-label={t("primaryNav")} className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <ul className="space-y-0.5">{top.map(renderEntry)}</ul>
          {NAV_GROUPS.map((group) => {
            const entries = visible.filter((e) => e.group === group);
            const labelId = `nav-group-${group}`;
            if (entries.length === 0) return null;
            return (
              <div key={group} className="mt-2 border-t border-sidebar-border pt-2">
                <p
                  id={labelId}
                  className={cn("px-3 py-1 text-xs font-medium text-muted-foreground", LABEL)}
                >
                  {t(`navGroup.${group}`)}
                </p>
                <ul aria-labelledby={labelId} className="space-y-0.5">
                  {entries.map(renderEntry)}
                </ul>
              </div>
            );
          })}
          <ul className="mt-2 border-t border-sidebar-border pt-2">{renderEntry(SETTINGS_NAV)}</ul>
        </div>
        <div className="space-y-1 border-t border-sidebar-border p-3">
          <WorkspaceCard />
          <ProfileMenu />
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? t("expandSidebar") : t("collapseSidebar")}
            title={collapsed ? t("expandSidebar") : t("collapseSidebar")}
            className="flex h-8 w-full items-center gap-2 rounded-lg px-3 text-2sm text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground in-data-[rail=collapsed]:justify-center in-data-[rail=collapsed]:px-0"
          >
            {collapsed ? <ChevronsRight className="size-4.5" aria-hidden /> : <ChevronsLeft className="size-4.5" aria-hidden />}
            <span className={LABEL}>{t("collapse")}</span>
          </button>
        </div>
      </nav>
    </aside>
  );
}
