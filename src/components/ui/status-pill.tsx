import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

/** An uppercase status with a dot: "● SENT". `classes` sets the colours. */
export function StatusPill({
  classes,
  pulse,
  children,
  className,
}: {
  classes: string
  pulse?: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs leading-4 font-semibold tracking-wide whitespace-nowrap uppercase",
        classes,
        className
      )}
    >
      <span aria-hidden className={cn("size-1.5 rounded-full bg-current", pulse && "animate-pulse")} />
      {children}
    </span>
  )
}
