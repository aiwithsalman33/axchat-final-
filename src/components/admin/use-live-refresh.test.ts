import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { startLiveRefresh } from './use-live-refresh';

type Fn = () => void;

function fakes() {
  const listeners = { visibilitychange: new Set<Fn>(), focus: new Set<Fn>() };
  const doc = {
    visibilityState: 'visible',
    addEventListener: (_: 'visibilitychange', fn: Fn) => listeners.visibilitychange.add(fn),
    removeEventListener: (_: 'visibilitychange', fn: Fn) => listeners.visibilitychange.delete(fn),
  };
  const win = {
    setInterval: (fn: Fn, ms: number) => setInterval(fn, ms) as unknown as number,
    clearInterval: (id: number) => clearInterval(id),
    addEventListener: (_: 'focus', fn: Fn) => listeners.focus.add(fn),
    removeEventListener: (_: 'focus', fn: Fn) => listeners.focus.delete(fn),
  };
  const fire = (type: keyof typeof listeners) => listeners[type].forEach((fn) => fn());
  return { doc, win, listeners, fire };
}

describe('startLiveRefresh', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('refreshes on an interval while the tab is visible', () => {
    const { doc, win } = fakes();
    const refresh = vi.fn();
    startLiveRefresh(refresh, { doc, win, intervalMs: 30_000 });
    vi.advanceTimersByTime(29_999);
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it('skips hidden tabs and catches up when the admin comes back', () => {
    const { doc, win, fire } = fakes();
    const refresh = vi.fn();
    startLiveRefresh(refresh, { doc, win, intervalMs: 30_000 });
    doc.visibilityState = 'hidden';
    vi.advanceTimersByTime(90_000);
    expect(refresh).not.toHaveBeenCalled();
    doc.visibilityState = 'visible';
    fire('visibilitychange');
    expect(refresh).toHaveBeenCalledTimes(1);
    fire('focus');
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('stops completely on cleanup', () => {
    const { doc, win, listeners } = fakes();
    const refresh = vi.fn();
    const stop = startLiveRefresh(refresh, { doc, win, intervalMs: 30_000 });
    stop();
    vi.advanceTimersByTime(120_000);
    expect(refresh).not.toHaveBeenCalled();
    expect(listeners.focus.size).toBe(0);
    expect(listeners.visibilitychange.size).toBe(0);
  });
});
