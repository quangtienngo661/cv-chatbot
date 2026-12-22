import { vi } from 'vitest';
import { makeDensePdf, makePdf } from '../../test/fixtures/pdf.js';
import type { ApiError } from '../common/api-error.js';
import { loadAiLimits } from '../config/env.js';
import { CvService, normaliseText } from './cv.service.js';
import { UnpdfParser, type PdfParser } from './pdf-parser.js';

const MB4 = 4 * 1024 * 1024;
const limits = loadAiLimits({}, new Set());
const pdfBytes = Buffer.from('%PDF-1.7\n');

/** A parser that returns exactly what the test needs, so that character counts are exact. */
function fakeParser(o: { pages?: number; text?: string } = {}) {
  const text = vi.fn(async () => o.text ?? 'x'.repeat(200));
  const close = vi.fn(async () => {});
  const parser: PdfParser = { open: vi.fn(async () => ({ pages: o.pages ?? 1, text, close })) };
  return { parser, text, close };
}

const codeOf = (result: Promise<unknown>) =>
  result.then(
    () => 'ok',
    (error: ApiError) => error.code,
  );

const parseWith = (o: { pages?: number; text?: string }, file = pdfBytes) =>
  codeOf(new CvService(fakeParser(o).parser, limits).parse(file));

describe('CvService', () => {
  it('rejects a file that does not start with %PDF', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(await parseWith({}, png)).toBe('CV_NOT_PDF');
    expect(await parseWith({}, Buffer.from(' %PDF-1.7'))).toBe('CV_NOT_PDF');
    expect(await parseWith({}, Buffer.alloc(0))).toBe('CV_NOT_PDF');
  });

  it('checks the size before the content: exactly 4 MB passes, one byte more does not', async () => {
    expect(await parseWith({}, Buffer.alloc(MB4))).toBe('CV_NOT_PDF');
    expect(await parseWith({}, Buffer.alloc(MB4 + 1))).toBe('CV_TOO_LARGE');
  });

  it('reports a file it cannot open as unreadable', async () => {
    const garbage = Buffer.concat([pdfBytes, Buffer.from(Array.from({ length: 500 }, (_, i) => (i * 37) % 251))]);
    expect(await codeOf(new CvService(new UnpdfParser(), limits).parse(garbage))).toBe('CV_UNREADABLE');
    const locked: PdfParser = {
      open: async () => {
        throw new Error('PasswordException');
      },
    };
    expect(await codeOf(new CvService(locked, limits).parse(pdfBytes))).toBe('CV_UNREADABLE');
  });

  it.each([
    ['open', { open: () => new Promise<never>(() => {}) } satisfies PdfParser],
    [
      'text',
      {
        open: async () => ({ pages: 1, text: () => new Promise<never>(() => {}), close: async () => {} }),
      } satisfies PdfParser,
    ],
  ])('gives up after 10 seconds when %s never finishes', async (_, parser) => {
    vi.useFakeTimers();
    let code = 'pending';
    void codeOf(new CvService(parser, limits).parse(pdfBytes)).then((c) => (code = c));
    await vi.advanceTimersByTimeAsync(9_999);
    expect(code).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect(code).toBe('CV_UNREADABLE');
    vi.useRealTimers();
  });

  it('rejects more than 10 pages without reading the text, and closes the document', async () => {
    const eleven = fakeParser({ pages: 11 });
    expect(await codeOf(new CvService(eleven.parser, limits).parse(pdfBytes))).toBe('CV_TOO_LONG');
    expect(eleven.text).not.toHaveBeenCalled();
    expect(eleven.close).toHaveBeenCalledOnce();
    expect(await parseWith({ pages: 10 })).toBe('ok');
  });

  it('closes the document after a successful parse', async () => {
    const fake = fakeParser();
    await new CvService(fake.parser, limits).parse(pdfBytes);
    expect(fake.close).toHaveBeenCalledOnce();
  });

  it.each([
    ['', 'CV_NO_TEXT'],
    [' \n\u0000 \n ', 'CV_NO_TEXT'],
    ['x'.repeat(199), 'CV_TOO_SHORT'],
    ['x'.repeat(200), 'ok'],
    ['x'.repeat(9000), 'ok'],
    ['x'.repeat(9001), 'CV_TOO_LONG'],
  ])('checks the extracted text (case %#)', async (text, expected) => {
    expect(await parseWith({ text })).toBe(expected);
  });

  it('takes the token limit from the configuration', async () => {
    const wide = loadAiLimits({ CV_MAX_TOKENS: '6000' }, new Set());
    const service = new CvService(fakeParser({ text: 'x'.repeat(18_000) }).parser, wide);
    expect((await service.parse(pdfBytes)).estimatedTokens).toBe(6000);
  });

  it('returns the text, page count and token estimate of a real PDF', async () => {
    const result = await new CvService(new UnpdfParser(), limits).parse(await makePdf({ pages: 2 }));
    expect(result.pages).toBe(2);
    expect(result.text).toContain('Responsible for developing REST APIs for the order management system.');
    expect(result.text).toContain('Junior Backend Developer\nExperience:');
    expect(result.estimatedTokens).toBe(Math.ceil(result.text.length / 3));
  });

  it('finds no text on a blank page', async () => {
    const service = new CvService(new UnpdfParser(), limits);
    expect(await codeOf(service.parse(await makePdf({ text: '' })))).toBe('CV_NO_TEXT');
  });
});

describe('a PDF that takes too long to read', () => {
  it('is given up on in time, while the rest of the API keeps answering', async () => {
    const dense = makeDensePdf(40);
    expect(dense.length).toBeLessThan(MB4);
    let longestGap = 0;
    let last = performance.now();
    const beat = setInterval(() => {
      longestGap = Math.max(longestGap, performance.now() - last);
      last = performance.now();
    }, 20);

    const code = await codeOf(new CvService(new UnpdfParser(), limits, 1000).parse(dense));
    // One more beat, so that a stall at the very end is measured too.
    await new Promise((resolve) => setTimeout(resolve, 50));
    clearInterval(beat);

    expect(code).toBe('CV_UNREADABLE');
    expect(longestGap).toBeLessThan(500);
  }, 60_000);
});

describe('normaliseText', () => {
  it('removes control characters, trailing spaces and extra blank lines', () => {
    expect(normaliseText('a\u0000b')).toBe('ab');
    expect(normaliseText('a\u0007\u001bb\u007fc\u009fd')).toBe('abcd');
    expect(normaliseText('a  \n\n\n\nb')).toBe('a\n\nb');
    expect(normaliseText('  a\r\nb \t\n ')).toBe('a\nb');
  });

  it('keeps tabs and Vietnamese text', () => {
    expect(normaliseText('Kỹ sư\tphần mềm')).toBe('Kỹ sư\tphần mềm');
  });
});
