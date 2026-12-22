import { describe, expect, it } from 'vitest';
import { ChatEventSchema, ERROR_META, ErrorBodySchema, PROVIDER_INFO } from './index.js';

describe('ERROR_META', () => {
  it('pins the status and retry flag of every code', () => {
    const table = Object.fromEntries(
      Object.entries(ERROR_META).map(([code, m]) => [code, `${m.status}${m.retryable ? ' retry' : ''}`]),
    );
    expect(table).toEqual({
      CV_NOT_PDF: '415',
      CV_TOO_LARGE: '413',
      CV_UNREADABLE: '422',
      CV_NO_TEXT: '422',
      CV_TOO_SHORT: '422',
      CV_TOO_LONG: '422',
      RATE_LIMITED: '503 retry',
      QUOTA_EXHAUSTED: '503 retry',
      ALL_PROVIDERS_FAILED: '502 retry',
      TIMEOUT: '504 retry',
      INVALID_OUTPUT: '502 retry',
      INJECTION_SUSPECTED: '502 retry',
      STREAM_INTERRUPTED: '502 retry',
      NOTICE_CHANGED: '409',
      TOO_MANY_REQUESTS: '429 retry',
      VALIDATION_FAILED: '400',
      IDEMPOTENCY_MISMATCH: '409',
      UNAUTHORIZED: '401',
      BAD_CREDENTIALS: '401',
      FORBIDDEN: '403',
      NOT_FOUND: '404',
      INTERNAL_ERROR: '500',
      DATABASE_UNAVAILABLE: '503 retry',
    });
  });

  it('uses the CV messages of spec §5', () => {
    expect(ERROR_META.CV_NOT_PDF.message).toBe('This file is not a PDF. Choose a .pdf file.');
    expect(ERROR_META.CV_TOO_LARGE.message).toBe('The file is larger than 4 MB. Choose a smaller file.');
    expect(ERROR_META.CV_UNREADABLE.message).toBe(
      "We couldn't open this PDF. Check that it has no password and isn't damaged.",
    );
    expect(ERROR_META.CV_NO_TEXT.message).toBe(
      "This PDF only contains images, so we can't read the text. Export your CV again from Word or Google Docs.",
    );
    expect(ERROR_META.CV_TOO_SHORT.message).toBe("We couldn't find enough content to review.");
    expect(ERROR_META.CV_TOO_LONG.message).toBe('Your CV is too long to review. Shorten it and try again.');
  });

  it('describes an error body', () => {
    const body = { error: { code: 'RATE_LIMITED', message: 'm', retryable: true, retryAfterSeconds: 12 } };
    expect(ErrorBodySchema.parse(body)).toEqual(body);
    const detailed = { error: { code: 'VALIDATION_FAILED', message: 'm', retryable: false, details: ['one rule'] } };
    expect(ErrorBodySchema.parse(detailed)).toEqual(detailed);
    expect(ErrorBodySchema.safeParse({ error: { ...body.error, code: 'NOPE' } }).success).toBe(false);
    expect(ErrorBodySchema.safeParse({ error: { ...body.error, retryAfterSeconds: -1 } }).success).toBe(false);
  });
});

describe('PROVIDER_INFO', () => {
  it('pins the names and data notes shown to the user', () => {
    expect(PROVIDER_INFO).toEqual({
      groq: { name: 'Groq', notice: 'not retained' },
      cloudflare: { name: 'Cloudflare Workers AI', notice: 'not retained or used for training' },
      gemini: {
        name: 'Google Gemini',
        notice: 'free tier: may be used to improve Google products and read by human reviewers',
      },
    });
  });
});

describe('ChatEventSchema', () => {
  it('reads each event of the stream', () => {
    const events = [
      { event: 'meta', requestId: '6f1f5c0e-0d7a-4b7e-9a53-3f3f2f6a9d10', provider: 'groq', model: 'm' },
      { event: 'delta', text: 'hi' },
      { event: 'done', usage: { inputTokens: 1, cachedTokens: null, outputTokens: 2 }, truncated: false },
      { event: 'error', code: 'TIMEOUT', message: 'm', retryable: true },
    ];
    for (const event of events) expect(ChatEventSchema.parse(event)).toEqual(event);
    expect(ChatEventSchema.safeParse({ event: 'reasoning', text: 'x' }).success).toBe(false);
  });
});
