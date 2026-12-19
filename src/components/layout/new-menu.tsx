"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { useTranslations } from "next-intl";

import { useCan } from "@/hooks/use-can";
import { useFeatures } from "@/hooks/use-features";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ICONS } from "./nav-config";

/** What the member can create, and whether their role allows it. */
export function useCreateItems() {
  const t = useTranslations("Shell");
  const allowed = useCan("send-messages");
  const { canSee } = useFeatures();
  return useMemo(
    () =>
      (
        [
          { href: "/contacts?new=1", label: t("new.contact"), icon: ICONS.contacts, reason: "addOrImportContacts", feature: "contacts" },
          { href: "/pipelines?new=1", label: t("new.deal"), icon: ICONS.deals, reason: "createDeals", feature: "deals" },
          { href: "/broadcasts/new", label: t("new.broadcast"), icon: ICONS.broadcasts, reason: "createBroadcasts", feature: "broadcasts" },
          { href: "/automations/new", label: t("new.automation"), icon: ICONS.automations, reason: "createAutomations", feature: "automations" },
          { href: "/flows?new=1", label: t("new.flow"), icon: ICONS.flows, reason: "createFlows", feature: "flows" },
        ] as const
      )
        .filter((i) => canSee(i.feature))
        .map((i) => ({ ...i, allowed })),
    [t, canSee, allowed]
  );
}

/**
 * "+ New" in the phone top bar: contact, deal, broadcast, automation, flow. Each item opens
 * the page's existing create flow (contacts/deals/flows read `?new=1`
 * and open their dialog; broadcasts and automations have /new routes).
 * Creating anything needs the same role as on those pages
 * (send-messages); without it the items are disabled, show a lock and
 * say why, like GatedButton.
 */
export function NewMenu() {
  const t = useTranslations("Shell");
  const tGate = useTranslations("GatedButton");
  const items = useCreateItems();

  if (items.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button size="icon" aria-label={t("new.menuLabel")} />}
      >
        <ICONS.create aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t("new.menuLabel")}</DropdownMenuLabel>
          {items.map(({ href, label, icon: Icon, reason, allowed }) =>
            allowed ? (
              <DropdownMenuItem key={href} render={<Link href={href} />}>
                <Icon aria-hidden />
                {label}
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                key={href}
                disabled
                title={tGate("readOnly", { action: tGate(`reasons.${reason}`) })}
                className="data-disabled:pointer-events-auto"
              >
                <Icon aria-hidden />
                {label}
                <Lock className="ml-auto" aria-hidden />
                <span className="sr-only">
                  {tGate("readOnly", { action: tGate(`reasons.${reason}`) })}
                </span>
              </DropdownMenuItem>
            )
          )}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
