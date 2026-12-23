// @vitest-environment node
import type { ChatEvent } from '@cvf/shared';
import { createSseDecoder } from './sse';

const stream =
  ': ping\n\nevent: meta\ndata: {"requestId":"6f1f5c0e-0d7a-4b7e-9a53-3f3f2f6a9d10","provider":"groq","model":"m"}\n\n' +
  'event: delta\ndata: {"text":"café "}\n\n: ping\n\nevent: delta\ndata: {"text":"two\\nlines"}\n\n' +
  'event: done\ndata: {"usage":{"inputTokens":1,"cachedTokens":0,"outputTokens":2},"truncated":false}\n\n';

const bytes = new TextEncoder().encode(stream);
const decode = (...chunks: Uint8Array[]) => {
  const decoder = createSseDecoder();
  return chunks.flatMap((c) => decoder.push(c));
};

describe('createSseDecoder', () => {
  const whole: ChatEvent[] = decode(bytes);

  it('reads the events and skips pings', () => {
    expect(whole.map((e) => e.event)).toEqual(['meta', 'delta', 'delta', 'done']);
    expect(whole.flatMap((e) => (e.event === 'delta' ? [e.text] : []))).toEqual(['café ', 'two\nlines']);
  });

  it('gives the same result wherever the stream is split, inside é too', () => {
    for (let at = 1; at < bytes.length; at++) {
      expect(decode(bytes.slice(0, at), bytes.slice(at))).toEqual(whole);
    }
  });

  it('accepts \\r\\n line ends, however they are split', () => {
    const crlf = new TextEncoder().encode(stream.replaceAll('\n', '\r\n'));
    expect(decode(crlf)).toEqual(whole);
    expect(decode(...Array.from(crlf, (b) => Uint8Array.of(b)))).toEqual(whole);
  });

  it('ignores events it does not know and data it cannot read', () => {
    const odd = 'event: new\ndata: {}\n\nevent: delta\ndata: {oops\n\nevent: delta\ndata: {"text":"ok"}\n\n';
    expect(decode(new TextEncoder().encode(odd))).toEqual([{ event: 'delta', text: 'ok' }]);
  });
});
