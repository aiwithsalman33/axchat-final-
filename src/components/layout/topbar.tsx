"use client";

import { useState, useSyncExternalStore } from "react";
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
import { ProfileMenu } from "./profile-menu";

const noopSubscribe = () => () => {};
/** "⌘K" on Apple platforms, "Ctrl K" elsewhere (and on the server). */
function useShortcutLabel() {
  return useSyncExternalStore(
    noopSubscribe,
    () => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K"),
    () => "Ctrl K"
  );
}

/**
 * The 56px top bar: page title, global search (button + Ctrl/⌘K
 * palette), WhatsApp number switcher (only with 2+ numbers), the
 * notifications bell, "+ New" and the account menu. Below lg the logo
 * mark leads; on phones search and "+ New" shrink to icons and the
 * account menu moves to the "More" sheet. There is no light/dark switch:
 * the user panel is always light.
 */
export function Topbar({ unreadNotifications }: { unreadNotifications: number }) {
  const t = useTranslations("Shell");
  const pathname = usePathname();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const shortcut = useShortcutLabel();
  const entry = entryFor(pathname);
  const SearchIcon = ICONS.search;

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-card/95 px-4 backdrop-blur-sm lg:h-(--topbar-h) lg:gap-3 lg:px-8">
      <Link
        href="/dashboard"
        aria-label={t("homeLink")}
        className="-ml-1 flex size-10 shrink-0 items-center justify-center rounded-md lg:hidden"
      >
        <WorkspaceMark className="size-7" />
      </Link>
      <h1 className="min-w-0 flex-1 truncate text-h3 text-foreground md:w-44 md:flex-none">
        {entry ? t(`title.${entry.title}`) : ""}
      </h1>

      <button
        type="button"
        onClick={() => setPaletteOpen(true)}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
        className="hidden h-9.5 w-full max-w-sm items-center gap-2 rounded-xl border border-border bg-card-2 px-3.5 text-sm text-muted-foreground shadow-soft transition-colors hover:border-primary-soft-2 hover:bg-card hover:text-foreground md:flex"
      >
        <SearchIcon className="size-4.5 shrink-0" aria-hidden />
        <span className="flex-1 truncate text-left">{t("search.placeholderShort")}</span>
        <kbd className="rounded-sm border border-border bg-card-2 px-1.5 py-px font-sans text-2xs font-medium text-muted-foreground">
          {shortcut}
        </kbd>
      </button>
      <IconButton
        label={t("search.open")}
        icon={<SearchIcon />}
        onClick={() => setPaletteOpen(true)}
        className="md:hidden"
        aria-haspopup="dialog"
      />

      <div className="hidden flex-1 md:block" />
      <ConnectedNumberSwitcher />
      <NotificationsPopover unread={unreadNotifications} />
      <div className="hidden sm:block">
        <NewMenu />
      </div>
      <div className="sm:hidden">
        <NewMenu compact />
      </div>
      <div className="hidden md:block">
        <ProfileMenu variant="avatar" />
      </div>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </header>
  );
}
