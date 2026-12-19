"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { WorkspaceMark } from "@/components/workspace-logo";
import { IconButton } from "@/components/ui/icon-button";
import { CommandPalette } from "./command-palette";
import { ICONS, entryFor } from "./nav-config";
import { NewMenu } from "./new-menu";
import { NotificationsPopover } from "./notifications-popover";
import { ConnectedNumberSwitcher } from "./number-switcher";
import { PageHeaderSlotsContext, type PageHeaderSlots } from "./page-header";

const ToolsContext = createContext<{ openSearch: () => void; unreadNotifications: number }>({
  openSearch: () => {},
  unreadNotifications: 0,
});

/**
 * One search palette (Ctrl/⌘K) and one unread count, for the header icons
 * wherever they are drawn: the page heading, the phone bar, the inbox.
 */
export function HeaderToolsProvider({
  unreadNotifications,
  children,
}: {
  unreadNotifications: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const value = useMemo(() => ({ openSearch: () => setOpen(true), unreadNotifications }), [unreadNotifications]);
  return (
    <ToolsContext.Provider value={value}>
      {children}
      <CommandPalette open={open} onOpenChange={setOpen} />
    </ToolsContext.Provider>
  );
}

/** Search and notifications. */
export function HeaderTools() {
  const t = useTranslations("Shell");
  const { openSearch, unreadNotifications } = useContext(ToolsContext);
  return (
    <>
      <IconButton
        label={t("search.open")}
        title={`${t("search.open")} (Ctrl K)`}
        icon={<ICONS.search />}
        onClick={openSearch}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
      />
      <NotificationsPopover unread={unreadNotifications} />
    </>
  );
}

/** Phones and tablets (below lg): logo, search, notifications and "+". */
export function MobileBar() {
  const t = useTranslations("Shell");
  return (
    <div className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-card/95 px-4 backdrop-blur-sm lg:hidden">
      <Link
        href="/dashboard"
        aria-label={t("homeLink")}
        className="-ml-1 flex size-10 shrink-0 items-center justify-center rounded-md"
      >
        <WorkspaceMark className="size-7" />
      </Link>
      <div className="flex-1" />
      <HeaderTools />
      <NewMenu />
    </div>
  );
}

/**
 * The page heading, straight on the page background: the section's name
 * (or the title a sub-page gives PageHeader), a line under it, then
 * search, notifications and the page's own actions on the right. Pages fill
 * it through PageHeader; `hidden` keeps only the h1 for screen readers.
 */
export function PageFrame({ hidden = false, children }: { hidden?: boolean; children: ReactNode }) {
  const t = useTranslations("Shell");
  const pathname = usePathname();
  const entry = entryFor(pathname);
  const [back, setBack] = useState<HTMLElement | null>(null);
  const [title, setTitle] = useState<HTMLElement | null>(null);
  const [description, setDescription] = useState<HTMLElement | null>(null);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const slots = useMemo<PageHeaderSlots>(
    () => ({ back, title, description, actions }),
    [back, title, description, actions]
  );
  const heading = entry ? (entry.heading ? t(`heading.${entry.heading}`) : t(`title.${entry.title}`)) : "";

  if (hidden) {
    return (
      <PageHeaderSlotsContext.Provider value={slots}>
        <h1 className="sr-only">{heading}</h1>
        {children}
      </PageHeaderSlotsContext.Provider>
    );
  }

  return (
    <PageHeaderSlotsContext.Provider value={slots}>
      <header className="mb-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-3 lg:mb-7">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <div ref={setBack} className="shrink-0 empty:hidden" />
          <div className="min-w-0">
            <div
              ref={setTitle}
              className="peer flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-h2 font-bold text-foreground empty:hidden sm:text-h1 sm:font-bold"
            />
            <h1 className="truncate text-h2 font-bold text-foreground peer-not-empty:sr-only sm:text-h1 sm:font-bold">
              {heading}
            </h1>
            <div ref={setDescription} className="mt-1 max-w-prose text-sm text-muted-foreground empty:hidden" />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:pt-0.5">
          <div className="hidden items-center gap-1 lg:flex">
            <ConnectedNumberSwitcher />
            <HeaderTools />
          </div>
          <div ref={setActions} className="contents" />
        </div>
      </header>
      {children}
    </PageHeaderSlotsContext.Provider>
  );
}
