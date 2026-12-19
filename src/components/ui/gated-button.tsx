"use client";

// ============================================================
// GatedButton — Button + role-gated "Read-only" tooltip helper.
//
// The wider problem this solves:
//
//   A bare `<Button disabled title="Read-only — ...">` doesn't
//   render a tooltip in Safari or older Firefox because those
//   browsers don't fire mouse events on disabled form controls.
//   Title attributes only render when the element receives a
//   mouseover. The 9-PR multi-user series relied on this pattern
//   for every "read-only for viewer" CTA across the app, which
//   meant viewers on those browsers saw a silently-disabled
//   button with no explanation.
//
//   Wrapping the disabled button in a focusable <span> that triggers
//   the tooltip gives it a non-disabled ancestor that does receive
//   hover and focus, so the reason shows everywhere. A lock icon
//   replaces the button's own icon.
//
// The minor problem it also solves:
//
//   Five list pages had near-identical
//   `READ_ONLY_TITLE = "Read-only — your role can't ..."`
//   constants. GatedButton takes a single `gateReason` prop
//   and centralises the tooltip wording (with per-action
//   defaults).
//
// Use it like:
//
//   <GatedButton
//     canAct={canCreate}
//     gateReason="create broadcasts"
//     onClick={() => router.push("/broadcasts/new")}
//   >
//     <Plus className="h-4 w-4" /> New Broadcast
//   </GatedButton>
//
// `canAct` defaults to true so unrelated usages still work.
// When `canAct` is false, the button is `disabled` and the
// tooltip reads `"Read-only — your role
// can't ${gateReason}"`.
// ============================================================

import type { ComponentProps, ReactNode } from "react";
import { Lock } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface GatedButtonProps extends Omit<ComponentProps<typeof Button>, "title"> {
  /** False → button is disabled and the wrapper span shows the
   *  "Read-only" tooltip. Defaults to `true` so a `<GatedButton>`
   *  without the prop is just a Button. */
  canAct?: boolean;
  /** Already-translated verb phrase that completes the sentence
   *  `"Read-only — your role can't <gateReason>"` (see the
   *  `GatedButton.reasons.*` messages). Provided per-call so each
   *  CTA can name what it does ("create flows", "send messages"). */
  gateReason?: string;
  /** Optional fallback title for the non-gated case. */
  title?: string;
  children?: ReactNode;
}

export function GatedButton({
  canAct = true,
  gateReason,
  title,
  disabled,
  className,
  children,
  ...rest
}: GatedButtonProps) {
  const t = useTranslations("GatedButton");
  const effectivelyDisabled = disabled || !canAct;
  const tooltip = !canAct && gateReason
    ? t("readOnly", { action: gateReason })
    : title;

  const button = (
    <Button
      disabled={effectivelyDisabled}
      className={cn(
        className,
        // The lock takes the place of the button's own icon.
        !canAct && "[&>svg:not([data-slot=gate-lock])]:hidden",
      )}
      {...rest}
    >
      {!canAct ? <Lock data-slot="gate-lock" aria-hidden /> : null}
      {children}
    </Button>
  );

  // Gated: the wrapper takes focus and hover, because a disabled button
  // gets neither, so the reason reaches keyboard, touch and screen
  // reader users too.
  if (!canAct && tooltip) {
    return (
      <Tooltip>
        <TooltipTrigger
          render={<span tabIndex={0} className="inline-flex cursor-not-allowed rounded-lg" />}
        >
          {button}
          <span className="sr-only">{tooltip}</span>
        </TooltipTrigger>
        <TooltipContent>{tooltip}</TooltipContent>
      </Tooltip>
    );
  }

  return (
    // `inline-flex` so the span sizes to the button and doesn't
    // collapse to zero width / break inline layouts.
    <span className={cn("inline-flex", !canAct && "cursor-not-allowed")} title={tooltip}>
      {button}
    </span>
  );
}
