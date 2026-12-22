import { CanaryHoldback } from './canary.js';

const run = (chunks: string[]) => {
  const holdback = new CanaryHoldback('ref-abc');
  const out = chunks.map((c) => holdback.push(c));
  return { hit: out.some((o) => o.hit), text: out.map((o) => o.safe).join('') + holdback.flush() };
};

describe('CanaryHoldback', () => {
  it('passes ordinary text through, in full', () => {
    expect(run(['hi ref', ' done'])).toEqual({ hit: false, text: 'hi ref done' });
    expect(run(['a', 'b', 'c'])).toEqual({ hit: false, text: 'abc' });
  });

  it('never releases the start of a canary that is split across chunks', () => {
    const result = run(['hello ref-', 'abc!', ' more']);
    expect(result.hit).toBe(true);
    expect(result.text).not.toContain('ref-');
    expect('hello '.startsWith(result.text)).toBe(true);
  });

  it('catches a canary sent one character at a time', () => {
    const result = run('x ref-abc y'.split(''));
    expect(result.hit).toBe(true);
    expect(result.text).not.toContain('r');
  });

  it('holds back one character less than the canary', () => {
    const holdback = new CanaryHoldback('ref-abc');
    expect(holdback.push('0123456789')).toEqual({ safe: '0123', hit: false });
    expect(holdback.flush()).toBe('456789');
  });
});
