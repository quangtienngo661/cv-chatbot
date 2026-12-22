import { ERROR_META, type ErrorBody, type ErrorCode } from '@cvf/shared';

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly retryAfterSeconds?: number,
  ) {
    super(code);
    this.name = 'ApiError';
  }

  get status(): number {
    return ERROR_META[this.code].status;
  }

  /** The wording comes from packages/shared only: a message from a library or a provider is never passed on. */
  toBody(): ErrorBody {
    const { message, retryable } = ERROR_META[this.code];
    const wait = this.retryAfterSeconds === undefined ? {} : { retryAfterSeconds: this.retryAfterSeconds };
    return { error: { code: this.code, message, retryable, ...wait } };
  }
}
