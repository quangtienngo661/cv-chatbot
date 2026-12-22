import { estimateTokens, LIMITS, type ParseResponse } from '@cvf/shared';
import { Inject, Injectable } from '@nestjs/common';
import { ApiError } from '../common/api-error.js';
import { AI_LIMITS, type AiLimits } from '../config/env.js';
import { PDF_PARSER, type OpenPdf, type PdfParser } from './pdf-parser.js';

/** Opening and reading together. */
const PARSE_TIMEOUT_MS = 10_000;

/** Removes control characters (keeping newline and tab), trailing spaces and runs of blank lines. */
export function normaliseText(raw: string): string {
  // Matching control characters is the point here.
  return (
    raw
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '')
      .replace(/[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

/** Turns an uploaded file into CV text. Everything stays in memory; nothing is written or logged. */
@Injectable()
export class CvService {
  constructor(
    @Inject(PDF_PARSER) private readonly parser: PdfParser,
    @Inject(AI_LIMITS) private readonly limits: AiLimits,
  ) {}

  async parse(file: Buffer): Promise<ParseResponse> {
    if (file.length > LIMITS.maxFileBytes) throw new ApiError('CV_TOO_LARGE');
    if (file.subarray(0, 4).toString('latin1') !== '%PDF') throw new ApiError('CV_NOT_PDF');

    const { pages, raw } = await this.read(file);
    const text = normaliseText(raw);
    if (!text) throw new ApiError('CV_NO_TEXT');
    if (text.length < LIMITS.minCvChars) throw new ApiError('CV_TOO_SHORT');
    // Rejected, not cut: a review must never be based on part of a CV.
    const estimatedTokens = estimateTokens(text);
    if (estimatedTokens > this.limits.runtime.maxCvTokens) throw new ApiError('CV_TOO_LONG');
    return { text, pages, estimatedTokens };
  }

  private async read(file: Buffer): Promise<{ pages: number; raw: string }> {
    let document: OpenPdf | undefined;
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new ApiError('CV_UNREADABLE')), PARSE_TIMEOUT_MS);
    });
    const open = async () => {
      document = await this.parser.open(file);
      if (document.pages > LIMITS.maxPages) throw new ApiError('CV_TOO_LONG');
      return { pages: document.pages, raw: await document.text() };
    };
    try {
      return await Promise.race([open(), timeout]);
    } catch (error) {
      // Encrypted, corrupt, or anything else PDF.js refuses.
      throw error instanceof ApiError ? error : new ApiError('CV_UNREADABLE');
    } finally {
      clearTimeout(timer);
      void document?.close().catch(() => {});
    }
  }
}
