import type { ChatEvent, ChatRequest, ParseResponse, Review, ReviewResponse } from '@cvf/shared';
import { act, renderHook, waitFor } from '@testing-library/react';
import { requestReview, streamChat, uploadCv } from '../../lib/api/client';
import { ApiClientError, detail } from '../../lib/api/errors';
import { useSession } from './use-session';

vi.mock('../../lib/api/client', () => ({ uploadCv: vi.fn(), requestReview: vi.fn(), streamChat: vi.fn() }));

const review = { verdict: 'v' } as Review;
const file = new File(['%PDF'], 'cv.pdf');
const parsed: ParseResponse = { text: 'CV TEXT', pages: 1, estimatedTokens: 3 };
const reviewed = { review } as ReviewResponse;
const done: ChatEvent = {
  event: 'done',
  usage: { inputTokens: null, cachedTokens: null, outputTokens: null },
  truncated: false,
};

/** A chat stream that sends one delta and then waits until it is aborted. */
async function* hanging(_: ChatRequest, o: { signal: AbortSignal }): AsyncGenerator<ChatEvent> {
  yield { event: 'delta', text: 'half' };
  await new Promise((_resolve, reject) => o.signal.addEventListener('abort', () => reject(new Error('aborted'))));
}
async function* answering(events: ChatEvent[]): AsyncGenerator<ChatEvent> {
  yield* events;
}

const setup = () => renderHook(() => useSession({ maxHistoryPairs: 4 }));
type Hook = ReturnType<typeof setup>['result'];

const talk = (hook: Hook) => {
  const { state } = hook.current;
  if (state.phase !== 'talk') throw new Error(`phase is ${state.phase}`);
  return state;
};

async function toTalk() {
  vi.mocked(uploadCv).mockResolvedValue(parsed);
  vi.mocked(requestReview).mockResolvedValue(reviewed);
  const view = setup();
  act(() => view.result.current.upload(file, ['groq']));
  await waitFor(() => expect(talk(view.result).review).toEqual(review));
  return view;
}

const leaving = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

beforeEach(() => void vi.resetAllMocks());

describe('useSession', () => {
  it('uploads, then asks for the review with the consented providers', async () => {
    await toTalk();
    const [body, options] = vi.mocked(requestReview).mock.calls[0]!;
    expect(body).toEqual({ cvText: 'CV TEXT', consentedProviders: ['groq'] });
    expect(options.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('shows an upload error on the upload screen', async () => {
    vi.mocked(uploadCv).mockRejectedValue(new ApiClientError(detail('CV_NO_TEXT')));
    const { result } = setup();
    act(() => result.current.upload(file, ['groq']));
    await waitFor(() => expect(result.current.state).toMatchObject({ phase: 'upload', error: { code: 'CV_NO_TEXT' } }));
    expect(requestReview).not.toHaveBeenCalled();
  });

  it('aborts an upload on start over and ignores what still arrives', async () => {
    let finish!: (r: ParseResponse) => void;
    vi.mocked(uploadCv).mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    const { result } = setup();
    act(() => result.current.upload(file, ['groq']));
    act(() => result.current.startOver());
    expect(vi.mocked(uploadCv).mock.calls[0]![1].signal.aborted).toBe(true);
    await act(async () => finish(parsed));
    expect(result.current.state).toEqual({ phase: 'upload', session: 1 });
    expect(requestReview).not.toHaveBeenCalled();
  });

  it('retries a failed review with a new key', async () => {
    vi.mocked(uploadCv).mockResolvedValue(parsed);
    vi.mocked(requestReview)
      .mockRejectedValueOnce(new ApiClientError(detail('TIMEOUT')))
      .mockResolvedValue(reviewed);
    const { result } = setup();
    act(() => result.current.upload(file, ['groq']));
    await waitFor(() => expect(talk(result).reviewError?.code).toBe('TIMEOUT'));
    act(() => result.current.retryReview());
    await waitFor(() => expect(talk(result).review).toEqual(review));
    const [first, second] = vi.mocked(requestReview).mock.calls;
    expect(second![0]).toEqual(first![0]);
    expect(second![1].idempotencyKey).not.toBe(first![1].idempotencyKey);
  });

  it('streams an answer and sends it along with the next question', async () => {
    const { result } = await toTalk();
    vi.mocked(streamChat).mockImplementation(() => answering([{ event: 'delta', text: 'Because.' }, done]));
    act(() => result.current.ask('Why?'));
    await waitFor(() => expect(talk(result).turns.at(-1)).toMatchObject({ answer: 'Because.', status: 'done' }));
    act(() => result.current.ask('And?'));
    await waitFor(() => expect(talk(result).turns).toHaveLength(2));
    const bodies = vi.mocked(streamChat).mock.calls.map(([body]) => body);
    expect(bodies[0]).toMatchObject({ cvText: 'CV TEXT', review, history: [], question: 'Why?' });
    expect(bodies[1]!.history).toEqual([
      { role: 'user', content: 'Why?' },
      { role: 'assistant', content: 'Because.' },
    ]);
  });

  it('stops the stream and keeps the text', async () => {
    const { result } = await toTalk();
    vi.mocked(streamChat).mockImplementation(hanging);
    act(() => result.current.ask('Why?'));
    await waitFor(() => expect(talk(result).turns[0]!.answer).toBe('half'));
    await act(async () => result.current.stop());
    expect(vi.mocked(streamChat).mock.calls[0]![1].signal.aborted).toBe(true);
    expect(talk(result).turns[0]).toMatchObject({ status: 'stopped', answer: 'half' });
  });

  it('retries the last turn in place, without it in the history', async () => {
    const { result } = await toTalk();
    const failed: ChatEvent = { event: 'error', ...detail('TIMEOUT') };
    vi.mocked(streamChat)
      .mockImplementationOnce(() => answering([failed]))
      .mockImplementation(() => answering([{ event: 'delta', text: 'ok' }, done]));
    act(() => result.current.ask('Why?'));
    await waitFor(() => expect(talk(result).turns[0]!.status).toBe('failed'));
    act(() => result.current.retryTurn());
    await waitFor(() => expect(talk(result).turns[0]).toMatchObject({ status: 'done', answer: 'ok' }));
    expect(talk(result).turns).toHaveLength(1);
    expect(vi.mocked(streamChat).mock.calls[1]![0]).toMatchObject({ history: [], question: 'Why?' });
  });

  it('retries a second turn with the first one as its history', async () => {
    const { result } = await toTalk();
    vi.mocked(streamChat).mockImplementationOnce(() => answering([{ event: 'delta', text: 'one' }, done]));
    await act(async () => result.current.ask('first'));
    vi.mocked(streamChat).mockImplementationOnce(() =>
      answering([
        { event: 'delta', text: 'cut' },
        { event: 'error', ...detail('STREAM_INTERRUPTED') },
      ]),
    );
    await act(async () => result.current.ask('second'));
    vi.mocked(streamChat).mockImplementationOnce(() => answering([done]));
    await act(async () => result.current.retryTurn());
    expect(vi.mocked(streamChat).mock.calls[2]![0]).toMatchObject({
      question: 'second',
      history: [
        { role: 'user', content: 'first' },
        { role: 'assistant', content: 'one' },
      ],
    });
  });

  it('asks before the page is left, only while a CV is in memory', async () => {
    const view = setup();
    expect(leaving()).toBe(false);
    view.unmount();
    const { result } = await toTalk();
    expect(leaving()).toBe(true);
    act(() => result.current.close());
    expect(leaving()).toBe(false);
  });

  it('keeps nothing in web storage', async () => {
    const { result } = await toTalk();
    vi.mocked(streamChat).mockImplementation(() => answering([{ event: 'delta', text: 'a' }, done]));
    act(() => result.current.ask('Why?'));
    await waitFor(() => expect(talk(result).turns[0]!.status).toBe('done'));
    expect([localStorage.length, sessionStorage.length, document.cookie]).toEqual([0, 0, '']);
  });
});
