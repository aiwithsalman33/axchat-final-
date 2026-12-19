"use client";

/**
 * The flow editor's layout: the toolbar, then the stage edge to edge (the
 * canvas or the list), with the test chat docked at its right and a bar
 * under it while the flow has problems.
 *
 * The page itself stays small (loading + error + this), and neither view
 * knows about the other: they share `{flow, nodes}` and nothing else.
 *
 * The view choice persists per browser. Canvas is the default, because
 * the list made flows hard to understand.
 */

import { useEffect, useState } from "react";

import { FlowBuilder } from "./flow-builder";
import { FlowCanvas } from "./flow-canvas";
import { FlowEditorProvider } from "./flow-editor-state";
import { FlowTestPanel } from "./flow-test";
import { EditorHeader, type EditorView } from "./header";
import { ValidationPanel } from "./validation-panel";
import type { FlowRow, FlowNodeRow } from "@/lib/flows/types";

/**
 * Below this viewport width we force list view and hide the toggle.
 * Canvas with drag-to-connect on a phone is unusable — handles are
 * ~10px and live finger drags from one node to another aren't a
 * practical workflow. Matches Tailwind's `md` breakpoint.
 */
const MOBILE_BREAKPOINT = "(max-width: 767px)";

const STORAGE_KEY = "wacrm.flowEditor.view";

interface Props {
  initialFlow: FlowRow;
  initialNodes: FlowNodeRow[];
}

export function FlowEditorShell({ initialFlow, initialNodes }: Props) {
  // Read the persisted choice in the useState initializer. Safe even
  // though this is a client component because the parent page only
  // mounts us AFTER a client-side fetch resolves — there's no SSR
  // pass for this subtree, so no hydration mismatch to worry about.
  // Default to `canvas` (the new default) when nothing is saved.
  const [view, setView] = useState<EditorView>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "canvas" || saved === "list") return saved;
    } catch {
      // Private browsing / disabled storage — fall through to default.
    }
    return "canvas";
  });

  // Live mobile detection. We don't render canvas under the
  // breakpoint regardless of `view` — but we keep `view` itself
  // intact so the user's preference comes back when they widen
  // again (e.g. rotating a tablet, resizing a window).
  const isMobile = useMatchMedia(MOBILE_BREAKPOINT);
  const effectiveView: EditorView = isMobile ? "list" : view;

  const [testing, setTesting] = useState(false);

  const choose = (next: EditorView) => {
    setView(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
  };

  return (
    <FlowEditorProvider initialFlow={initialFlow} initialNodes={initialNodes}>
      <div className="flex h-full min-h-0 flex-col">
        <EditorHeader
          view={effectiveView}
          onViewChange={isMobile ? undefined : choose}
          testing={testing}
          onTest={() => setTesting((open) => !open)}
        />
        <div className="relative flex min-h-0 flex-1 overflow-hidden bg-background">
          {effectiveView === "canvas" ? (
            <FlowCanvas panelHidden={testing} onSelect={() => setTesting(false)} />
          ) : (
            <div className="min-w-0 flex-1 overflow-y-auto">
              <FlowBuilder />
            </div>
          )}
          {testing ? <FlowTestPanel onClose={() => setTesting(false)} /> : null}
        </div>
        <ValidationPanel className="max-h-40 shrink-0 overflow-y-auto rounded-none border-x-0 border-b-0 bg-card px-6" />
      </div>
    </FlowEditorProvider>
  );
}

/**
 * Tiny `useMatchMedia` shim. We could pull in `react-responsive` but
 * this is the only consumer and matchMedia is one of those browser
 * APIs that doesn't need a dependency.
 */
function useMatchMedia(query: string): boolean {
  const [matches, setMatches] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.matchMedia(query).matches;
  });
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mql = window.matchMedia(query);
    const handler = (e: MediaQueryListEvent) => setMatches(e.matches);
    // Safari < 14 still uses addListener; addEventListener is the
    // modern path. Both fire identically.
    mql.addEventListener("change", handler);
    return () => mql.removeEventListener("change", handler);
  }, [query]);
  return matches;
}
