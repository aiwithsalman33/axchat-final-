"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Search } from "lucide-react";
import { useTranslations } from "next-intl";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { createClient } from "@/lib/data/client";
import type { Conversation } from "@/types";

interface Row {
  id: string;
  name: string | null;
  phone: string | null;
}

const LIMIT = 20;

/**
 * Pick a contact to write to. An existing chat opens here. WhatsApp only
 * lets a business open a new one with a template, so a contact without a
 * chat opens on the contact page, where "Send template" is.
 */
export function NewChatDialog({
  open,
  onOpenChange,
  conversations,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversations: Conversation[];
  onSelect: (conversation: Conversation) => void;
}) {
  const t = useTranslations("Inbox.newChat");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        {open ? (
          <ContactPicker conversations={conversations} onSelect={onSelect} onClose={() => onOpenChange(false)} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ContactPicker({
  conversations,
  onSelect,
  onClose,
}: {
  conversations: Conversation[];
  onSelect: (conversation: Conversation) => void;
  onClose: () => void;
}) {
  const t = useTranslations("Inbox.newChat");
  const router = useRouter();
  const [term, setTerm] = useState("");
  const [rows, setRows] = useState<Row[] | "error" | null>(null);

  useEffect(() => {
    let live = true;
    const timer = window.setTimeout(() => {
      const query = createClient().from("contacts").select("id,name,phone");
      const found = term.trim()
        ? query.search(term.trim()).limit(LIMIT)
        : query.order("created_at", { ascending: false }).limit(LIMIT);
      void Promise.resolve(found).then(({ data, error }) => {
        if (live) setRows(error ? "error" : ((data ?? []) as Row[]));
      });
    }, 200);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [term]);

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <input
          autoFocus
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          aria-label={t("search")}
          placeholder={t("search")}
          className="h-11 w-full rounded-xl border border-input bg-card pr-3 pl-10.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-primary"
        />
      </div>
      <ul className="-mx-2 max-h-80 min-h-24 overflow-y-auto" aria-busy={rows === null}>
        {rows === "error" || rows?.length === 0 ? (
          <li className="px-2 py-6 text-center text-sm text-muted-foreground">
            {t(rows === "error" ? "loadFailed" : "empty")}
          </li>
        ) : null}
        {Array.isArray(rows)
          ? rows.map((row) => {
              const chat = conversations.find((c) => c.contact_id === row.id);
              return (
                <li key={row.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      if (chat) onSelect(chat);
                      else router.push(`/contacts?open=${row.id}`);
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-primary-soft/60"
                  >
                    <PersonAvatar name={row.name || row.phone} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">{row.name || row.phone}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {chat ? row.phone : t("needsTemplate")}
                      </span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </button>
                </li>
              );
            })
          : null}
      </ul>
    </div>
  );
}
