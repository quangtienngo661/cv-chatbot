import { ERROR_META, ErrorBodySchema, type ErrorBody, type ErrorCode } from '@cvf/shared';

export type ApiErrorDetail = ErrorBody['error'];

export class ApiClientError extends Error {
  constructor(readonly body: ApiErrorDetail) {
    super(body.code);
    this.name = 'ApiClientError';
  }
}

export function detail(code: ErrorCode): ApiErrorDetail {
  const { message, retryable } = ERROR_META[code];
  return { code, message, retryable };
}

/**
 * The API's own error. Any other body comes from something in between: a server error then means the API could not
 * be reached, which is worth another try.
 */
export function errorFrom(body: string, status: number): ApiClientError {
  try {
    const parsed = ErrorBodySchema.safeParse(JSON.parse(body));
    if (parsed.success) return new ApiClientError(parsed.data.error);
  } catch {
    // Not JSON.
  }
  return new ApiClientError(detail(status >= 500 ? 'STREAM_INTERRUPTED' : 'INTERNAL_ERROR'));
}

export const connectionLost = () => new ApiClientError(detail('STREAM_INTERRUPTED'));
