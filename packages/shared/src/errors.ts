import { z } from 'zod';

const BAD_REQUEST_MESSAGE = "Something in the request isn't valid. Start over and try again.";

export const ERROR_META = {
  CV_NOT_PDF: { status: 415, retryable: false, message: 'This file is not a PDF. Choose a .pdf file.' },
  CV_TOO_LARGE: { status: 413, retryable: false, message: 'The file is larger than 4 MB. Choose a smaller file.' },
  CV_UNREADABLE: {
    status: 422,
    retryable: false,
    message: "We couldn't open this PDF. Check that it has no password and isn't damaged.",
  },
  CV_NO_TEXT: {
    status: 422,
    retryable: false,
    message: "This PDF only contains images, so we can't read the text. Export your CV again from Word or Google Docs.",
  },
  CV_TOO_SHORT: { status: 422, retryable: false, message: "We couldn't find enough content to review." },
  CV_TOO_LONG: { status: 422, retryable: false, message: 'Your CV is too long to review. Shorten it and try again.' },
  RATE_LIMITED: { status: 503, retryable: true, message: 'The AI services are busy. Try again shortly.' },
  QUOTA_EXHAUSTED: { status: 503, retryable: true, message: "Today's free AI quota is used up. Try again tomorrow." },
  ALL_PROVIDERS_FAILED: { status: 502, retryable: true, message: "The AI services didn't respond. Try again." },
  TIMEOUT: { status: 504, retryable: true, message: 'The AI service took too long. Try again.' },
  INVALID_OUTPUT: { status: 502, retryable: true, message: "The AI returned an answer we couldn't read. Try again." },
  INJECTION_SUSPECTED: { status: 502, retryable: true, message: 'The reply was stopped by a safety check. Try again.' },
  STREAM_INTERRUPTED: { status: 502, retryable: true, message: 'The connection dropped. Try again.' },
  NOTICE_CHANGED: {
    status: 409,
    retryable: false,
    message: 'The list of AI services changed. Read the updated notice to continue.',
  },
  TOO_MANY_REQUESTS: {
    status: 429,
    retryable: true,
    message: "You've sent too many requests. Wait a moment and try again.",
  },
  VALIDATION_FAILED: { status: 400, retryable: false, message: BAD_REQUEST_MESSAGE },
  IDEMPOTENCY_MISMATCH: { status: 409, retryable: false, message: BAD_REQUEST_MESSAGE },
  UNAUTHORIZED: { status: 401, retryable: false, message: 'Sign in to continue.' },
  BAD_CREDENTIALS: { status: 401, retryable: false, message: 'Wrong email or password.' },
  FORBIDDEN: { status: 403, retryable: false, message: "This request isn't allowed." },
  NOT_FOUND: { status: 404, retryable: false, message: "This address doesn't exist." },
  INTERNAL_ERROR: { status: 500, retryable: false, message: 'Something went wrong on our side.' },
  DATABASE_UNAVAILABLE: { status: 503, retryable: true, message: 'The database is not reachable. Try again.' },
} as const satisfies Record<string, { status: number; message: string; retryable: boolean }>;

export type ErrorCode = keyof typeof ERROR_META;

export const ErrorCodeSchema = z.enum(Object.keys(ERROR_META) as [ErrorCode, ...ErrorCode[]]);

export const ErrorDetailSchema = z.object({
  code: ErrorCodeSchema,
  message: z.string(),
  retryable: z.boolean(),
  retryAfterSeconds: z.int().nonnegative().optional(),
  /** What exactly was wrong, where the admin can act on it. */
  details: z.array(z.string()).optional(),
});

export const ErrorBodySchema = z.object({ error: ErrorDetailSchema });
export type ErrorBody = z.infer<typeof ErrorBodySchema>;
