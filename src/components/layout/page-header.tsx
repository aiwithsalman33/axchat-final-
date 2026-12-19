"use client";

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { cn } from "@/lib/utils";

/**
 * Where the shell's page heading (app-header.tsx) wants a page's parts.
 * `null` outside the shell (admin, settings): the header renders in place.
 */
export interface PageHeaderSlots {
  back: HTMLElement | null;
  title: HTMLElement | null;
  description: HTMLElement | null;
  actions: HTMLElement | null;
}
export const PageHeaderSlotsContext = createContext<PageHeaderSlots | null>(null);

/**
 * The top of a page: its title (sub-pages such as a broadcast's name; list
 * pages leave it out and get the section's name), a one-line description,
 * and the page's actions on the right. In the app shell the parts go into
 * the shell's heading; elsewhere they render where the component is.
 */
export function PageHeader({
  title,
  description,
  actions,
  back,
  className,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** A back link/button shown before the title (detail pages). */
  back?: ReactNode;
  className?: string;
}) {
  const slots = useContext(PageHeaderSlotsContext);

  if (slots) {
    const put = (node: ReactNode, slot: HTMLElement | null) => (node && slot ? createPortal(node, slot) : null);
    return (
      <>
        {put(back, slots.back)}
        {put(title, slots.title)}
        {put(description, slots.description)}
        {put(actions, slots.actions)}
      </>
    );
  }

  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-x-4 gap-y-3", className)}>
      <div className="flex min-w-0 items-center gap-3">
        {back}
        <div className="min-w-0">
          {title ? <h2 className="truncate text-h3 text-foreground sm:text-h2">{title}</h2> : null}
          {description ? (
            <p className={cn("max-w-prose text-sm text-muted-foreground", title && "mt-0.5")}>{description}</p>
          ) : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
