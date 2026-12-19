"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import { ChevronLeft, Search } from "lucide-react";
import { useTranslations } from "next-intl";

import { IconButton } from "@/components/ui/icon-button";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "wacrm:inbox:inboxes-collapsed";
const listeners = new Set<() => void>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

function read() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Whether the agent closed the Inboxes column on this device. */
export function useInboxesCollapsed(): [boolean, (collapsed: boolean) => void] {
  const collapsed = useSyncExternalStore(subscribe, read, () => false);
  const set = useCallback((next: boolean) => {
    try {
      localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Private mode: the column simply stays as it is.
    }
    for (const listener of listeners) listener();
  }, []);
  return [collapsed, set];
}

/** The workspace's WhatsApp numbers, left of the chats. An account has one today. */
export function InboxesPanel({
  name,
  number,
  unread,
  onCollapse,
  className,
}: {
  name: string;
  number: string | null;
  unread: number;
  onCollapse: () => void;
  className?: string;
}) {
  const t = useTranslations("Inbox.inboxes");
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const shown = !term || name.toLowerCase().includes(term) || (number ?? "").toLowerCase().includes(term);
  return (
    <section
      aria-label={t("title")}
      className={cn("h-full w-72 shrink-0 flex-col border-r border-border bg-card", className)}
    >
      <div className="flex h-17 shrink-0 items-center justify-between gap-2 border-b border-border pr-3 pl-5">
        <h2 className="text-base font-semibold text-foreground">{t("title")}</h2>
        <IconButton label={t("collapse")} icon={<ChevronLeft />} onClick={onCollapse} />
      </div>
      <div className="border-b border-border bg-background px-4 py-4">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label={t("search")}
            placeholder={t("search")}
            className="h-11 w-full rounded-xl border border-border bg-card pr-3 pl-10.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-primary"
          />
        </div>
      </div>
      {shown ? (
        <div
          aria-current="true"
          className="relative flex items-center gap-3 border-b border-border bg-primary-soft py-4 pr-4 pl-5"
        >
          <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-primary" />
          <PersonAvatar name={name} size="md" className="[&_[data-slot=avatar-fallback]]:bg-card" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-foreground">{name}</p>
            <p className="truncate text-2sm text-muted-foreground tabular-nums">{number ?? t("noNumber")}</p>
          </div>
          {unread > 0 ? (
            <span className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-status-good px-2 text-xs font-semibold text-white">
              <span aria-hidden>{unread > 99 ? "99+" : unread}</span>
              <span className="sr-only">{t("unread", { count: unread })}</span>
            </span>
          ) : null}
        </div>
      ) : (
        <p className="px-5 py-6 text-sm text-muted-foreground">{t("noMatch")}</p>
      )}
    </section>
  );
}
