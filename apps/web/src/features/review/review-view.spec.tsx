import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { STUB_REVIEW } from '../session/review.spec-helper';
import { toMarkdown } from './export-markdown';
import { ReviewView } from './review-view';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('exporting the review', () => {
  it('downloads it as cv-review.md', async () => {
    const blobs: Blob[] = [];
    const revoke = vi.fn();
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: (blob: Blob) => (blobs.push(blob), 'blob:review'),
        revokeObjectURL: revoke,
      }),
    );
    const clicked: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(`${this.download} ${this.href}`);
    });
    render(<ReviewView review={STUB_REVIEW} />);
    await userEvent.click(screen.getByRole('button', { name: 'Download .md' }));
    expect(clicked).toEqual(['cv-review.md blob:review']);
    expect(blobs[0]!.type).toBe('text/markdown;charset=utf-8');
    expect(await blobs[0]!.text()).toBe(toMarkdown(STUB_REVIEW));
    expect(revoke).toHaveBeenCalledWith('blob:review');
  });

  it('opens the print dialog for a PDF', async () => {
    const print = vi.fn();
    vi.stubGlobal('print', print);
    render(<ReviewView review={STUB_REVIEW} />);
    await userEvent.click(screen.getByRole('button', { name: 'Save as PDF' }));
    expect(print).toHaveBeenCalledTimes(1);
  });
});
