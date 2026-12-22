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

  it('keeps giving the value last read while the database fails', async () => {
    const load = vi.fn().mockResolvedValueOnce('stored').mockRejectedValue(new TypeError('down'));
    const { read, warn } = make(load);
    expect(await read()).toBe('stored');
    for (let i = 0; i < 2; i++) {
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await read()).toBe('stored');
    }
    expect(warn.mock.calls).toEqual([['test', 'TypeError']]);
  });

  it('forgets the value last read once the database answers that there is nothing', async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce('stored')
      .mockResolvedValueOnce(null)
      .mockRejectedValue(new Error('down'));
    const { read } = make(load);
    expect(await read()).toBe('stored');
    for (let i = 0; i < 2; i++) {
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await read()).toBe('code');
    }
  });

  // Whoever changed the value clears: the new one has to be in memory before the database can fail.
  it('reads again at once when cleared', async () => {
    const load = vi.fn().mockResolvedValueOnce('old').mockResolvedValueOnce('new').mockRejectedValue(new Error('down'));
    const { read } = make(load);
    expect(await read()).toBe('old');
    read.clear();
    expect(load).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await read()).toBe('new');
  });

  it('is not taken back by an older read that answers late', async () => {
    let answerLate: (value: string) => void = () => {};
    const load = vi
      .fn<() => Promise<string>>()
      .mockReturnValueOnce(new Promise((resolve) => (answerLate = resolve)))
      .mockResolvedValueOnce('new')
      .mockRejectedValue(new Error('down'));
    const { read } = make(load);
    const slow = read();
    read.clear();
    await vi.advanceTimersByTimeAsync(0);
    answerLate('old');
    await slow;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await read()).toBe('new');
  });

  it('recovers as soon as the next read works', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue('back');
    const { read } = make(load);
    expect(await read()).toBe('code');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await read()).toBe('back');
  });
});
