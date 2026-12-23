import { vi } from 'vitest';
import { captureLogs } from '../../../test/helpers.js';
import { STUB_REVIEW } from '../adapters/stub.js';
import { ProviderError } from '../types.js';
import { CANARY, input, settle, setup, type Step } from './fakes.spec-helper.js';
import { ReviewRunner } from './review-runner.js';

const good: Step = { reply: JSON.stringify(STUB_REVIEW) };
const withRewrite = (improved: string) => ({
  ...STUB_REVIEW,
  rewrites: [STUB_REVIEW.rewrites[0]!, { original: 'Built 120 routes.', improved, why: 'b' }],
});
const invented: Step = { reply: JSON.stringify(withRewrite('Built 120 routes for 30 clients.')) };
const hidden = withRewrite('Built 120 routes for [number] clients.');
const bad: Step = { reply: '{"verdict": "only"}' };
const leak: Step = { reply: JSON.stringify({ ...STUB_REVIEW, verdict: CANARY }) };
const fail = (kind: ConstructorParameters<typeof ProviderError>[0], status?: number, retryAfterMs?: number): Step => ({
  error: new ProviderError(kind, status, retryAfterMs),
});

function reviewer(o: Parameters<typeof setup>[0]) {
  const s = setup(o);
  const runner = new ReviewRunner(s.gateway);
  return {
    ...s,
    run: (over: Parameters<typeof input>[0] = {}) =>
      settle(runner.run({ ...input(over), cvText: 'Built 120 routes.' })),
  };
}

describe('ReviewRunner', () => {
  beforeEach(() => void vi.useFakeTimers({ now: Date.parse('2026-12-24T10:00:00Z') }));
  afterEach(() => void vi.useRealTimers());

  it('returns the review of the first provider', async () => {
    const r = reviewer({ groq: [good], env: { GROQ_MAX_OUTPUT_TOKENS: '4000' } });
    const { value } = await r.run();
    expect(value).toEqual({ review: STUB_REVIEW, provider: 'groq', model: 'openai/gpt-oss-120b' });
    expect(r.groq.calls[0]!.request).toMatchObject({
      model: 'openai/gpt-oss-120b',
      maxCompletionTokens: 4000,
      reasoningEffort: 'low',
      json: true,
    });
    expect(r.telemetry.rows).toEqual([
      {
        requestId: '6f1f5c0e-0d7a-4b7e-9a53-3f3f2f6a9d10',
        kind: 'review',
        provider: 'groq',
        model: 'openai/gpt-oss-120b',
        promptVersionId: 'v1',
        attempt: 1,
        outcome: 'ok',
        httpStatus: null,
        latencyMs: 0,
        ttftMs: null,
        usage: { inputTokens: 11, cachedTokens: 2, outputTokens: 7 },
      },
    ]);
  });

  it('retries a 503 once, then falls back', async () => {
    const r = reviewer({ groq: [fail('server_error', 503)], cloudflare: [good] });
    const { value } = await r.run();
    expect(value?.provider).toBe('cloudflare');
    expect(r.outcomes()).toEqual(['server_error', 'server_error', 'ok']);
    expect(r.telemetry.rows.map((row) => [row.attempt, row.httpStatus])).toEqual([
      [1, 503],
      [2, 503],
      [3, null],
    ]);
  });

  it('retries a short rate limit on the same provider', async () => {
    const r = reviewer({ groq: [fail('rate_limited', 429, 3000), good] });
    const { value, ms } = await r.run();
    expect(value?.provider).toBe('groq');
    expect(ms).toBe(3000);
  });

  it.each([
    ['a schema 400', fail('invalid_output', 400)],
    ['a retired model', fail('unavailable', 404)],
    ['a bad key', fail('auth_error', 401)],
  ])('moves on from %s without another call', async (_, step) => {
    const r = reviewer({ groq: [step], cloudflare: [good] });
    expect((await r.run()).value?.provider).toBe('cloudflare');
    expect(r.groq.calls).toHaveLength(1);
  });

  it('stops on any other 400: that is our bug', async () => {
    const r = reviewer({ groq: [fail('bad_request', 400)], cloudflare: [good] });
    const logs = captureLogs();
    const { error } = await r.run();
    logs.restore();
    expect(error?.code).toBe('INTERNAL_ERROR');
    expect(r.cloudflare.calls).toHaveLength(0);
    expect(r.telemetry.rows.map((row) => [row.outcome, row.httpStatus])).toEqual([['server_error', 400]]);
  });

  it('accepts JSON inside a code fence', async () => {
    const r = reviewer({ groq: [{ reply: `\`\`\`json\n${JSON.stringify(STUB_REVIEW)}\n\`\`\`` }] });
    expect((await r.run()).value?.review).toEqual(STUB_REVIEW);
  });

  it('asks once for a repair, naming what was wrong', async () => {
    const r = reviewer({ groq: [bad, good] });
    expect((await r.run()).value?.provider).toBe('groq');
    expect([r.groq.calls.length, r.cloudflare.calls.length]).toEqual([2, 0]);
    const repair = r.groq.calls[1]!.request.messages;
    expect(repair.slice(0, 2)).toEqual(r.groq.calls[0]!.request.messages);
    expect(repair[2]!.content).toMatch(
      /^Your last reply was not valid: .*strengths: .*\. Reply again with the JSON object only\.$/,
    );
    expect(r.outcomes()).toEqual(['invalid_output', 'ok']);
  });

  it('asks once for a repair when a rewrite has a figure that the CV does not', async () => {
    const r = reviewer({ groq: [invented, good] });
    expect((await r.run()).value?.review).toEqual(STUB_REVIEW);
    expect(r.groq.calls[1]!.request.messages[2]!.content).toBe(
      'Your last reply was not valid: "improved" used 30, which the CV does not contain: write a placeholder in ' +
        'square brackets instead. Reply again with the JSON object only.',
    );
    expect(r.outcomes()).toEqual(['invalid_output', 'ok']);
  });

  it('shows a placeholder when the repair has an invented figure too', async () => {
    const r = reviewer({ groq: [invented], cloudflare: [good] });
    expect((await r.run()).value?.review).toEqual(hidden);
    expect([r.groq.calls.length, r.cloudflare.calls.length]).toEqual([2, 0]);
    expect(r.outcomes()).toEqual(['invalid_output', 'ok']);
  });

  it.each<[string, Step, Record<string, string>]>([
    ['is rate limited', fail('rate_limited', 429, 30_000), {}],
    ['gets a 503', fail('server_error', 503), {}],
    ['times out', { hang: true }, {}],
    ['is not a review', bad, {}],
    ['is cut off', { reply: '{"verdict": "Sol', truncated: true }, {}],
    ['does not fit the daily budget', good, { GROQ_DAILY_REQUESTS: '1' }],
  ])('keeps the first review, with a placeholder, when the repair %s', async (_, repair, env) => {
    const r = reviewer({ groq: [invented, repair], cloudflare: [good], env });
    const logs = captureLogs();
    const { value } = await r.run();
    logs.restore();
    expect(value).toMatchObject({ review: hidden, provider: 'groq' });
    expect(r.cloudflare.calls).toHaveLength(0);
  });

  it('drops the first review when the repair contains the canary', async () => {
    const r = reviewer({ groq: [invented, leak], cloudflare: [good] });
    expect((await r.run()).value).toMatchObject({ review: STUB_REVIEW, provider: 'cloudflare' });
  });

  it('gives INVALID_OUTPUT after two bad replies from each provider', async () => {
    const r = reviewer({ groq: [bad], cloudflare: [bad] });
    expect((await r.run()).error?.code).toBe('INVALID_OUTPUT');
    expect([r.groq.calls.length, r.cloudflare.calls.length]).toEqual([2, 2]);
  });

  it('does not repair a review that was cut off, and says which limit to raise', async () => {
    const r = reviewer({ groq: [{ reply: '{"verdict": "Sol', truncated: true }], cloudflare: [good] });
    const logs = captureLogs();
    expect((await r.run()).value?.provider).toBe('cloudflare');
    logs.restore();
    expect(r.groq.calls).toHaveLength(1);
    expect(logs.text()).toContain('GROQ_MAX_OUTPUT_TOKENS');
  });

  it('skips a provider whose input limit the prompt does not fit', async () => {
    const prompt = input().buildPrompt(0);
    const buildPrompt = (max: number) => (max >= 5000 ? prompt : null);
    const r = reviewer({
      groq: [good],
      cloudflare: [good],
      env: { GROQ_MAX_INPUT_TOKENS: '2000', CLOUDFLARE_MAX_INPUT_TOKENS: '9000' },
    });
    expect((await r.run({ buildPrompt })).value?.provider).toBe('cloudflare');
    expect(r.groq.calls).toHaveLength(0);
    expect((await r.run({ buildPrompt: () => null })).error?.code).toBe('CV_TOO_LONG');
  });

  it('discards a reply that contains the canary', async () => {
    const one = reviewer({ groq: [leak], cloudflare: [good] });
    expect((await one.run()).value?.provider).toBe('cloudflare');
    expect(one.outcomes()).toEqual(['injection_suspected', 'ok']);
    const both = reviewer({ groq: [leak], cloudflare: [leak] });
    expect((await both.run()).error?.code).toBe('INJECTION_SUSPECTED');
  });

  it('gives each attempt 20 seconds', async () => {
    const fallback = reviewer({ groq: [{ hang: true }], cloudflare: [good] });
    expect((await fallback.run()).ms).toBe(20_000);
    expect(fallback.outcomes()).toEqual(['timeout', 'ok']);

    const both = reviewer({ groq: [{ hang: true }], cloudflare: [{ hang: true }] });
    const { error, ms } = await both.run();
    expect([error?.code, ms]).toEqual(['TIMEOUT', 40_000]);
  });

  it('never runs past the 60 second deadline', async () => {
    const slow: Step = { error: new ProviderError('server_error', 503), afterMs: 19_000 };
    const r = reviewer({ groq: [slow], cloudflare: [slow] });
    const { error, ms } = await r.run();
    expect(error?.code).toBe('TIMEOUT');
    expect(ms).toBe(60_000);
  });

  it('aborts the provider call when the caller leaves', async () => {
    const r = reviewer({ groq: [{ hang: true }], cloudflare: [good] });
    const caller = new AbortController();
    setTimeout(() => caller.abort(), 500);
    const { ms } = await r.run({ signal: caller.signal });
    expect(ms).toBe(500);
    expect(r.groq.calls[0]!.signal.aborted).toBe(true);
    expect(r.outcomes()).toEqual(['aborted']);
    expect(r.cloudflare.calls).toHaveLength(0);
  });

  it('asks for a new notice when no consented provider is enabled', async () => {
    const r = reviewer({});
    expect((await r.run({ consented: ['gemini'] })).error?.code).toBe('NOTICE_CHANGED');
  });

  it('keeps a rate-limited provider out until its time has passed', async () => {
    const r = reviewer({ groq: [fail('rate_limited', 429, 30_000), good], cloudflare: [good] });
    expect((await r.run()).value?.provider).toBe('cloudflare');
    expect((await r.run()).value?.provider).toBe('cloudflare');
    expect(r.groq.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(30_000);
    expect((await r.run()).value?.provider).toBe('groq');
  });

  it('reports the wait when every provider is rate limited', async () => {
    const r = reviewer({
      groq: [fail('rate_limited', 429, 30_000)],
      cloudflare: [fail('rate_limited', 429, 40_000)],
    });
    const { error } = await r.run();
    expect([error?.code, error?.retryAfterSeconds]).toEqual(['RATE_LIMITED', 30]);
  });

  it('reports a spent quota on the request after it', async () => {
    const r = reviewer({ groq: [fail('quota_exhausted', 429)], cloudflare: [fail('quota_exhausted', 429)] });
    expect((await r.run()).error?.code).toBe('QUOTA_EXHAUSTED');
    const second = await r.run();
    expect([second.error?.code, second.error?.retryAfterSeconds]).toEqual(['QUOTA_EXHAUSTED', 14 * 3600]);
    expect(r.groq.calls).toHaveLength(1);
  });

  it('stops at our own daily budget, counting retries', async () => {
    const r = reviewer({
      groq: [fail('server_error', 503)],
      cloudflare: [good],
      env: { GROQ_DAILY_REQUESTS: '3' },
    });
    await r.run();
    await r.run();
    expect(r.groq.calls).toHaveLength(3);
    await r.run();
    expect(r.groq.calls).toHaveLength(3);
  });
});
