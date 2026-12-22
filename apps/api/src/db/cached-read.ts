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
 * Reads at most once per ten seconds and gives the value in the code when the database has none or fails, so that
 * a request never depends on the database (spec §9).
 */
export function cachedRead<T>(o: {
  source: string;
  load: () => Promise<T | null>;
  fallback: T;
  warn?: Warn;
}): (() => Promise<T>) & { clear(): void } {
  const warn = throttledWarning(o.source, o.warn);
  let cached: { value: Promise<T>; until: number } | undefined;

  const read = async () => {
    try {
      const value = await o.load();
      if (value !== null) return value;
      warn('empty');
    } catch (error) {
      warn(reasonOf(error));
    }
    return o.fallback;
  };

  const cachedValue = () => {
    if (!cached || Date.now() >= cached.until) cached = { value: read(), until: Date.now() + TTL_MS };
    return cached.value;
  };
  // For whoever just changed what is read.
  return Object.assign(cachedValue, { clear: () => void (cached = undefined) });
}
