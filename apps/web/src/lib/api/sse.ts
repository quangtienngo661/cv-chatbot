import { ChatEventSchema, type ChatEvent } from '@cvf/shared';

const value = (line: string) => line.slice(line.indexOf(':') + 1).replace(/^ /, '');

function toEvent(name: string, data: string): ChatEvent | null {
  try {
    const parsed = ChatEventSchema.safeParse({ event: name, ...(JSON.parse(data) as object) });
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Reads the chat stream as it arrives: a chunk can end anywhere, also in the middle of a character. */
export function createSseDecoder() {
  const text = new TextDecoder();
  let rest = '';
  let name = '';
  let data: string[] = [];

  return {
    push(chunk: Uint8Array): ChatEvent[] {
      const lines = (rest + text.decode(chunk, { stream: true })).split('\n');
      rest = lines.pop()!;
      const events: ChatEvent[] = [];
      for (const raw of lines) {
        const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
        if (line === '') {
          const event = data.length > 0 ? toEvent(name, data.join('\n')) : null;
          if (event) events.push(event);
          name = '';
          data = [];
        } else if (line.startsWith('event:')) {
          name = value(line);
        } else if (line.startsWith('data:')) {
          data.push(value(line));
        }
        // Other lines are comments, such as the ping.
      }
      return events;
    },
  };
}
