import { InFlight } from './in-flight.js';

/** Work that finishes when the test says so. */
function manualWork() {
  const calls: { signal: AbortSignal; resolve: (v: string) => void; reject: (e: Error) => void }[] = [];
  const work = (signal: AbortSignal) =>
    new Promise<string>((resolve, reject) => {
      calls.push({ signal, resolve, reject });
    });
  return { calls, work };
}

const caller = () => new AbortController();

describe('InFlight', () => {
  it('runs equal concurrent requests once', async () => {
    const inFlight = new InFlight<string>();
    const { calls, work } = manualWork();
    const first = inFlight.run('k', 'h', caller().signal, work);
    const second = inFlight.run('k', 'h', caller().signal, work);
    expect(calls).toHaveLength(1);
    calls[0]!.resolve('done');
    await expect(Promise.all([first, second])).resolves.toEqual(['done', 'done']);
  });

  it('runs again once the work has settled', async () => {
    const inFlight = new InFlight<string>();
    const { calls, work } = manualWork();
    const first = inFlight.run('k', 'h', caller().signal, work);
    calls[0]!.resolve('one');
    await first;
    const second = inFlight.run('k', 'h', caller().signal, work);
    expect(calls).toHaveLength(2);
    calls[1]!.resolve('two');
    await expect(second).resolves.toBe('two');
  });

  it('keeps different keys apart', () => {
    const inFlight = new InFlight<string>();
    const { calls, work } = manualWork();
    void inFlight.run('a', 'h', caller().signal, work);
    void inFlight.run('b', 'h', caller().signal, work);
    expect(calls).toHaveLength(2);
  });

  it('refuses the same key with another body', async () => {
    const inFlight = new InFlight<string>();
    const { calls, work } = manualWork();
    void inFlight.run('k', 'h', caller().signal, work);
    await expect(inFlight.run('k', 'other', caller().signal, work)).rejects.toMatchObject({
      code: 'IDEMPOTENCY_MISMATCH',
    });
    expect(calls).toHaveLength(1);
  });

  it('keeps working for the second caller when the first leaves', async () => {
    const inFlight = new InFlight<string>();
    const { calls, work } = manualWork();
    const gone = caller();
    const first = inFlight.run('k', 'h', gone.signal, work);
    const second = inFlight.run('k', 'h', caller().signal, work);
    gone.abort();
    await expect(first).rejects.toMatchObject({ kind: 'aborted' });
    expect(calls[0]!.signal.aborted).toBe(false);
    calls[0]!.resolve('done');
    await expect(second).resolves.toBe('done');
  });

  it('aborts the work when the last caller has left, and starts afresh for the next one', async () => {
    const inFlight = new InFlight<string>();
    const { calls, work } = manualWork();
    const a = caller();
    const b = caller();
    const first = inFlight.run('k', 'h', a.signal, work);
    const second = inFlight.run('k', 'h', b.signal, work);
    a.abort();
    b.abort();
    await expect(first).rejects.toMatchObject({ kind: 'aborted' });
    await expect(second).rejects.toMatchObject({ kind: 'aborted' });
    expect(calls[0]!.signal.aborted).toBe(true);

    const third = inFlight.run('k', 'h', caller().signal, work);
    expect(calls).toHaveLength(2);
    // The abandoned work settling late must not remove the new entry.
    calls[0]!.reject(new Error('aborted work'));
    await Promise.resolve();
    void inFlight.run('k', 'h', caller().signal, work);
    expect(calls).toHaveLength(2);
    calls[1]!.resolve('fresh');
    await expect(third).resolves.toBe('fresh');
  });

  it('does not start work for a caller that is already gone', async () => {
    const inFlight = new InFlight<string>();
    const { calls, work } = manualWork();
    const gone = caller();
    gone.abort();
    await expect(inFlight.run('k', 'h', gone.signal, work)).rejects.toMatchObject({ kind: 'aborted' });
    expect(calls).toHaveLength(0);
  });

  it('rejects every caller of failed work and forgets it', async () => {
    const inFlight = new InFlight<string>();
    const { calls, work } = manualWork();
    const first = inFlight.run('k', 'h', caller().signal, work);
    const second = inFlight.run('k', 'h', caller().signal, work);
    calls[0]!.reject(new Error('boom'));
    await expect(first).rejects.toThrow('boom');
    await expect(second).rejects.toThrow('boom');
    void inFlight.run('k', 'h', caller().signal, work);
    expect(calls).toHaveLength(2);
  });
});
