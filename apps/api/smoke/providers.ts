// Calls Groq and Cloudflare with two fictional CVs and prints what spec §17 asks about: status, timings, token
// counts and rate-limit headers. It never prints CV text, answers, keys or addresses.
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { estimateTokens, type ProviderId, type Review } from '@cvf/shared';
import { createAdapter } from '../src/ai/adapters/create.js';
import { parseReview } from '../src/ai/gateway/parse-review.js';
import { ProviderError, type CompletionRequest, type ProviderAdapter } from '../src/ai/types.js';
import { TUNING } from '../src/config/tuning.js';
import { liveConfig } from '../eval/live-config.js';
import { assembleChat, assembleReview, type ChatMessage } from '../src/prompts/assemble.js';
import { DEFAULT_PROMPTS } from '../src/prompts/prompt-source.js';

type Id = Extract<ProviderId, 'groq' | 'cloudflare'>;

/** Free plans allow few tokens a minute, so a Groq call that used many waits this long for the next. */
const MINUTE = 62_000;
const MODEL: Record<Id, string> = { groq: 'openai/gpt-oss-120b', cloudflare: '@cf/openai/gpt-oss-120b' };

const { env, limits } = liveConfig(process.env);
// From dist-eval/smoke/, where this runs.
const cv = (language: string) => readFileSync(new URL(`../../smoke/cv-${language}.txt`, import.meta.url), 'utf8');
const secrets = { canary: 'ref-smoke-canary', envelopeId: 'smoke0000001' };

/** What the last HTTP response said, apart from its content. */
let seen: { status?: number; rate: Record<string, string>; error?: { code?: unknown; type?: unknown } } = { rate: {} };
const watch: typeof fetch = async (url, init) => {
  const res = await fetch(url, init);
  const rate = [...res.headers].filter(([name]) => name.startsWith('x-ratelimit-') || name === 'retry-after');
  seen = { status: res.status, rate: Object.fromEntries(rate.map(([n, v]) => [n.replace('x-ratelimit-', ''), v])) };
  if (!res.ok) {
    const body = (await res
      .clone()
      .json()
      .catch(() => null)) as {
      error?: { code?: unknown; type?: unknown };
      errors?: { code?: unknown }[];
    } | null;
    // Codes and types only: a message can quote the request or part of the key.
    seen.error = { code: body?.error?.code ?? body?.errors?.[0]?.code, type: body?.error?.type };
  }
  return res;
};

const adapter = (id: Id, apiKey?: string): ProviderAdapter =>
  createAdapter(
    id,
    id === 'groq'
      ? { apiKey: apiKey ?? env.GROQ_API_KEY ?? '' }
      : { apiKey: apiKey ?? env.CLOUDFLARE_API_TOKEN ?? '', accountId: env.CLOUDFLARE_ACCOUNT_ID },
    watch,
  );

let calls = { groq: 0, cloudflare: 0 };
const request = (id: Id, messages: ChatMessage[], json: boolean): CompletionRequest => ({
  model: MODEL[id],
  messages,
  maxCompletionTokens: limits.providers[id].maxOutputTokens,
  reasoningEffort: TUNING.reasoningEffort[id],
  json,
});

const failure = (error: unknown) =>
  error instanceof ProviderError ? { failed: error.kind, ...seen.error } : { failed: (error as Error).name };

function print(label: string, data: object) {
  console.log(`${label.padEnd(28)} ${JSON.stringify(data)}`);
}

const estimate = (messages: ChatMessage[]) => estimateTokens(messages.map((m) => m.content).join(''));

/** Lengths show whether the prompt's limits are kept, without showing the review. */
const lengths = (r: Review) => ({
  verdict: r.verdict.length,
  title: Math.max(...[...r.strengths, ...r.fixes].map((p) => p.title.length)),
  text: Math.max(...r.rewrites.flatMap((w) => [w.original.length, w.improved.length, w.why.length])),
  question: Math.max(...r.suggestedQuestions.map((q) => q.length)),
  placeholders: r.rewrites.filter((w) => /\[[a-z ]+\]/i.test(w.improved)).length,
});

async function review(id: Id, language: string): Promise<Review | undefined> {
  const messages = assembleReview({ body: DEFAULT_PROMPTS.review, cvText: cv(language), secrets });
  const started = performance.now();
  calls[id]++;
  try {
    const result = await adapter(id).complete(request(id, messages, true), AbortSignal.timeout(60_000));
    const parsed = parseReview(result.text);
    print(`${id} review ${language}`, {
      status: seen.status,
      ms: Math.round(performance.now() - started),
      estimate: estimate(messages),
      ...result.usage,
      truncated: result.truncated,
      valid: parsed.ok || parsed.reason,
      ...(parsed.ok && lengths(parsed.review)),
      rate: seen.rate,
    });
    return parsed.ok ? parsed.review : undefined;
  } catch (error) {
    print(`${id} review ${language}`, {
      ms: Math.round(performance.now() - started),
      status: seen.status,
      ...failure(error),
    });
    return undefined;
  }
}

/** Two turns about one CV: the second starts with the same text as the first, which a provider may cache. */
async function chat(id: Id, language: string, prior: Review) {
  const questions = ['Which bullet should I rewrite first, and why?', 'Show me that bullet rewritten in one line.'];
  const history: { role: 'user' | 'assistant'; content: string }[] = [];
  for (const [turn, question] of questions.entries()) {
    const messages = assembleChat({
      body: DEFAULT_PROMPTS.chat,
      cvText: cv(language),
      review: prior,
      history,
      question,
      secrets,
    });
    const started = performance.now();
    let first: number | undefined;
    let answer = '';
    let usage = {};
    let truncated: boolean | undefined;
    calls[id]++;
    try {
      for await (const chunk of adapter(id).stream(request(id, messages, false), AbortSignal.timeout(60_000))) {
        first ??= Math.round(performance.now() - started);
        if (chunk.type === 'content') answer += chunk.text;
        if (chunk.type === 'usage') usage = chunk.usage;
        if (chunk.type === 'end') truncated = chunk.truncated;
      }
      print(`${id} chat ${language} turn ${turn + 1}`, {
        status: seen.status,
        firstMs: first,
        ms: Math.round(performance.now() - started),
        estimate: estimate(messages),
        ...usage,
        truncated,
        chars: answer.length,
        rate: seen.rate,
      });
    } catch (error) {
      print(`${id} chat ${language} turn ${turn + 1}`, { status: seen.status, ...failure(error) });
      return;
    }
    history.push({ role: 'user', content: question }, { role: 'assistant', content: answer });
  }
}

/** A tiny request that asks for a long answer: what Groq takes from the minute's tokens shows what it counts. */
async function tokensCounted() {
  const messages: ChatMessage[] = [{ role: 'user', content: 'Reply with the word OK.' }];
  calls.groq++;
  try {
    const result = await adapter('groq').complete(request('groq', messages, false), AbortSignal.timeout(60_000));
    const taken = Number(seen.rate['limit-tokens']) - Number(seen.rate['remaining-tokens']);
    print('groq counted tokens', {
      asked: limits.providers.groq.maxOutputTokens,
      ...result.usage,
      taken,
      rate: seen.rate,
    });
  } catch (error) {
    print('groq counted tokens', { status: seen.status, ...failure(error) });
  }
}

/** The CV alone, asking for a long answer: its real tokens against the estimate, and what the minute is charged. */
async function cvAlone(language: string) {
  const text = cv(language);
  calls.groq++;
  try {
    const result = await adapter('groq').complete(
      { ...request('groq', [{ role: 'user', content: text }], false), maxCompletionTokens: 4000 },
      AbortSignal.timeout(60_000),
    );
    const taken = Number(seen.rate['limit-tokens']) - Number(seen.rate['remaining-tokens']);
    const measured = { chars: text.length, estimate: estimateTokens(text), ...result.usage, asked: 4000, taken };
    print(`groq cv alone ${language}`, measured);
  } catch (error) {
    print(`groq cv alone ${language}`, { status: seen.status, ...failure(error) });
  }
}

/** A wrong key and an unknown model, and what the gateway would make of each. */
async function errors(id: Id) {
  const messages: ChatMessage[] = [{ role: 'user', content: 'hi' }];
  const cases = [
    { name: 'bad key', send: adapter(id, 'not-a-real-key-0000'), model: MODEL[id] },
    { name: 'bad model', send: adapter(id), model: `${MODEL[id]}-does-not-exist` },
  ];
  for (const { name, send, model } of cases) {
    calls[id]++;
    try {
      await send.complete({ ...request(id, messages, false), model }, AbortSignal.timeout(30_000));
      print(`${id} ${name}`, { status: seen.status, failed: false });
    } catch (error) {
      print(`${id} ${name}`, { status: seen.status, ...failure(error) });
    }
  }
}

const parts = process.argv.slice(2);
const wanted = (part: string) => parts.length === 0 || parts.includes(part);

if (wanted('errors')) {
  await errors('groq');
  await errors('cloudflare');
}
if (wanted('cloudflare')) {
  const english = await review('cloudflare', 'en');
  const vietnamese = await review('cloudflare', 'vi');
  await review('cloudflare', 'en');
  if (english) await chat('cloudflare', 'en', english);
  if (vietnamese) await chat('cloudflare', 'vi', vietnamese);
}
if (wanted('groq')) {
  await tokensCounted();
  for (const language of ['en', 'vi']) {
    await sleep(MINUTE);
    const result = await review('groq', language);
    await sleep(MINUTE);
    if (result) await chat('groq', language, result);
  }
}
if (wanted('estimate')) {
  for (const language of ['en', 'vi']) {
    await sleep(MINUTE);
    await cvAlone(language);
  }
}
console.log(`calls: groq ${calls.groq}, cloudflare ${calls.cloudflare}`);
