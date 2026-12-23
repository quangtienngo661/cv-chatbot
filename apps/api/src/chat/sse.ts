import type { ChatEvent } from '@cvf/shared';

/** JSON escapes line breaks, so the data always stays on one line. */
export function formatEvent({ event, ...data }: ChatEvent): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/** A comment line: clients ignore it, and it keeps proxies from closing a quiet connection. */
export const PING = ': ping\n\n';
