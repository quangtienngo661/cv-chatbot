import { vi } from 'vitest';
import { ProviderError } from '../types.js';
import { ChatRunner, type ChatRunnerEvent } from './chat-runner.js';
import { CANARY, content, end, input, reasoning, settle, setup, usage, USAGE, type Step } from './fakes.spec-helper.js';

const A = 'The first part of the answer. ';
const B = 'The second part of the answer. ';
const answer: Step = { stream: [reasoning, content(A), content(B), usage, end()] };
const unavailable: Step = { error: new ProviderError('server_error', 503) };

function chatter(o: Parameters<typeof setup>[0]) {
  const s = setup(o);
  const runner = new ChatRunner(s.gateway);
  return {
    ...s,
    async run(over: Parameters<typeof input>[0] = {}) {
      const events: ChatRunnerEvent[] = [];
      const result = await settle(
        (async () => {
          for await (const event of runner.run(input(over))) events.push(event);
        })(),
      );
      const text = events.flatMap((e) => (e.event === 'delta' ? [e.text] : [])).join('');
      return { events, text, code: result.error?.code, ms: result.ms };
    },
  };
}

describe('ChatRunner', () => {
  beforeEach(() => void vi.useFakeTimers({ now: Date.parse('2026-12-24T10:00:00Z') }));
  afterEach(() => void vi.useRealTimers());

  it('sends meta, the answer and done', async () => {
    const c = chatter({ groq: [answer] });
    const { events, text, code } = await c.run();
    expect(code).toBeUndefined();
    expect(events[0]).toEqual({ event: 'meta', provider: 'groq', model: 'openai/gpt-oss-120b' });
    expect(events.at(-1)).toEqual({ event: 'done', usage: USAGE, truncated: false });
    expect(events.slice(1, -1).every((e) => e.event === 'delta')).toBe(true);
    expect(text).toBe(A + B);
    expect(c.telemetry.rows[0]).toMatchObject({ kind: 'chat', outcome: 'ok', ttftMs: 0, usage: USAGE });
    expect(c.groq.calls[0]!.request).toMatchObject({ json: false, maxCompletionTokens: 1500 });
  });

  it('delivers an answer shorter than the canary, and passes truncation on', async () => {
    const c = chatter({ groq: [{ stream: [content('Yes.'), end(true)] }] });
    const { events } = await c.run();
    expect(events).toEqual([
      { event: 'meta', provider: 'groq', model: 'openai/gpt-oss-120b' },
      { event: 'delta', text: 'Yes.' },
      { event: 'done', usage: { inputTokens: null, cachedTokens: null, outputTokens: null }, truncated: true },
    ]);
  });

  it('names the provider that really answered', async () => {
    const c = chatter({ groq: [unavailable], cloudflare: [answer] });
    const { events } = await c.run();
    expect(events[0]).toMatchObject({ event: 'meta', provider: 'cloudflare' });
    expect(events.filter((e) => e.event === 'meta')).toHaveLength(1);
    expect(c.outcomes()).toEqual(['server_error', 'server_error', 'ok']);
  });

  it('does not switch provider once text has been sent', async () => {
    const broken: Step = { stream: [content(A), content(B), { fail: new ProviderError('server_error') }] };
    const c = chatter({ groq: [broken], cloudflare: [answer] });
    const { events, code } = await c.run();
    expect(code).toBe('STREAM_INTERRUPTED');
    expect(events.filter((e) => e.event === 'delta').length).toBeGreaterThan(0);
    expect(events.some((e) => e.event === 'done')).toBe(false);
    expect([c.groq.calls.length, c.cloudflare.calls.length]).toEqual([1, 0]);
    expect(c.outcomes()).toEqual(['interrupted']);
  });

  it('falls back when the failure comes while everything is still held back', async () => {
    const early: Step = { stream: [content('ab'), { fail: new ProviderError('unavailable', 404) }] };
    const c = chatter({ groq: [early], cloudflare: [answer] });
    const { text, code } = await c.run();
    expect([code, text]).toEqual([undefined, A + B]);
  });

  it('stops before a canary that is split across chunks', async () => {
    const leaking: Step = { stream: [content(`${A}ref-`), content('canary tail'), end()] };
    const c = chatter({ groq: [leaking], cloudflare: [answer] });
    const { text, code } = await c.run();
    expect(code).toBe('INJECTION_SUSPECTED');
    expect(text).not.toContain('ref-');
    expect(text.length).toBeGreaterThan(0);
    expect(c.cloudflare.calls).toHaveLength(0);
    expect(c.outcomes()).toEqual(['injection_suspected']);
  });

  it('treats an empty answer as invalid and tries the next provider', async () => {
    const empty: Step = { stream: [reasoning, usage, end()] };
    const c = chatter({ groq: [empty], cloudflare: [answer] });
    expect((await c.run()).text).toBe(A + B);
    expect(c.outcomes()).toEqual(['invalid_output', 'ok']);
  });

  it('gives a provider 15 seconds to show activity, without a second try', async () => {
    const c = chatter({ groq: [{ hang: true }], cloudflare: [answer] });
    const { ms, text } = await c.run();
    expect([ms, text]).toEqual([15_000, A + B]);
    expect(c.groq.calls).toHaveLength(1);
    expect(c.outcomes()).toEqual(['timeout', 'ok']);
  });

  it('counts reasoning as activity', async () => {
    const thinking: Step = {
      stream: [
        { waitMs: 10_000 },
        reasoning,
        { waitMs: 10_000 },
        reasoning,
        { waitMs: 10_000 },
        reasoning,
        { waitMs: 10_000 },
        content(A),
        end(),
      ],
    };
    const c = chatter({ groq: [thinking] });
    const { code, ms } = await c.run();
    expect([code, ms]).toEqual([undefined, 40_000]);
    expect(c.telemetry.rows[0]!.ttftMs).toBe(40_000);
  });

  it('interrupts after a 20 second gap', async () => {
    const stalling: Step = { stream: [content(A), { waitMs: 25_000 }, content(B), end()] };
    const c = chatter({ groq: [stalling] });
    const { code, ms } = await c.run();
    expect([code, ms]).toEqual(['STREAM_INTERRUPTED', 20_000]);
  });

  it('records an abort by the caller as aborted', async () => {
    const slow: Step = { stream: [content(A), { waitMs: 5000 }, content(B), end()] };
    const c = chatter({ groq: [slow], cloudflare: [answer] });
    const caller = new AbortController();
    setTimeout(() => caller.abort(), 100);
    const { ms } = await c.run({ signal: caller.signal });
    expect(ms).toBe(100);
    expect(c.groq.calls[0]!.signal.aborted).toBe(true);
    expect(c.outcomes()).toEqual(['aborted']);
    expect(c.cloudflare.calls).toHaveLength(0);
  });

  it('records an attempt the consumer stopped reading', async () => {
    const s = setup({ groq: [answer] });
    for await (const event of new ChatRunner(s.gateway).run(input())) if (event.event === 'delta') break;
    expect(s.outcomes()).toEqual(['aborted']);
  });

  it('does not use the canary check as a filter for ordinary text', async () => {
    const c = chatter({ groq: [{ stream: [content(`ref is short for reference. ${CANARY.slice(0, 5)}!`), end()] }] });
    expect((await c.run()).code).toBeUndefined();
  });
});
