import type { ComponentType } from "react"

import { cn } from "@/lib/utils"

export interface FilterPill<T extends string> {
  value: T
  label: string
  count?: number
  icon?: ComponentType<{ className?: string }>
}

/**
 * A row of filter buttons with counts. `box` is the larger rounded
 * rectangle with the count in its own pill (broadcasts), `round` a full
 * pill with a plain count (templates), `soft` a full pill whose active
 * state is a tint (recipients).
 */
export function FilterPills<T extends string>({
  label,
  options,
  value,
  onValueChange,
  look = "round",
  className,
}: {
  label: string
  options: FilterPill<T>[]
  value: T
  onValueChange: (value: T) => void
  look?: "box" | "round" | "soft"
  className?: string
}) {
  return (
    <div role="group" aria-label={label} className={cn("flex flex-wrap items-center gap-2", className)}>
      {options.map(({ value: v, label: text, count, icon: Icon }) => {
        const active = v === value
        return (
          <button
            key={v}
            type="button"
            aria-pressed={active}
            onClick={() => onValueChange(v)}
            className={cn(
              "inline-flex items-center border text-sm font-medium whitespace-nowrap transition-colors",
              look === "box" ? "h-10 gap-2.5 rounded-lg px-4.5" : "h-9 gap-2 rounded-full px-4",
              active
                ? look === "soft"
                  ? "border-primary bg-primary-soft text-primary-soft-foreground"
                  : "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-foreground/85 hover:border-primary-soft-2 hover:text-foreground"
            )}
          >
            {Icon ? <Icon className="size-4" /> : null}
            {text}
            {count == null ? null : look === "box" ? (
              <span
                className={cn(
                  "rounded-full px-2 text-xs leading-5 font-semibold tabular-nums",
                  active ? "bg-primary-foreground/20" : "bg-primary-soft text-primary-soft-foreground"
                )}
              >
                {count}
              </span>
            ) : (
              <span className={cn("tabular-nums", !active && "text-muted-foreground")}>
                {look === "soft" ? `(${count})` : count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
