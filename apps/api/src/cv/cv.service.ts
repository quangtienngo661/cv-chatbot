import { estimateTokens, LIMITS, type ParseResponse } from '@cvf/shared';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { ApiError } from '../common/api-error.js';
import { AI_LIMITS, type AiLimits } from '../config/env.js';
import { PDF_PARSER, type ParsedPdf, type PdfParser } from './pdf-parser.js';

export const PARSE_TIMEOUT_MS = Symbol('PARSE_TIMEOUT_MS');

/** Files read at the same time. The others wait; their time limit starts when their turn comes. */
const MAX_PARSES = 2;

/** Removes control characters (keeping newline and tab), trailing spaces and runs of blank lines. */
export function normaliseText(raw: string): string {
  // Matching control characters is the point here.
  return (
    raw
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '')
      // Without the look-behind, a long run of spaces inside a line is matched again from each of them.
      .replace(/(?<![ \t])[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

/** Turns an uploaded file into CV text. Everything stays in memory; nothing is written or logged. */
@Injectable()
export class CvService {
  private running = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(
    @Inject(PDF_PARSER) private readonly parser: PdfParser,
    @Inject(AI_LIMITS) private readonly limits: AiLimits,
    /** Opening and reading together. Tests shorten it. */
    @Optional() @Inject(PARSE_TIMEOUT_MS) private readonly timeoutMs: number = 10_000,
  ) {}

  async parse(file: Buffer): Promise<ParseResponse> {
    if (file.length > LIMITS.maxFileBytes) throw new ApiError('CV_TOO_LARGE');
    if (file.subarray(0, 4).toString('latin1') !== '%PDF') throw new ApiError('CV_NOT_PDF');

    const { pages, text: raw } = await this.inTurn(() => this.read(file));
    if (raw === null) throw new ApiError('CV_TOO_LONG');
    const text = normaliseText(raw);
    if (!text) throw new ApiError('CV_NO_TEXT');
    if (text.length < LIMITS.minCvChars) throw new ApiError('CV_TOO_SHORT');
    // Rejected, not cut: a review must never be based on part of a CV.
    const estimatedTokens = estimateTokens(text);
    if (estimatedTokens > this.limits.runtime.maxCvTokens) throw new ApiError('CV_TOO_LONG');
    return { text, pages, estimatedTokens };
  }

  private async inTurn<T>(work: () => Promise<T>): Promise<T> {
    if (this.running < MAX_PARSES) this.running++;
    // Whoever finishes hands its place on, so `running` stays as it is.
    else await new Promise<void>((resolve) => this.waiting.push(resolve));
    try {
      return await work();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.running--;
    }
  }

  private async read(file: Buffer): Promise<ParsedPdf> {
    const stop = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new ApiError('CV_UNREADABLE')), this.timeoutMs);
    });
    try {
      return await Promise.race([this.parser.parse(file, LIMITS.maxPages, stop.signal), timeout]);
    } catch {
      // Encrypted, corrupt, too slow, or anything else PDF.js refuses.
      throw new ApiError('CV_UNREADABLE');
    } finally {
      clearTimeout(timer);
      stop.abort();
    }
  }
}
