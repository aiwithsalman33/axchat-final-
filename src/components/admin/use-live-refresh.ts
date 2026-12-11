'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** How often an open admin tab re-reads its server data. */
export const ADMIN_REFRESH_MS = 30_000;

type Listener = () => void;
interface DocLike {
  visibilityState: string;
  addEventListener(type: 'visibilitychange', fn: Listener): void;
  removeEventListener(type: 'visibilitychange', fn: Listener): void;
}
interface WinLike {
  setInterval(fn: Listener, ms: number): number;
  clearInterval(id: number): void;
  addEventListener(type: 'focus', fn: Listener): void;
  removeEventListener(type: 'focus', fn: Listener): void;
}

/**
 * Call `refresh` every `intervalMs` while the page is visible, and right
 * away when the user comes back to the tab. Returns the cleanup.
 */
export function startLiveRefresh(
  refresh: () => void,
  { doc, win, intervalMs }: { doc: DocLike; win: WinLike; intervalMs: number },
): () => void {
  const refreshIfVisible = () => {
    if (doc.visibilityState === 'visible') refresh();
  };
  const timer = win.setInterval(refreshIfVisible, intervalMs);
  doc.addEventListener('visibilitychange', refreshIfVisible);
  win.addEventListener('focus', refreshIfVisible);
  return () => {
    win.clearInterval(timer);
    doc.removeEventListener('visibilitychange', refreshIfVisible);
    win.removeEventListener('focus', refreshIfVisible);
  };
}

/**
 * Keep the admin console current without a reload.
 *
 * Admin pages are rendered on the server, and the shared layout (with
 * the sidebar badges: pending verifications, logo approvals, open
 * support tickets) does not re-render on navigation. So a logo a user
 * sent, or a new ticket, didn't show until the admin reloaded the page.
 * router.refresh() re-renders the whole tree from the server, layout
 * included, and keeps client state (an open dialog, a half-typed note).
 */
export function useLiveRefresh(intervalMs: number = ADMIN_REFRESH_MS) {
  const router = useRouter();
  useEffect(
    () => startLiveRefresh(() => router.refresh(), { doc: document, win: window, intervalMs }),
    [router, intervalMs],
  );
}
