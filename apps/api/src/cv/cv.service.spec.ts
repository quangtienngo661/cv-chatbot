import { vi } from 'vitest';
import { makeDensePdf, makePdf, makeSpacesPdf } from '../../test/fixtures/pdf.js';
import { captureLogs } from '../../test/helpers.js';
import type { ApiError } from '../common/api-error.js';
import { loadAiLimits } from '../config/env.js';
import { CvService, normaliseText } from './cv.service.js';
import { UnpdfParser, type PdfParser } from './pdf-parser.js';

const MB4 = 4 * 1024 * 1024;
const limits = loadAiLimits({}, new Set());
const pdfBytes = Buffer.from('%PDF-1.7\n');

/** A parser that returns exactly what the test needs, so that character counts are exact. */
function fakeParser(o: { pages?: number; text?: string | null } = {}) {
  const parse = vi.fn<PdfParser['parse']>(async () => ({
    pages: o.pages ?? 1,
    text: o.text === undefined ? 'x'.repeat(200) : o.text,
  }));
  return { parser: { parse } satisfies PdfParser, parse };
}

/** Reads that never finish, with the signal each was given. */
function hungParser() {
  const signals: AbortSignal[] = [];
  const parser: PdfParser = {
    parse: (_, __, signal) => {
      signals.push(signal);
      return new Promise(() => {});
    },
  };
  return { parser, signals };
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
      parse: async () => {
        throw new Error('PasswordException');
      },
    };
    expect(await codeOf(new CvService(locked, limits).parse(pdfBytes))).toBe('CV_UNREADABLE');
  });

  it('gives up after 10 seconds, and tells the parser to stop', async () => {
    vi.useFakeTimers();
    const { parser, signals } = hungParser();
    let code = 'pending';
    void codeOf(new CvService(parser, limits).parse(pdfBytes)).then((c) => (code = c));
    await vi.advanceTimersByTimeAsync(9_999);
    expect([code, signals[0]!.aborted]).toEqual(['pending', false]);
    await vi.advanceTimersByTimeAsync(1);
    expect([code, signals[0]!.aborted]).toEqual(['CV_UNREADABLE', true]);
    vi.useRealTimers();
  });

  it('reads two files at a time; the others wait, and their 10 seconds start with their turn', async () => {
    vi.useFakeTimers();
    const { parser, signals } = hungParser();
    const service = new CvService(parser, limits);
    const codes = ['pending', 'pending', 'pending'];
    codes.forEach((_, i) => void codeOf(service.parse(pdfBytes)).then((c) => (codes[i] = c)));

    await vi.advanceTimersByTimeAsync(0);
    expect(signals).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(signals).toHaveLength(3);
    expect(codes).toEqual(['CV_UNREADABLE', 'CV_UNREADABLE', 'pending']);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(codes[2]).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect(codes[2]).toBe('CV_UNREADABLE');
    vi.useRealTimers();
  });

  it('asks for at most 10 pages, and rejects a longer document', async () => {
    const eleven = fakeParser({ pages: 11, text: null });
    expect(await codeOf(new CvService(eleven.parser, limits).parse(pdfBytes))).toBe('CV_TOO_LONG');
    expect(eleven.parse.mock.calls[0]![1]).toBe(10);
    expect(await parseWith({ pages: 10 })).toBe('ok');
  });

  it('reads no text of an 11-page document', async () => {
    const pdf = await makePdf({ pages: 11 });
    const parsed = await new UnpdfParser().parse(pdf, 10, new AbortController().signal);
    expect(parsed).toEqual({ pages: 11, text: null });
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

/** The result of reading a file, and the longest time the event loop was held meanwhile. */
async function parsedWhileBeating(service: CvService, file: Buffer) {
  let longestGap = 0;
  let last = performance.now();
  const beat = setInterval(() => {
    longestGap = Math.max(longestGap, performance.now() - last);
    last = performance.now();
  }, 20);

  const code = await codeOf(service.parse(file));
  // One more beat, so that a stall at the very end is measured too.
  await new Promise((resolve) => setTimeout(resolve, 50));
  clearInterval(beat);
  return { code, longestGap };
}

describe('a PDF that takes too long to read', () => {
  it('is given up on in time, while the rest of the API keeps answering', async () => {
    const dense = makeDensePdf(40);
    expect(dense.length).toBeLessThan(MB4);

    const { code, longestGap } = await parsedWhileBeating(new CvService(new UnpdfParser(), limits, 1000), dense);

    expect(code).toBe('CV_UNREADABLE');
    expect(longestGap).toBeLessThan(500);
  }, 60_000);
});

describe('a small PDF with a very long run of spaces', () => {
  it('is refused as too long, while the rest of the API keeps answering', async () => {
    const spaces = makeSpacesPdf(150_000);
    expect(spaces.length).toBeLessThan(10_000);

    const { code, longestGap } = await parsedWhileBeating(new CvService(new UnpdfParser(), limits), spaces);

    expect(code).toBe('CV_TOO_LONG');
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

describe('a damaged PDF', () => {
  it('writes nothing to the output of the process, where the logs go', async () => {
    const pdf = await makePdf();
    // A wrong table of contents makes PDF.js rebuild it, and say so when it is allowed to.
    const damaged = Buffer.from(pdf.toString('latin1').replace(/startxref\n\d+/, 'startxref\n999999'), 'latin1');
    const logs = captureLogs();
    try {
      await codeOf(new CvService(new UnpdfParser(), limits).parse(damaged));
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(logs.text()).toBe('');
    } finally {
      logs.restore();
    }
  });
});
