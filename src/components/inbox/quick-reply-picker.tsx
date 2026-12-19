"use client";

import { useEffect, useState, type RefObject } from "react";
import { MessageSquare, MessageSquareDashed, Zap } from "lucide-react";
import { useTranslations } from "next-intl";

import { EmptyState } from "@/components/ui/empty-state";
import { Popover, PopoverContent, PopoverTitle } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import type { QuickReply } from "@/types";
import { interactivePayloadPreviewText } from "@/lib/whatsapp/interactive";

interface QuickReplyPickerProps {
  /** The box the popover opens above (the composer). */
  anchor: RefObject<HTMLElement | null>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (qr: QuickReply) => void;
}

/**
 * Lists the account's saved quick replies for insertion into the
 * composer. Text snippets fill the textarea; interactive snippets open
 * the builder pre-filled (handled by the caller's `onPick`).
 */
export function QuickReplyPicker({
  anchor,
  open,
  onOpenChange,
  onPick,
}: QuickReplyPickerProps) {
  const t = useTranslations("Inbox.composer");
  const [items, setItems] = useState<QuickReply[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const res = await fetch("/api/quick-replies", { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (!cancelled && res.ok) {
          setItems((data.quick_replies as QuickReply[]) ?? []);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverContent
        anchor={anchor}
        side="top"
        align="start"
        sideOffset={8}
        className="w-[min(26rem,calc(100vw-1.5rem))] gap-1 p-2"
      >
        <PopoverTitle className="px-2 py-1 text-sm">{t("quickReplies")}</PopoverTitle>
        <div className="max-h-80 overflow-y-auto">
          {loading ? (
            <div className="space-y-2 p-2" aria-busy="true">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : items.length === 0 ? (
            <EmptyState compact icon={Zap} title={t("quickRepliesEmpty")} />
          ) : (
            <ul>
              {items.map((qr) => (
                <li key={qr.id}>
                  <button
                    type="button"
                    onClick={() => onPick(qr)}
                    data-focus-inset
                    className="flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-secondary"
                  >
                    {qr.kind === "interactive" ? (
                      <MessageSquareDashed className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    ) : (
                      <MessageSquare className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">
                        {qr.title}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {qr.kind === "interactive" && qr.interactive_payload
                          ? interactivePayloadPreviewText(qr.interactive_payload)
                          : qr.content_text}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
