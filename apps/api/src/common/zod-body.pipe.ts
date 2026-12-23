import type { ErrorCode } from '@cvf/shared';
import type { PipeTransform } from '@nestjs/common';
import type { z } from 'zod';
import { ApiError } from './api-error.js';

export class ZodBodyPipe<T> implements PipeTransform<unknown, T> {
  constructor(
    private readonly schema: z.ZodType<T>,
    private readonly code: ErrorCode = 'VALIDATION_FAILED',
  ) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) throw new ApiError(this.code);
    return result.data;
  }
}
