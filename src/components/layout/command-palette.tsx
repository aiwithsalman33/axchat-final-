"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Command, CommandDialog, type CommandGroup } from "@/components/ui/command";
import { createClient } from "@/lib/data/client";
import { useFeatures } from "@/hooks/use-features";
import { ALL_NAV, ICONS } from "./nav-config";
import { useCreateItems } from "./new-menu";

const MIN_QUERY = 2;
const LIMIT = 5;

interface Results {
  chats: { id: string; name: string; preview: string | null }[];
  contacts: { id: string; name: string; phone: string | null }[];
  deals: { id: string; title: string; pipeline_id: string }[];
}

const EMPTY: Results = { chats: [], contacts: [], deals: [] };

/** `%` and `_` are LIKE wildcards; a search for "50%" means the text. */
function likeLiteral(q: string) {
  return q.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Global search (Ctrl/⌘K). Searches chats, contacts and deals with the
 * same data-API queries the Inbox, Contacts and Deals pages run (top 5
 * of each, RLS-scoped), plus a static list of pages. Picking a result
 * deep-links into its page: /inbox?c=<id>, /contacts?open=<id>,
 * /pipelines?pipeline=<id>&deal=<id>.
 */
export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("Shell");
  const tp = useTranslations("UiPrimitives");
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Results>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const seq = useRef(0);

  // Ctrl/⌘K anywhere in the user panel toggles the palette.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  // Debounced search; a newer keystroke supersedes an older request.
  // `attempt` runs the same search again (Try again after a failure).
  const term = query.trim();
  useEffect(() => {
    if (!open || term.length < MIN_QUERY) return;
    const id = ++seq.current;
    const timer = setTimeout(async () => {
      setLoading(true);
      setFailed(false);
      try {
        const db = createClient();
        const [contactsRes, dealsRes] = await Promise.all([
          db
            .from("contacts")
            .select("id,name,phone")
            .search(term, { includeEmail: true })
            .limit(LIMIT),
          db
            .from("deals")
            .select("id,title,pipeline_id")
            .ilike("title", `%${likeLiteral(term)}%`)
            .order("updated_at", { ascending: false })
            .limit(LIMIT),
        ]);
        if (contactsRes.error || dealsRes.error) throw contactsRes.error ?? dealsRes.error;
        const contacts = (contactsRes.data ?? []) as Results["contacts"];
        let chats: Results["chats"] = [];
        if (contacts.length) {
          const convRes = await db
            .from("conversations")
            .select("id,contact_id,last_message_text")
            .in("contact_id", contacts.map((c) => c.id))
            .order("last_message_at", { ascending: false })
            .limit(LIMIT);
          if (convRes.error) throw convRes.error;
          const byId = new Map(contacts.map((c) => [c.id, c]));
          chats = ((convRes.data ?? []) as { id: string; contact_id: string; last_message_text: string | null }[]).map(
            (cv) => ({
              id: cv.id,
              name: byId.get(cv.contact_id)?.name || byId.get(cv.contact_id)?.phone || t("search.untitledChat"),
              preview: cv.last_message_text,
            })
          );
        }
        if (id !== seq.current) return;
        setResults({ chats, contacts, deals: (dealsRes.data ?? []) as Results["deals"] });
      } catch {
        if (id !== seq.current) return;
        setResults(EMPTY);
        setFailed(true);
      } finally {
        if (id === seq.current) setLoading(false);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [term, open, t, attempt]);

  const go = (href: string) => {
    onOpenChange(false);
    setQuery("");
    router.push(href);
  };

  const remote = term.length >= MIN_QUERY ? results : EMPTY;
  const { canSee } = useFeatures();
  const createItems = useCreateItems();
  const groups: CommandGroup[] = useMemo(() => {
    const q = term.toLowerCase();
    const pages = ALL_NAV.filter((e) => canSee(e.feature) && (!q || t(`title.${e.title}`).toLowerCase().includes(q)));
    return [
      {
        id: "chats",
        label: t("search.chats"),
        items: (canSee("inbox") ? remote.chats : []).map((c) => ({
          id: `chat-${c.id}`,
          label: c.name,
          hint: c.preview ?? undefined,
          icon: <ICONS.inbox />,
          onSelect: () => go(`/inbox?c=${c.id}`),
        })),
      },
      {
        id: "contacts",
        label: t("search.contacts"),
        items: (canSee("contacts") ? remote.contacts : []).map((c) => ({
          id: `contact-${c.id}`,
          label: c.name || c.phone || "—",
          hint: c.name ? (c.phone ?? undefined) : undefined,
          icon: <ICONS.contacts />,
          onSelect: () => go(`/contacts?open=${c.id}`),
        })),
      },
      {
        id: "deals",
        label: t("search.deals"),
        items: (canSee("deals") ? remote.deals : []).map((d) => ({
          id: `deal-${d.id}`,
          label: d.title,
          icon: <ICONS.deals />,
          onSelect: () => go(`/pipelines?pipeline=${d.pipeline_id}&deal=${d.id}`),
        })),
      },
      {
        id: "create",
        label: t("search.create"),
        items: createItems
          .filter((i) => i.allowed && (!q || i.label.toLowerCase().includes(q)))
          .map(({ href, label, icon: Icon }) => ({
            id: `create-${href}`,
            label,
            icon: <Icon />,
            onSelect: () => go(href),
          })),
      },
      {
        id: "pages",
        label: t("search.pages"),
        items: pages.map((e) => {
          const Icon = e.icon;
          return {
            id: `page-${e.href}`,
            label: t(`title.${e.title}`),
            icon: <Icon />,
            onSelect: () => go(e.href),
          };
        }),
      },
    ];
    // go is stable enough (router + setters); listing it re-creates per render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remote, term, t, canSee, createItems]);

  return (
    <CommandDialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setQuery("");
      }}
      title={t("search.dialogTitle")}
    >
      <Command
        query={query}
        onQueryChange={setQuery}
        groups={groups}
        loading={loading}
        placeholder={t("search.placeholder")}
        inputLabel={t("search.dialogTitle")}
        emptyText={
          failed ? (
            // The message and the retry button are in the bar below the list.
            <TriangleAlert className="mx-auto size-5 text-status-critical-text" aria-hidden />
          ) : (
            t("search.noResults", { query: term })
          )
        }
        footer={
          failed && term.length >= MIN_QUERY ? (
            <>
              <p role="status" className="min-w-0 flex-1 text-2sm text-status-critical-text">
                {t("search.failed")}
              </p>
              <Button size="sm" variant="outline" disabled={loading} onClick={() => setAttempt((n) => n + 1)}>
                {tp("retry")}
              </Button>
            </>
          ) : (
            <>
              <span>{t("search.hintMove")}</span>
              <span>{t("search.hintOpen")}</span>
              <span>{t("search.hintClose")}</span>
            </>
          )
        }
      />
    </CommandDialog>
  );
}
