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

/** The API's own error, or INTERNAL_ERROR when the body is something else, such as a proxy's error page. */
export function errorFrom(body: string): ApiClientError {
  try {
    const parsed = ErrorBodySchema.safeParse(JSON.parse(body));
    if (parsed.success) return new ApiClientError(parsed.data.error);
  } catch {
    // Not JSON.
  }
  return new ApiClientError(detail('INTERNAL_ERROR'));
}

export const connectionLost = () => new ApiClientError(detail('STREAM_INTERRUPTED'));
