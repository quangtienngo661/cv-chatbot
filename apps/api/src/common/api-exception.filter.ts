import { randomUUID } from 'node:crypto';
import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException } from '@nestjs/common';
import type { ErrorCode } from '@cvf/shared';
import type { Request, Response } from 'express';
import { ApiError } from './api-error.js';
import { log } from './logger.js';

/** Status of an error thrown by Nest, Express or a body parser. */
function statusOf(error: unknown): number | undefined {
  if (error instanceof HttpException) return error.getStatus();
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : undefined;
}

function codeFor(status: number | undefined, path: string): ErrorCode {
  if (status === 413) return path === '/cv/parse' ? 'CV_TOO_LARGE' : 'VALIDATION_FAILED';
  if (status === 404) return 'NOT_FOUND';
  if (status === 429) return 'TOO_MANY_REQUESTS';
  if (status === 401) return 'UNAUTHORIZED';
  if (status === 403) return 'FORBIDDEN';
  if (status !== undefined && status >= 400 && status < 500) return 'VALIDATION_FAILED';
  return 'INTERNAL_ERROR';
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const request = host.switchToHttp().getRequest<Request>();
    const response = host.switchToHttp().getResponse<Response>();
    const error = exception instanceof ApiError ? exception : new ApiError(codeFor(statusOf(exception), request.path));

    if (error.code === 'INTERNAL_ERROR') {
      // The class and an id only: a message or a stack can quote the request.
      log.error('unhandled_error', {
        requestId: randomUUID(),
        error: exception instanceof Error ? exception.constructor.name : typeof exception,
      });
    }
    if (response.headersSent) {
      response.end();
      return;
    }
    response.status(error.status).json(error.toBody());
  }
}
