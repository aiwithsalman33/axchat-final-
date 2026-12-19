"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { ICONS } from "./nav-config";

export interface WhatsAppNumber {
  id: string;
  /** Display form, e.g. "+91 86104 18890". */
  label: string;
  /** Shown as a dot beside the number; leave out when it isn't known. */
  status?: "connected" | "disconnected";
}

/** The connection as a dot, with the word for screen readers and on hover. */
function StatusDot({ status, className }: { status: WhatsAppNumber["status"]; className?: string }) {
  const t = useTranslations("Shell");
  if (!status) return null;
  const label = t(`numbers.${status}`);
  return (
    <span className={cn("inline-flex shrink-0", className)} title={label}>
      <span
        aria-hidden
        className={cn("size-2 rounded-full", status === "connected" ? "bg-status-good" : "bg-status-critical")}
      />
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** "all" or one number's id. Inbox, Contacts activity, Broadcasts and Home will filter on it. */
export type NumberFilter = "all" | string;

interface NumberFilterValue {
  numbers: WhatsAppNumber[];
  selected: NumberFilter;
  setSelected: (next: NumberFilter) => void;
}

const NumberFilterContext = createContext<NumberFilterValue>({
  numbers: [],
  selected: "all",
  setSelected: () => {},
});

/**
 * Holds the WhatsApp number filter for the whole user panel.
 *
 * Today an account has exactly one number (whatsapp_config is unique
 * per account and conversations don't record a number), so `numbers`
 * is empty and the switcher renders nothing. When multi-number support
 * lands, the shell passes the account's numbers here and pages read
 * `useNumberFilter().selected`.
 */
export function NumberFilterProvider({
  numbers,
  children,
}: {
  numbers: WhatsAppNumber[];
  children: ReactNode;
}) {
  const [selected, setSelected] = useState<NumberFilter>("all");
  const value = useMemo(() => ({ numbers, selected, setSelected }), [numbers, selected]);
  return <NumberFilterContext.Provider value={value}>{children}</NumberFilterContext.Provider>;
}

export function useNumberFilter() {
  return useContext(NumberFilterContext);
}

/** All numbers or one. Hidden for accounts with fewer than two numbers. */
export function NumberSwitcher({
  numbers,
  selected,
  onSelect,
}: {
  numbers: WhatsAppNumber[];
  selected: NumberFilter;
  onSelect: (next: NumberFilter) => void;
}) {
  const t = useTranslations("Shell");
  if (numbers.length < 2) return null;
  const current = numbers.find((n) => n.id === selected);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            className="max-w-56"
            aria-label={[
              `${t("numbers.label")}: ${current?.label ?? t("numbers.all")}`,
              current?.status ? t(`numbers.${current.status}`) : null,
            ]
              .filter(Boolean)
              .join(", ")}
          />
        }
      >
        {current?.status ? <StatusDot status={current.status} /> : <ICONS.phoneNumber aria-hidden />}
        <span className="truncate">{current?.label ?? t("numbers.all")}</span>
        <ChevronDown className="text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t("numbers.label")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={selected} onValueChange={(next) => onSelect(next as NumberFilter)}>
            <DropdownMenuRadioItem value="all" closeOnClick>
              {t("numbers.all")}
            </DropdownMenuRadioItem>
            <DropdownMenuSeparator />
            {numbers.map((n) => (
              <DropdownMenuRadioItem key={n.id} value={n.id} closeOnClick>
                <StatusDot status={n.status} />
                <span className="truncate">{n.label}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The switcher bound to the panel-wide filter. */
export function ConnectedNumberSwitcher() {
  const { numbers, selected, setSelected } = useNumberFilter();
  return <NumberSwitcher numbers={numbers} selected={selected} onSelect={setSelected} />;
}
