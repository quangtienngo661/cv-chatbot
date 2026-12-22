import { cachedRead } from './cached-read.js';

beforeEach(() => void vi.useFakeTimers({ now: 0 }));
afterEach(() => void vi.useRealTimers());

const make = (load: () => Promise<string | null>) => {
  const warn = vi.fn();
  return { read: cachedRead({ source: 'test', load, fallback: 'code', warn }), warn };
};

describe('cachedRead', () => {
  it('reads once for two callers within ten seconds, and again after', async () => {
    const load = vi.fn().mockResolvedValueOnce('one').mockResolvedValueOnce('two');
    const { read } = make(load);
    expect(await Promise.all([read(), read()])).toEqual(['one', 'one']);
    await vi.advanceTimersByTimeAsync(9999);
    expect(await read()).toBe('one');
    await vi.advanceTimersByTimeAsync(1);
    expect(await read()).toBe('two');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['the read fails', () => Promise.reject(new TypeError('password in here')), 'TypeError'],
    ['there is nothing to read', () => Promise.resolve(null), 'empty'],
  ])('gives the fallback when %s, and says so once a minute', async (_, load, reason) => {
    const { read, warn } = make(load);
    for (let i = 0; i < 6; i++) {
      expect(await read()).toBe('code');
      await vi.advanceTimersByTimeAsync(10_000);
    }
    // Only the source and the kind of failure: an error message can carry the connection string.
    expect(warn.mock.calls).toEqual([['test', reason]]);
    await read();
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('recovers as soon as the next read works', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue('back');
    const { read } = make(load);
    expect(await read()).toBe('code');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await read()).toBe('back');
  });
});
