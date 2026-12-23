import { ERROR_META, type ChatEvent, type ChatRequest } from '@cvf/shared';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { getPublicConfig, requestReview, streamChat, uploadCv } from '../../lib/api/client';
import { ApiClientError, detail } from '../../lib/api/errors';
import { config, openApp, openReview, parsed, pdf, reviewed } from '../session/app.spec-helper';
import { STUB_REVIEW } from '../session/review.spec-helper';

vi.mock('../../lib/api/client', () => ({
  getPublicConfig: vi.fn(),
  uploadCv: vi.fn(),
  requestReview: vi.fn(),
  streamChat: vi.fn(),
}));

beforeEach(() => void vi.resetAllMocks());
afterEach(() => void vi.useRealTimers());

const done = (truncated = false): ChatEvent => ({
  event: 'done',
  usage: { inputTokens: null, cachedTokens: null, outputTokens: null },
  truncated,
});
const delta = (text: string): ChatEvent => ({ event: 'delta', text });
const failure = (code: keyof typeof ERROR_META, retryAfterSeconds?: number): ChatEvent => ({
  event: 'error',
  ...detail(code),
  retryAfterSeconds,
});

const answers = (...events: ChatEvent[]) =>
  vi.mocked(streamChat).mockImplementation(async function* () {
    yield* events;
  });

/** A stream the test writes to; it ends when told, or when the app aborts it. */
function liveStream() {
  const queue: (ChatEvent | null)[] = [];
  let wake = () => {};
  const push = async (event: ChatEvent | null) => {
    queue.push(event);
    await act(async () => wake());
  };
  vi.mocked(streamChat).mockImplementation(async function* (_: ChatRequest, o: { signal: AbortSignal }) {
    o.signal.addEventListener('abort', () => wake());
    for (;;) {
      while (queue.length === 0) {
        if (o.signal.aborted) throw new DOMException('aborted', 'AbortError');
        await new Promise<void>((resolve) => (wake = resolve));
      }
      const event = queue.shift()!;
      if (event === null) return;
      yield event;
    }
  });
  return { push };
}

const box = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Your question' });
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const missing = (name: string) => expect(screen.queryByRole('button', { name })).toBeNull();
const asked = () => vi.mocked(streamChat).mock.calls.map(([body]) => body.question);

describe('review', () => {
  it('shows the cards, the rewrites with the new words marked, and the suggestions', async () => {
    await openReview();
    expect(screen.getByText('cv.pdf, 2 pages')).toBeTruthy();
    for (const heading of ['Verdict', 'Strengths', 'What to fix', 'Rewritten bullets', 'Ask a follow-up']) {
      expect(screen.getByRole('heading', { name: heading })).toBeTruthy();
    }
    expect(screen.getByText('changed').tagName).toBe('STRONG');
    expect([...document.querySelectorAll('mark')].map((m) => m.textContent)).toContain('Built [number]');
  });

  it('says when the bullet could not be copied', async () => {
    const user = await openReview();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
    await user.click(screen.getAllByRole('button', { name: 'Copy' })[0]!);
    expect(button("Couldn't copy")).toBeTruthy();
  });

  it('copies the improved bullet as plain text', async () => {
    const user = await openReview();
    const write = vi.spyOn(navigator.clipboard, 'writeText');
    await user.click(screen.getAllByRole('button', { name: 'Copy' })[0]!);
    expect(write).toHaveBeenCalledWith(STUB_REVIEW.rewrites[0]!.improved);
    expect(button('Copied')).toBeTruthy();
    await waitFor(() => missing('Copied'), { timeout: 3000 });
  });

  it('waits with the composer closed, and Cancel returns to the upload', async () => {
    vi.mocked(uploadCv).mockResolvedValue(parsed);
    vi.mocked(requestReview).mockReturnValue(new Promise(() => {}));
    const user = await openApp();
    await user.upload(screen.getByTestId('file-input'), pdf());
    expect(screen.getByText('Reviewing your CV')).toBeTruthy();
    expect(box().disabled).toBe(true);
    await user.click(button('Cancel'));
    expect(screen.getByRole('heading', { name: 'Get feedback on your CV' })).toBeTruthy();
    expect(vi.mocked(requestReview).mock.calls[0]![1].signal.aborted).toBe(true);
  });

  it.each([
    ['a failure worth retrying', 'TIMEOUT', 'Retry'],
    ['one that is not', 'CV_TOO_LONG', 'Start over'],
  ] as const)('offers the way out of %s', async (_, code, action) => {
    vi.mocked(uploadCv).mockResolvedValue(parsed);
    vi.mocked(requestReview)
      .mockRejectedValueOnce(new ApiClientError(detail(code)))
      .mockResolvedValue(reviewed);
    const user = await openApp();
    await user.upload(screen.getByTestId('file-input'), pdf());
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(ERROR_META[code].message);
    await user.click(within(screen.getByRole('main')).getByRole('button', { name: action }));
    if (action === 'Retry') await screen.findByText(STUB_REVIEW.verdict);
    else expect(screen.getByRole('heading', { name: 'Get feedback on your CV' })).toBeTruthy();
  });

  it('asks to read the new notice, then retries with the new consent', async () => {
    vi.mocked(uploadCv).mockResolvedValue(parsed);
    vi.mocked(requestReview)
      .mockRejectedValueOnce(new ApiClientError(detail('NOTICE_CHANGED')))
      .mockResolvedValue(reviewed);
    const user = await openApp();
    await user.upload(screen.getByTestId('file-input'), pdf());
    await screen.findByRole('alert');
    vi.mocked(getPublicConfig).mockResolvedValue({ ...config, providers: ['gemini'] });
    await user.click(button('Read the notice'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Google Gemini/)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Continue' }));
    await screen.findByText(STUB_REVIEW.verdict);
    expect(vi.mocked(requestReview).mock.calls[1]![0].consentedProviders).toEqual(['gemini']);
  });
});

describe('composer', () => {
  it('sends on Enter and breaks the line on Shift+Enter', async () => {
    const user = await openReview();
    answers(delta('a'), done());
    await user.type(box(), 'one{Shift>}{Enter}{/Shift}two');
    expect(box().value).toBe('one\ntwo');
    expect(streamChat).not.toHaveBeenCalled();
    await user.type(box(), '{Enter}');
    expect(asked()).toEqual(['one\ntwo']);
    expect(box().value).toBe('');
  });

  it('ignores Enter while an input method is composing', async () => {
    const user = await openReview();
    await user.type(box(), 'tieng');
    fireEvent.keyDown(box(), { key: 'Enter', isComposing: true });
    expect(streamChat).not.toHaveBeenCalled();
    expect(box().value).toBe('tieng');
  });

  it('keeps Send ready on an empty box, and sends nothing for spaces', async () => {
    const user = await openReview();
    expect(button('Send').disabled).toBe(false);
    await user.type(box(), '   {Enter}');
    await user.click(button('Send'));
    expect(streamChat).not.toHaveBeenCalled();
  });

  it('counts from 900 characters and keeps a longer paste, with Send off', async () => {
    const user = await openReview();
    fireEvent.change(box(), { target: { value: 'x'.repeat(899) } });
    expect(screen.queryByText('899 / 1000')).toBeNull();
    fireEvent.change(box(), { target: { value: 'x'.repeat(900) } });
    expect(screen.getByText('900 / 1000')).toBeTruthy();
    fireEvent.change(box(), { target: { value: 'x'.repeat(1001) } });
    expect(box().value).toHaveLength(1001);
    expect(button('Send').disabled).toBe(true);
    await user.type(box(), '{Enter}');
    expect(streamChat).not.toHaveBeenCalled();
  });

  it('grows with the text, up to 160 px', async () => {
    await openReview();
    Object.defineProperty(box(), 'scrollHeight', { configurable: true, value: 70 });
    fireEvent.change(box(), { target: { value: 'a' } });
    expect(box().style.height).toBe('72px');
    Object.defineProperty(box(), 'scrollHeight', { configurable: true, value: 500 });
    fireEvent.change(box(), { target: { value: 'ab' } });
    expect(box().style.height).toBe('160px');
  });
});

describe('conversation', () => {
  it('shows a suggestion chip as the question, then the reply as it arrives', async () => {
    const user = await openReview();
    const stream = liveStream();
    await user.click(button('Which bullet should I fix first?'));
    expect(asked()).toEqual(['Which bullet should I fix first?']);
    expect(screen.queryByRole('heading', { name: 'Ask a follow-up' })).toBeNull();
    expect(screen.getByText('Writing a reply')).toBeTruthy();
    expect(box().disabled).toBe(true);
    missing('Send');

    await stream.push(delta('Start with '));
    await stream.push(delta('**this**.'));
    expect(screen.queryByText('Writing a reply')).toBeNull();
    expect(screen.getByText('this').tagName).toBe('STRONG');
    expect(screen.queryByText('Reply complete')).toBeNull();

    await stream.push(done());
    await stream.push(null);
    expect(screen.getAllByText('Reply complete')).toHaveLength(1);
    expect(box().disabled).toBe(false);
    expect(document.activeElement).toBe(box());
  });

  it('keeps the text on Stop', async () => {
    const user = await openReview();
    const stream = liveStream();
    await user.type(box(), 'Why?{Enter}');
    await stream.push(delta('Half an answer'));
    await user.click(button('Stop'));
    expect(screen.getByText('Half an answer')).toBeTruthy();
    expect(screen.getByText('Stopped')).toBeTruthy();
    expect(box().disabled).toBe(false);
    missing('Retry');
  });

  it('shows an interrupted reply with its text and a Retry', async () => {
    const user = await openReview();
    answers(delta('The first half'), failure('STREAM_INTERRUPTED'));
    await user.type(box(), 'Why?{Enter}');
    expect(screen.getByText('The first half')).toBeTruthy();
    expect(screen.getByText(`Interrupted. ${ERROR_META.STREAM_INTERRUPTED.message}`)).toBeTruthy();
    answers(delta('The whole answer'), done());
    await user.click(button('Retry'));
    expect(screen.queryByText('The first half')).toBeNull();
    expect(screen.getByText('The whole answer')).toBeTruthy();
    expect(screen.getAllByText('Why?')).toHaveLength(1);
  });

  it('counts down before a busy service can be retried', async () => {
    const user = await openReview();
    answers(failure('RATE_LIMITED', 3));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await user.type(box(), 'Why?{Enter}');
    // The countdown is outside the alert, which would otherwise be read out every second.
    const alert = screen.getByRole('alert');
    const shown = () => alert.parentElement!.textContent;
    expect(alert.textContent).toBe(ERROR_META.RATE_LIMITED.message);
    expect(shown()).toBe(`${ERROR_META.RATE_LIMITED.message} You can retry in 3 seconds.`);
    expect(button('Retry').disabled).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(shown()).toBe(ERROR_META.RATE_LIMITED.message);
    expect(button('Retry').disabled).toBe(false);
  });

  it.each([
    [119, '119 seconds'],
    [121, '3 minutes'],
    [7199, '120 minutes'],
    [50745, '15 hours'],
  ])('says a wait of %i seconds as %s', async (seconds, words) => {
    const user = await openReview();
    answers(failure('QUOTA_EXHAUSTED', seconds));
    await user.type(box(), 'Why?{Enter}');
    expect(screen.getByRole('alert').parentElement!.textContent).toBe(
      `${ERROR_META.QUOTA_EXHAUSTED.message} You can retry in ${words}.`,
    );
  });

  it('keeps the earlier turns when retrying a failed one', async () => {
    const user = await openReview();
    answers(delta('First answer'), done());
    await user.type(box(), 'First?{Enter}');
    answers(failure('TIMEOUT'));
    await user.type(box(), 'Second?{Enter}');
    answers(delta('Second answer'), done());
    await user.click(button('Retry'));
    expect(screen.getByText('First answer')).toBeTruthy();
    expect(screen.getByText('Second answer')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('offers Continue for a cut answer', async () => {
    const user = await openReview();
    answers(delta('Part one'), done(true));
    await user.type(box(), 'Why?{Enter}');
    expect(screen.getByText('The answer was cut short.')).toBeTruthy();
    answers(delta('Part two'), done());
    await user.click(button('Continue'));
    expect(asked()).toEqual(['Why?', 'Continue from where you stopped.']);
  });

  it('offers Retry and Continue on the last turn only', async () => {
    const user = await openReview();
    answers(delta('cut'), done(true));
    await user.type(box(), 'One?{Enter}');
    answers(failure('TIMEOUT'));
    await user.type(box(), 'Two?{Enter}');
    missing('Continue');
    expect(button('Retry')).toBeTruthy();
    answers(delta('fine'), done());
    await user.type(box(), 'Three?{Enter}');
    missing('Retry');
    missing('Continue');
  });

  it('stops following when the reader scrolls up, and can jump back', async () => {
    const user = await openReview();
    const stream = liveStream();
    await user.type(box(), 'Why?{Enter}');
    const scroller = screen.getByRole('region', { name: 'Conversation' });
    Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 1000 });
    Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 300 });
    await stream.push(delta('a'));
    expect(scroller.scrollTop).toBe(1000);
    missing('New messages');

    scroller.scrollTop = 100;
    fireEvent.scroll(scroller);
    await stream.push(delta('b'));
    expect(scroller.scrollTop).toBe(100);
    await user.click(button('New messages'));
    expect(scroller.scrollTop).toBe(1000);
    missing('New messages');
  });
});

describe('what the server decides', () => {
  it('sends only as many earlier pairs as the server allows', async () => {
    const user = await openReview({ config: { ...config, limits: { ...config.limits, maxHistoryPairs: 1 } } });
    answers(delta('a'), done());
    for (const question of ['one', 'two', 'three']) await user.type(box(), `${question}{Enter}`);
    expect(vi.mocked(streamChat).mock.calls[2]![0].history).toEqual([
      { role: 'user', content: 'two' },
      { role: 'assistant', content: 'a' },
    ]);
  });

  it('asks again once the changed list of services is accepted during a chat', async () => {
    const user = await openReview();
    answers(failure('NOTICE_CHANGED'));
    await user.type(box(), 'Why?{Enter}');
    vi.mocked(getPublicConfig).mockResolvedValue({ ...config, providers: ['gemini'] });
    answers(delta('Because.'), done());
    await user.click(button('Read the notice'));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Continue' }));
    await screen.findByText('Because.');
    expect(vi.mocked(streamChat).mock.calls[1]![0]).toMatchObject({
      question: 'Why?',
      consentedProviders: ['gemini'],
    });
  });
});

describe('when a browser or a service misbehaves', () => {
  it('says so when the changed notice cannot be loaded', async () => {
    const user = await openReview();
    answers(failure('NOTICE_CHANGED'));
    await user.type(box(), 'Why?{Enter}');
    vi.mocked(getPublicConfig).mockRejectedValue(new ApiClientError(detail('STREAM_INTERRUPTED')));
    await user.click(button('Read the notice'));
    expect(await screen.findByText(ERROR_META.ALL_PROVIDERS_FAILED.message)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('does not send on the Enter that ends a composed word, as Safari reports it', async () => {
    const user = await openReview();
    await user.type(box(), 'xin chào');
    fireEvent.keyDown(box(), { key: 'Enter', keyCode: 229 });
    expect(streamChat).not.toHaveBeenCalled();
    expect(box().value).toBe('xin chào');
  });
});
