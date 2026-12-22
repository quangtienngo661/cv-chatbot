import { vi } from 'vitest';
import { withDeadline } from './timeouts.js';

describe('withDeadline', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('aborts at the deadline and says so', () => {
    const deadline = withDeadline(1000, new AbortController().signal);
    vi.advanceTimersByTime(999);
    expect([deadline.signal.aborted, deadline.expired]).toEqual([false, false]);
    vi.advanceTimersByTime(1);
    expect([deadline.signal.aborted, deadline.expired]).toEqual([true, true]);
  });

  it('aborts with the parent, which is not an expiry', () => {
    const parent = new AbortController();
    const deadline = withDeadline(1000, parent.signal);
    parent.abort();
    vi.advanceTimersByTime(5000);
    expect([deadline.signal.aborted, deadline.expired]).toEqual([true, false]);
  });

  it('is aborted from the start when the parent already is', () => {
    const parent = new AbortController();
    parent.abort();
    expect(withDeadline(1000, parent.signal).signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('can be restarted for the next step', () => {
    const deadline = withDeadline(1000, new AbortController().signal);
    vi.advanceTimersByTime(900);
    deadline.restart(500);
    vi.advanceTimersByTime(499);
    expect(deadline.expired).toBe(false);
    vi.advanceTimersByTime(1);
    expect(deadline.expired).toBe(true);
  });

  it('leaves no timer behind once cleared', () => {
    const deadline = withDeadline(1000, new AbortController().signal);
    deadline.clear();
    expect(vi.getTimerCount()).toBe(0);
  });
});
