import { cn } from "@/lib/utils";
import type { PresenceStatus } from "@/lib/presence";

// Single source of truth for presence colours: status tokens, and for
// offline the control-border grey (3:1 on white, so the dot stays visible).
export const PRESENCE_DOT_CLASS: Record<PresenceStatus, string> = {
  online: "bg-status-good",
  away: "bg-status-warning",
  offline: "bg-input",
};

/**
 * A small presence dot. Used inline (e.g. the inbox Assign dropdown)
 * and, with `asAvatarBadge`-style positioning supplied via className,
 * layered onto an avatar. `label` powers the native title/aria for
 * the lightweight inline case; the roster wraps it in a real Tooltip.
 */
export function PresenceDot({
  status,
  label,
  className,
}: {
  status: PresenceStatus;
  label?: string;
  className?: string;
}) {
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      title={label}
      className={cn(
        "inline-block size-2 shrink-0 rounded-full",
        PRESENCE_DOT_CLASS[status],
        className,
      )}
    />
  );
}
