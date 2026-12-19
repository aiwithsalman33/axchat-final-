import { CircleAlert, CircleCheck, CircleSlash, Clock, PauseCircle, PlayCircle, UserPlus } from "lucide-react";

export type RunStatus =
  | "active"
  | "completed"
  | "handed_off"
  | "timed_out"
  | "paused_by_agent"
  | "cancelled"
  | "failed";

/** How a run's status looks. `label` is a key under `Flows.logs`. */
export const RUN_STATUS = {
  active: {
    label: "statusActive",
    classes: "border-status-good/40 bg-status-good-bg text-status-good-text",
    icon: PlayCircle,
  },
  completed: {
    label: "statusCompleted",
    classes: "border-border bg-muted text-muted-foreground",
    icon: CircleCheck,
  },
  handed_off: {
    label: "statusHandedOff",
    classes: "border-status-warning/40 bg-status-warning-bg text-status-warning",
    icon: UserPlus,
  },
  timed_out: {
    label: "statusTimedOut",
    classes: "border-border bg-card-2 text-muted-foreground",
    icon: Clock,
  },
  paused_by_agent: {
    label: "statusPaused",
    classes: "border-border bg-muted text-muted-foreground",
    icon: PauseCircle,
  },
  cancelled: {
    label: "statusCancelled",
    classes: "border-border bg-card-2 text-muted-foreground",
    icon: CircleSlash,
  },
  failed: {
    label: "statusFailed",
    classes: "border-status-critical/40 bg-status-critical-bg text-status-critical-text",
    icon: CircleAlert,
  },
} as const satisfies Record<RunStatus, { label: string; classes: string; icon: typeof Clock }>;
