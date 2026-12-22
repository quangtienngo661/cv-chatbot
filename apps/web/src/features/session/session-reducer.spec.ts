import { ERROR_META, type ChatEvent, type Review } from '@cvf/shared';
import { initialSession, sessionReducer, type SessionAction, type SessionState } from './session-reducer';

const review = { verdict: 'v' } as Review;
const run = (...actions: SessionAction[]) => actions.reduce(sessionReducer, initialSession);
const toTalk: SessionAction[] = [
  { type: 'fileChosen', file: { name: 'cv.pdf', size: 10 }, consented: ['groq'] },
  { type: 'parsed', session: 0, result: { text: 'CV TEXT', pages: 2, estimatedTokens: 3 } },
  { type: 'reviewed', session: 0, review },
];
const ask = (id: string): SessionAction => ({ type: 'questionAsked', id, question: `question ${id}` });
const event = (id: string, e: ChatEvent, session = 0): SessionAction => ({ type: 'turnEvent', id, session, event: e });
const delta = (id: string, text: string, session = 0) => event(id, { event: 'delta', text }, session);
const done: ChatEvent = {
  event: 'done',
  usage: { inputTokens: null, cachedTokens: null, outputTokens: null },
  truncated: true,
};
const failure: ChatEvent = { event: 'error', code: 'TIMEOUT', ...ERROR_META.TIMEOUT };
const talk = (state: SessionState) => {
  if (state.phase !== 'talk') throw new Error(`phase is ${state.phase}`);
  return state;
};
const statuses = (state: SessionState) => talk(state).turns.map((t) => [t.status, t.answer]);

describe('sessionReducer', () => {
  it('goes from upload over parsing to talk', () => {
    const parsing = run(toTalk[0]!, { type: 'uploadProgress', session: 0, percent: 63 });
    expect(parsing).toMatchObject({ phase: 'parsing', percent: 63, consented: ['groq'] });
    expect(run(...toTalk)).toEqual({
      phase: 'talk',
      session: 0,
      file: { name: 'cv.pdf', pages: 2 },
      cvText: 'CV TEXT',
      consented: ['groq'],
      review,
      reviewError: undefined,
      turns: [],
    });
  });

  it('returns to upload with the error when parsing fails', () => {
    const error = { code: 'CV_NO_TEXT' as const, ...ERROR_META.CV_NO_TEXT };
    expect(run(toTalk[0]!, { type: 'uploadFailed', session: 0, error })).toEqual({
      phase: 'upload',
      session: 0,
      error,
    });
  });

  it('keeps and clears the review error', () => {
    const error = { code: 'TIMEOUT' as const, ...ERROR_META.TIMEOUT };
    const failed = run(toTalk[0]!, toTalk[1]!, { type: 'reviewFailed', session: 0, error });
    expect(talk(failed).reviewError).toEqual(error);
    expect(talk(sessionReducer(failed, { type: 'reviewRetried' })).reviewError).toBeUndefined();
  });

  it('builds up an answer', () => {
    const state = run(...toTalk, ask('1'), delta('1', 'Hel'), delta('1', 'lo'), event('1', done));
    expect(talk(state).turns).toEqual([
      { id: '1', question: 'question 1', answer: 'Hello', status: 'done', truncated: true },
    ]);
  });

  it('keeps earlier turns when one fails', () => {
    const state = run(...toTalk, ask('1'), delta('1', 'a'), event('1', done), ask('2'), event('2', failure));
    expect(statuses(state)).toEqual([
      ['done', 'a'],
      ['failed', ''],
    ]);
    expect(talk(state).turns[1]!.error).toMatchObject({ code: 'TIMEOUT', retryable: true });
  });

  it('marks an answer that broke off as interrupted', () => {
    const state = run(...toTalk, ask('1'), delta('1', 'half'), event('1', failure));
    expect(statuses(state)).toEqual([['interrupted', 'half']]);
  });

  it('keeps the received text on Stop, whatever arrives later', () => {
    const stopped = run(...toTalk, ask('1'), delta('1', 'half'), { type: 'stopTurn' });
    expect(statuses(stopped)).toEqual([['stopped', 'half']]);
    expect(sessionReducer(stopped, delta('1', ' more'))).toBe(stopped);
    expect(sessionReducer(stopped, event('1', done))).toBe(stopped);
  });

  it('takes one question at a time, and none before the review', () => {
    expect(statuses(run(...toTalk, ask('1'), ask('2')))).toEqual([['waiting', '']]);
    expect(statuses(run(toTalk[0]!, toTalk[1]!, ask('1')))).toEqual([]);
  });

  it('replaces the last turn on retry', () => {
    const state = run(...toTalk, ask('1'), event('1', failure), { type: 'turnRetried', id: '2', question: 'again' });
    expect(talk(state).turns).toEqual([{ id: '2', question: 'again', answer: '', status: 'waiting' }]);
    expect(sessionReducer(state, delta('1', 'late'))).toEqual(state);
  });

  it('stores new consent', () => {
    expect(talk(run(...toTalk, { type: 'consentUpdated', consented: ['gemini'] })).consented).toEqual(['gemini']);
  });

  it.each([
    ['startOver', 'upload'],
    ['close', 'closed'],
  ] as const)('leaves nothing of the CV behind after %s', (type, phase) => {
    const state = run(...toTalk, ask('1'), delta('1', 'SECRET'), { type });
    expect(state).toEqual({ phase, session: 1 });
  });

  it('cancels only while there is no review yet', () => {
    expect(run(toTalk[0]!, toTalk[1]!, { type: 'cancelReview' })).toEqual({ phase: 'upload', session: 1 });
    expect(run(toTalk[0]!, { type: 'cancelReview' })).toEqual({ phase: 'upload', session: 1 });
    expect(run(...toTalk, { type: 'cancelReview' }).phase).toBe('talk');
  });

  it('drops everything that belongs to an earlier session', () => {
    const fresh = run(
      ...toTalk,
      { type: 'startOver' },
      { type: 'fileChosen', file: { name: 'b.pdf', size: 1 }, consented: ['groq'] },
      { type: 'parsed', session: 1, result: { text: 'B', pages: 1, estimatedTokens: 1 } },
      { type: 'reviewed', session: 1, review },
      ask('1'),
    );
    expect(sessionReducer(fresh, delta('1', 'old', 0))).toBe(fresh);
    expect(
      sessionReducer(fresh, { type: 'reviewFailed', session: 0, error: { code: 'TIMEOUT', ...ERROR_META.TIMEOUT } }),
    ).toBe(fresh);
  });
});
