import { ProviderError } from '../ai/types.js';
import { ApiError } from '../common/api-error.js';

interface Entry<T> {
  bodyHash: string;
  result: Promise<T>;
  callers: number;
  abort: AbortController;
}

/**
 * Joins concurrent requests that carry the same key, so that a double click or a resend costs one provider call.
 * Nothing is kept after the work has settled. In memory: correct for the single API instance.
 */
export class InFlight<T> {
  private readonly entries = new Map<string, Entry<T>>();

  run(key: string, bodyHash: string, caller: AbortSignal, work: (s: AbortSignal) => Promise<T>): Promise<T> {
    if (caller.aborted) return Promise.reject(new ProviderError('aborted'));
    let entry = this.entries.get(key);
    if (entry && entry.bodyHash !== bodyHash) return Promise.reject(new ApiError('IDEMPOTENCY_MISMATCH'));
    entry ??= this.start(key, bodyHash, work);
    return this.join(key, entry, caller);
  }

  private start(key: string, bodyHash: string, work: (s: AbortSignal) => Promise<T>): Entry<T> {
    const abort = new AbortController();
    const entry: Entry<T> = { bodyHash, abort, callers: 0, result: work(abort.signal) };
    this.entries.set(key, entry);
    const forget = () => this.forget(key, entry);
    entry.result.then(forget, forget);
    return entry;
  }

  /** The entry for a key may already be a newer one. */
  private forget(key: string, entry: Entry<T>): void {
    if (this.entries.get(key) === entry) this.entries.delete(key);
  }

  private join(key: string, entry: Entry<T>, caller: AbortSignal): Promise<T> {
    entry.callers++;
    return new Promise((resolve, reject) => {
      const leave = () => {
        reject(new ProviderError('aborted'));
        if (--entry.callers > 0) return;
        // Nobody is waiting any more: stop paying for the answer.
        this.forget(key, entry);
        entry.abort.abort();
      };
      caller.addEventListener('abort', leave, { once: true });
      entry.result.then(resolve, reject).finally(() => caller.removeEventListener('abort', leave));
    });
  }
}
