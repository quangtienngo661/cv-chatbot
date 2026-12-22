export interface Deadline {
  /** Aborts at the deadline, or together with the parent. */
  signal: AbortSignal;
  /** True when the deadline, not the parent, aborted the signal. */
  readonly expired: boolean;
  /** Counts again from now: used between the chunks of a stream. */
  restart(ms: number): void;
  /** Call when the work has settled. */
  clear(): void;
}

export function withDeadline(ms: number, parent: AbortSignal): Deadline {
  const controller = new AbortController();
  let expired = false;
  let timer: NodeJS.Timeout | undefined;

  const abortWithParent = () => {
    clearTimeout(timer);
    controller.abort(parent.reason);
  };
  const restart = (delay: number) => {
    clearTimeout(timer);
    if (controller.signal.aborted) return;
    timer = setTimeout(
      () => {
        expired = true;
        controller.abort(new DOMException('Deadline passed', 'TimeoutError'));
      },
      Math.max(0, delay),
    );
  };

  if (parent.aborted) abortWithParent();
  else parent.addEventListener('abort', abortWithParent, { once: true });
  restart(ms);

  return {
    signal: controller.signal,
    get expired() {
      return expired;
    },
    restart,
    clear() {
      clearTimeout(timer);
      parent.removeEventListener('abort', abortWithParent);
    },
  };
}
