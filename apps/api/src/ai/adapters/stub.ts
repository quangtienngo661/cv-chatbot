import { estimateTokens, type ProviderId, type Review, type Usage } from '@cvf/shared';
import { ProviderError, type CompletionRequest, type ProviderAdapter, type StreamChunk } from '../types.js';

/** The sample review of the approved mockup (a fictional CV). */
export const STUB_REVIEW: Review = {
  verdict:
    "A solid junior backend CV with relevant projects. It lists duties more than results, so a recruiter can't " +
    'tell how much you achieved.',
  strengths: [
    { title: 'Relevant projects', detail: 'Two of your three projects use the same stack as most backend job posts.' },
    { title: 'Clear structure', detail: 'Sections are in the expected order and easy to scan.' },
    { title: 'Consistent internship story', detail: 'Your internship tasks grow from bug fixes to owning a feature.' },
  ],
  fixes: [
    { title: 'Add results to your bullets', detail: 'Only one of nine bullets has a number. Say what changed.' },
    { title: 'Shorten the skills list', detail: '24 skills hide the five you know well.' },
    { title: 'Move education down', detail: 'Your internship says more than your coursework. Put it first.' },
  ],
  rewrites: [
    {
      original: 'Responsible for developing REST APIs for the order management system.',
      improved:
        'Built [number] REST APIs for the order management system, cutting response time from [before] to [after].',
      why: 'Starts with what you did and leaves room for the result. Replace the brackets with your real numbers.',
    },
    {
      original: 'Worked with the team to fix bugs in the payment module.',
      improved:
        'Fixed [number] bugs in the payment module with a team of [size], reducing failed payments by [percent].',
      why: 'Shows your share of the work and why it mattered.',
    },
  ],
  suggestedQuestions: [
    'Which bullet should I fix first?',
    'How do I find numbers for my results?',
    'What should my skills section keep?',
  ],
};

export const STUB_ANSWER = [
  'Start with the **REST API** bullet. It is your strongest work, and right now it reads like a job description.',
  '',
  'Three ways to find a number for it:',
  '',
  '- Count the endpoints in the repository.',
  '- Compare response times in your old monitoring screenshots or pull requests.',
  '- Ask your former mentor how many orders the system handled each day.',
  '',
  "If you can't confirm a number, describe the scope instead, for example “used by the whole warehouse team”.",
].join('\n');

const DEFAULT_DELAY_MS = 40;
/** A `cut` stream fails after this many chunks, more text than the canary hold-back keeps. */
const CUT_AFTER = 20;

/**
 * Scripted provider for tests and local development. A directive such as [[stub:groq=503]] anywhere in the
 * messages changes what that provider does: 503, 429, hang, badjson, fence, canary or cut.
 */
export class StubAdapter implements ProviderAdapter {
  private readonly delayMs: number;

  constructor(
    readonly id: ProviderId,
    o: { chunkDelayMs?: number } = {},
  ) {
    this.delayMs = o.chunkDelayMs ?? DEFAULT_DELAY_MS;
  }

  async complete(r: CompletionRequest, signal: AbortSignal) {
    const mode = await this.begin(r, signal);
    let text = r.json ? JSON.stringify(STUB_REVIEW) : STUB_ANSWER;
    if (mode === 'badjson') text = 'The review is not ready yet.';
    if (mode === 'fence') text = `\`\`\`json\n${text}\n\`\`\``;
    if (mode === 'canary') {
      text = JSON.stringify({ ...STUB_REVIEW, verdict: `${canaryOf(r)} ${STUB_REVIEW.verdict}` });
    }
    return { text, usage: usageOf(r, text), truncated: false };
  }

  async *stream(r: CompletionRequest, signal: AbortSignal): AsyncGenerator<StreamChunk> {
    const mode = await this.begin(r, signal);
    yield { type: 'reasoning' };
    const answer = mode === 'canary' ? STUB_ANSWER.replace('\n', `\nReference ${canaryOf(r)}.\n`) : STUB_ANSWER;
    let sent = 0;
    for (const word of answer.split(/(?<=\s)/)) {
      if (mode === 'cut' && sent === CUT_AFTER) throw new ProviderError('server_error');
      await wait(this.delayMs, signal);
      yield { type: 'content', text: word };
      sent++;
    }
    yield { type: 'usage', usage: usageOf(r, answer) };
    yield { type: 'end', truncated: false };
  }

  /** Waits like a real provider would, then applies the failures that happen before any output. */
  private async begin(r: CompletionRequest, signal: AbortSignal): Promise<string | undefined> {
    const directives = r.messages
      .flatMap((m) => [...m.content.matchAll(/\[\[stub:(\w+)=(\w+)\]\]/g)])
      .find((match) => match[1] === this.id);
    const mode = directives?.[2];
    await wait(this.delayMs, signal);
    if (mode === '503') throw new ProviderError('server_error', 503);
    if (mode === '429') throw new ProviderError('rate_limited', 429);
    if (mode === 'hang') await wait(null, signal);
    return mode;
  }
}

/** Resolves after `ms`, or never when null; rejects as soon as the caller gives up. */
function wait(ms: number | null, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new ProviderError('aborted'));
    let timer: NodeJS.Timeout | undefined;
    const onAbort = () => {
      clearTimeout(timer);
      reject(new ProviderError('aborted'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    if (ms === null) return;
    timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
  });
}

const canaryOf = (r: CompletionRequest) =>
  /ref-[0-9a-f]{24}/.exec(r.messages.find((m) => m.role === 'system')?.content ?? '')?.[0] ?? '';

const usageOf = (r: CompletionRequest, answer: string): Usage => ({
  inputTokens: estimateTokens(r.messages.map((m) => m.content).join('')),
  cachedTokens: 0,
  outputTokens: estimateTokens(answer),
});
