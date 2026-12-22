import { log } from '../common/logger.js';

const TTL_MS = 10_000;
const WARN_EVERY_MS = 60_000;

export type Warn = (source: string, reason: string) => void;

const logWarning: Warn = (source, reason) => log.warn('db_unavailable', { source, reason });

/** The kind of a failure. Never its message: that can carry the connection string. */
export const reasonOf = (error: unknown) => (error instanceof Error ? error.constructor.name : typeof error);

/** Warns at most once a minute, however often the database fails. */
export function throttledWarning(source: string, warn: Warn = logWarning): (reason: string) => void {
  let last = -Infinity;
  return (reason) => {
    if (Date.now() - last < WARN_EVERY_MS) return;
    last = Date.now();
    warn(source, reason);
  };
}

/**
 * Reads at most once per ten seconds, and never makes a request depend on the database (spec §9). While the database
 * fails, the value it gave last stays in use, so that a service the admin turned off stays off. The value in the code
 * stands in when the database has none, or has not been read since the API started.
 */
export function cachedRead<T>(o: {
  source: string;
  load: () => Promise<T | null>;
  fallback: T;
  warn?: Warn;
}): (() => Promise<T>) & { clear(): void } {
  const warn = throttledWarning(o.source, o.warn);
  let cached: { value: Promise<T>; until: number } | undefined;
  /** What the database said last; unset while it has nothing. */
  let last: { value: T } | undefined;
  // Reads are numbered, so that an old one which answers late does not replace what a newer one brought.
  let started = 0;
  let answered = 0;

  const read = async () => {
    const number = ++started;
    try {
      const value = await o.load();
      if (number > answered) {
        answered = number;
        last = value === null ? undefined : { value };
      }
      if (value !== null) return value;
      warn('empty');
      return o.fallback;
    } catch (error) {
      warn(reasonOf(error));
      return last ? last.value : o.fallback;
    }
  };

  const cachedValue = () => {
    if (!cached || Date.now() >= cached.until) cached = { value: read(), until: Date.now() + TTL_MS };
    return cached.value;
  };
  // For whoever just changed what is read: the new value is read at once, while the database is known to answer.
  const clear = () => {
    cached = undefined;
    void cachedValue();
  };
  return Object.assign(cachedValue, { clear });
}
