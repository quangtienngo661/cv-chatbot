import { estimateTokens, type HistoryMessage, type Review } from '@cvf/shared';
import { STUB_REVIEW } from '../ai/adapters/stub.js';
import { CHAT_V1 } from '../prompts/seed/chat.v1.js';
import { chatPromptBuilder, trimHistory } from './context-window.js';

const pair = (n: number, answer = `answer ${n}`): HistoryMessage[] => [
  { role: 'user', content: `question ${n}` },
  { role: 'assistant', content: answer },
];
const fit = (history: HistoryMessage[], maxInputTokens: number, fixedTokens = 0) =>
  trimHistory({ fixedTokens, history, maxInputTokens, assistantChars: 1200 });

describe('trimHistory', () => {
  const long = `${'a'.repeat(1500)}${'z'.repeat(1500)}`;
  const history = [...pair(1, long), ...pair(2), ...pair(3), ...pair(4)];

  it('leaves a history that fits alone, long answers included', () => {
    expect(fit(history, 5000)).toEqual(history);
  });

  it('cuts long answers first, keeping the start', () => {
    const cut = fit(history, 600);
    expect(cut).toHaveLength(8);
    expect(cut[1]!.content).toBe(`${long.slice(0, 1200)}…`);
    expect(cut.slice(2)).toEqual(history.slice(2));
  });

  it('keeps the end of an unfinished answer, so that the AI can continue it', () => {
    const unfinished: HistoryMessage[] = [
      { role: 'user', content: 'q' },
      { role: 'assistant', content: long, incomplete: true },
    ];
    expect(fit(unfinished, 500)).toEqual([
      unfinished[0],
      { role: 'assistant', content: `…${long.slice(-1200)}`, incomplete: true },
    ]);
  });

  it('does not touch a long question', () => {
    const asked: HistoryMessage[] = [{ role: 'user', content: long }, pair(1)[1]!];
    expect(fit(asked, 5000)).toEqual(asked);
    expect(fit(asked, 500)).toEqual([]);
  });

  it('then drops whole pairs, oldest first, down to none', () => {
    const four = [...pair(1), ...pair(2), ...pair(3), ...pair(4)];
    const size = (messages: HistoryMessage[]) =>
      estimateTokens(messages.map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`).join('\n'));
    expect(fit(four, size(four))).toEqual(four);
    expect(fit(four, size(four) - 1)).toEqual(four.slice(2));
    expect(fit(four, size(four.slice(4)) + 100, 100)).toEqual(four.slice(4));
    expect(fit(four, 3)).toEqual([]);
  });
});

/** Every text at the longest ReviewSchema allows. */
const text = (n: number) => 'x'.repeat(n);
const maxItem = { title: text(120), detail: text(600) };
const maxReview: Review = {
  verdict: text(400),
  strengths: [maxItem, maxItem, maxItem],
  fixes: [maxItem, maxItem, maxItem],
  rewrites: Array.from({ length: 3 }, () => ({ original: text(600), improved: text(600), why: text(600) })),
  suggestedQuestions: [text(120), text(120), text(120)],
};

describe('chatPromptBuilder', () => {
  const build = (o: Partial<Parameters<typeof chatPromptBuilder>[0]> = {}) =>
    chatPromptBuilder({
      body: CHAT_V1,
      promptVersionId: 'v7',
      secrets: { envelopeId: 'abc123', canary: 'ref-000' },
      cvText: 'c'.repeat(600),
      review: STUB_REVIEW,
      history: [],
      question: 'What next?',
      ...o,
    });
  const user = (prompt: ReturnType<ReturnType<typeof build>>) => prompt!.messages[1]!.content;

  it('sends the whole review when there is room', () => {
    const prompt = build()(5000);
    expect([prompt!.canary, prompt!.promptVersionId]).toEqual(['ref-000', 'v7']);
    expect(user(prompt)).toContain(JSON.stringify(STUB_REVIEW));
    expect(user(prompt)).toContain('Question: What next?');
  });

  it('fits the longest CV, review and question in the default limit, with the review shortened', () => {
    const prompt = build({ cvText: 'c'.repeat(9000), review: maxReview, question: text(1000) })(5000);
    expect(prompt).not.toBeNull();
    expect(user(prompt)).not.toContain('"why"');
    expect(estimateTokens(prompt!.messages.map((m) => m.content).join(''))).toBeLessThanOrEqual(5000);
  });

  it('chooses the form of the review without looking at the question or the history', () => {
    const short = build({ cvText: 'c'.repeat(9000), review: maxReview })(5000);
    expect(user(short)).not.toContain('"why"');
  });

  it('shortens the review when the whole one would leave less than 800 tokens for the history', () => {
    const question = text(1000);
    const size = estimateTokens(
      build({ question })(100_000)!
        .messages.map((m) => m.content)
        .join(''),
    );
    expect(user(build({ question })(size + 800))).toContain('"why"');
    expect(user(build({ question })(size + 799))).not.toContain('"why"');
  });

  it('keeps only the verdict and the fixes of a review that is still too long when shortened', () => {
    // Quotes double in size when the review is written as JSON.
    const quotes = (n: number) => '"'.repeat(n);
    const item = { title: quotes(120), detail: quotes(600) };
    const escaped: Review = {
      verdict: quotes(400),
      strengths: [item, item, item],
      fixes: [item, item, item],
      rewrites: Array.from({ length: 3 }, () => ({ original: quotes(600), improved: quotes(600), why: quotes(600) })),
      suggestedQuestions: [quotes(120), quotes(120), quotes(120)],
    };
    const prompt = build({ cvText: 'c'.repeat(9000), review: escaped, question: text(1000) })(5000);
    expect(prompt).not.toBeNull();
    expect(user(prompt)).toContain('"fixes"');
    expect(user(prompt)).not.toContain('"rewrites"');
    expect(estimateTokens(prompt!.messages.map((m) => m.content).join(''))).toBeLessThanOrEqual(5000);
  });

  it('gives null when not even the verdict and the fixes fit', () => {
    expect(build({ cvText: 'c'.repeat(9000), review: maxReview })(3500)).toBeNull();
  });

  it('trims the history to what is left', () => {
    const history = [...pair(1, 'o'.repeat(8000)), ...pair(2, 'n'.repeat(8000))];
    const prompt = build({ cvText: 'c'.repeat(9000), history })(5000);
    expect(estimateTokens(prompt!.messages.map((m) => m.content).join(''))).toBeLessThanOrEqual(5000);
    expect(user(prompt)).toContain('question 2');
  });
});
