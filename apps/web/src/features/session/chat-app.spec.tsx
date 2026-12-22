import { ERROR_META } from '@cvf/shared';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { getPublicConfig, requestReview, uploadCv } from '../../lib/api/client';
import { ApiClientError, detail } from '../../lib/api/errors';
import { config, openApp, openReview, parsed, pdf, reviewed } from './app.spec-helper';
import { ChatApp } from './chat-app';

vi.mock('../../lib/api/client', () => ({
  getPublicConfig: vi.fn(),
  uploadCv: vi.fn(),
  requestReview: vi.fn(),
  streamChat: vi.fn(),
}));

beforeEach(() => void vi.resetAllMocks());

const dropZone = () => screen.getByText('Drop your CV here').parentElement!;
const chooseFile = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Choose file' });

describe('upload screen', () => {
  it('says which services receive the CV, and only those', async () => {
    await openApp();
    expect(screen.getByRole('heading', { name: 'Get feedback on your CV' })).toBeTruthy();
    expect(screen.getByText('Cloudflare Workers AI (not retained or used for training)')).toBeTruthy();
    expect(screen.queryByText(/Gemini/)).toBeNull();
    expect(screen.getByText('PDF, up to 4 MB and about 3 pages')).toBeTruthy();
  });

  it('matches the page hint to the CV limit', async () => {
    await openApp({ config: { ...config, limits: { maxCvTokens: 6000, maxHistoryPairs: 4 } } });
    expect(screen.getByText('PDF, up to 4 MB and about 6 pages')).toBeTruthy();
  });

  it('sends the listed services as the consent', async () => {
    vi.mocked(uploadCv).mockResolvedValue(parsed);
    vi.mocked(requestReview).mockResolvedValue(reviewed);
    const user = await openApp();
    await user.upload(screen.getByTestId('file-input'), pdf());
    expect(vi.mocked(requestReview).mock.calls[0]![0]).toEqual({
      cvText: 'CV TEXT',
      consentedProviders: ['groq', 'cloudflare'],
    });
  });

  it('shows the upload progress, then that it is reading', async () => {
    let progress!: (percent: number) => void;
    vi.mocked(uploadCv).mockImplementation((_, o) => {
      progress = o.onProgress;
      return new Promise(() => {});
    });
    const user = await openApp();
    await user.upload(screen.getByTestId('file-input'), pdf('Anh-CV.pdf'));
    act(() => progress(63));
    expect(screen.getByText('Uploading 63%')).toBeTruthy();
    expect(screen.getByText('Anh-CV.pdf')).toBeTruthy();
    expect(screen.getByText('2 KB')).toBeTruthy();
    act(() => progress(100));
    expect(screen.getByText('Reading your CV…')).toBeTruthy();
  });

  it.each(['CV_NOT_PDF', 'CV_TOO_LARGE', 'CV_UNREADABLE', 'CV_NO_TEXT', 'CV_TOO_SHORT', 'CV_TOO_LONG'] as const)(
    'shows %s under the drop zone',
    async (code) => {
      vi.mocked(uploadCv).mockRejectedValue(new ApiClientError(detail(code)));
      const user = await openApp();
      await user.upload(screen.getByTestId('file-input'), pdf());
      expect((await screen.findByRole('alert')).textContent).toBe(ERROR_META[code].message);
    },
  );

  it.each([
    ['two files', [pdf('a.pdf'), pdf('b.pdf')], 'Choose one file.'],
    ['plain text', [], 'Drop a PDF file.'],
  ])('refuses a drop of %s without uploading', async (_, files, message) => {
    await openApp();
    fireEvent.drop(dropZone(), { dataTransfer: { files } });
    expect(screen.getByRole('alert').textContent).toBe(message);
    expect(uploadCv).not.toHaveBeenCalled();
  });

  it('uploads a dropped PDF', async () => {
    vi.mocked(uploadCv).mockReturnValue(new Promise(() => {}));
    await openApp();
    fireEvent.drop(dropZone(), { dataTransfer: { files: [pdf()] } });
    expect(uploadCv).toHaveBeenCalledOnce();
  });

  it('opens the file picker from the keyboard', async () => {
    const user = await openApp();
    const opened = vi.fn();
    screen.getByTestId('file-input').addEventListener('click', opened);
    // The scrolling area comes first, then the button.
    await user.tab();
    await user.tab();
    expect(document.activeElement).toBe(chooseFile());
    await user.keyboard('{Enter}');
    expect(opened).toHaveBeenCalledOnce();
  });

  it.each([
    ['cannot be reached', () => Promise.reject(new ApiClientError(detail('INTERNAL_ERROR')))],
    ['has no service to offer', () => Promise.resolve({ ...config, providers: [] })],
  ])('disables the upload when the configuration %s, and can retry', async (_, answer) => {
    vi.mocked(getPublicConfig).mockImplementationOnce(answer).mockResolvedValue(config);
    const user = userEvent.setup();
    render(<ChatApp />);
    const alert = await screen.findByRole('alert');
    expect(chooseFile().disabled).toBe(true);
    fireEvent.drop(dropZone(), { dataTransfer: { files: [pdf()] } });
    expect(uploadCv).not.toHaveBeenCalled();
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    await screen.findByText('Groq (not retained)');
    expect(chooseFile().disabled).toBe(false);
  });
});

describe('closing', () => {
  it('confirms the deletion, repeats the notice and starts again', async () => {
    const user = await openReview();
    await user.click(screen.getByRole('button', { name: 'Close chat' }));
    expect(screen.getByRole('heading', { name: 'Your CV has been deleted' })).toBeTruthy();
    expect(screen.getByText('Groq (not retained)')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Close chat' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Review another CV' }));
    expect(screen.getByRole('heading', { name: 'Get feedback on your CV' })).toBeTruthy();
  });

  it('returns to the upload screen on Start over', async () => {
    const user = await openReview();
    await user.click(screen.getByRole('button', { name: 'Start over' }));
    expect(screen.getByRole('heading', { name: 'Get feedback on your CV' })).toBeTruthy();
    expect(screen.queryByText(reviewed.review.verdict)).toBeNull();
  });

  it('opens the notice from under the composer', async () => {
    const user = await openReview();
    await user.click(screen.getByRole('button', { name: 'What happens to your CV' }));
    const dialog = screen.getByRole('dialog', { name: 'What happens to your CV' });
    expect(within(dialog).getByText('Groq (not retained)')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Got it' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
