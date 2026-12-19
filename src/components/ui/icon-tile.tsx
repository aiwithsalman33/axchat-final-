import type { ComponentType } from "react"

import { cn } from "@/lib/utils"

/**
 * A small rounded square holding an icon, beside metric labels, quick
 * actions and section cards. Always neutral grey: colour is kept for
 * actions, status and charts. `tone` is still accepted so callers don't
 * change, but no longer tints the tile.
 */
export type IconTileTone = "indigo" | "violet" | "sky" | "emerald" | "amber" | "slate"

export function IconTile({
  icon: Icon,
  size = "md",
  className,
}: {
  icon: ComponentType<{ className?: string }>
  tone?: IconTileTone
  size?: "sm" | "md" | "lg"
  className?: string
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-lg border border-primary-soft-2/80 bg-primary-soft text-primary-soft-foreground",
        size === "sm" ? "size-7 [&_svg]:size-4" : size === "lg" ? "size-10 [&_svg]:size-5" : "size-8 [&_svg]:size-4.5",
        className
      )}
    >
      <Icon />
    </span>
  )
}
