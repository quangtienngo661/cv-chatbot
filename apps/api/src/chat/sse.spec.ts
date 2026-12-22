import { formatEvent, PING } from './sse.js';

describe('formatEvent', () => {
  it('writes the name and one line of data', () => {
    expect(formatEvent({ event: 'delta', text: 'a\nb\r\n' })).toBe('event: delta\ndata: {"text":"a\\nb\\r\\n"}\n\n');
  });

  it('pings with a comment line', () => {
    expect(PING).toBe(': ping\n\n');
  });
});
