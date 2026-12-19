import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-md border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-colors has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "border-primary-soft-2 bg-primary-soft text-primary-soft-foreground [a]:hover:bg-primary-soft-2",
        secondary:
          "border-border bg-secondary text-secondary-foreground [a]:hover:bg-border",
        destructive:
          "border-status-critical/20 bg-status-critical-bg text-status-critical-text",
        outline:
          "border-border text-foreground [a]:hover:bg-secondary",
        ghost:
          "text-muted-foreground hover:bg-secondary hover:text-foreground",
        link: "text-link underline-offset-4 hover:underline",
        soft: "border-primary-soft-2 bg-primary-soft text-primary-soft-foreground [a]:hover:bg-primary-soft-2",
        success: "border-status-good/20 bg-status-good-bg text-status-good-text",
        warning: "border-status-warning/25 bg-status-warning-bg text-status-warning",
        danger: "border-status-critical/20 bg-status-critical-bg text-status-critical-text",
        info: "border-status-info/20 bg-status-info-bg text-status-info",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant }), className),
      },
      props
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  })
}

export { Badge, badgeVariants }
