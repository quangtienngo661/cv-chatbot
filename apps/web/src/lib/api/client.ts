import {
  ParseResponseSchema,
  PublicConfigSchema,
  ReviewResponseSchema,
  type ChatEvent,
  type ChatRequest,
  type ParseResponse,
  type PublicConfig,
  type ReviewRequest,
  type ReviewResponse,
} from '@cvf/shared';
import type { z } from 'zod';
import { ApiClientError, connectionLost, detail, errorFrom } from './errors';
import { createSseDecoder } from './sse';

export { ApiClientError } from './errors';

/** The API pings every 10 s, so this long without a byte means the connection is gone. */
const SILENCE_LIMIT_MS = 30_000;

const aborted = () => new DOMException('The request was aborted', 'AbortError');

export function parse<T>(schema: z.ZodType<T>, body: string): T {
  try {
    return schema.parse(JSON.parse(body));
  } catch {
    throw new ApiClientError(detail('INTERNAL_ERROR'));
  }
}

/** The body of a successful answer; an ApiClientError for anything else. */
export async function send(path: string, init: RequestInit): Promise<string> {
  let response: Response;
  let body: string;
  try {
    response = await fetch(path, init);
    body = await response.text();
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw connectionLost();
  }
  if (!response.ok) throw errorFrom(body, response.status);
  return body;
}

async function call<T>(schema: z.ZodType<T>, path: string, init: RequestInit): Promise<T> {
  return parse(schema, await send(path, init));
}

export function getPublicConfig(): Promise<PublicConfig> {
  return call(PublicConfigSchema, '/api/config/public', { method: 'GET' });
}

export function requestReview(
  body: ReviewRequest,
  o: { idempotencyKey: string; signal: AbortSignal },
): Promise<ReviewResponse> {
  return call(ReviewResponseSchema, '/api/review', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'idempotency-key': o.idempotencyKey },
    body: JSON.stringify(body),
    signal: o.signal,
  });
}

/** XHR, because fetch can't report upload progress. */
export function uploadCv(
  file: File,
  o: { onProgress: (percent: number) => void; signal: AbortSignal },
): Promise<ParseResponse> {
  return new Promise((resolve, reject) => {
    if (o.signal.aborted) return reject(aborted());
    const xhr = new XMLHttpRequest();
    const cancel = () => xhr.abort();
    const settle = (finish: () => void) => {
      o.signal.removeEventListener('abort', cancel);
      finish();
    };
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) o.onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () =>
      settle(() => {
        try {
          if (xhr.status !== 200) throw errorFrom(xhr.responseText, xhr.status);
          resolve(parse(ParseResponseSchema, xhr.responseText));
        } catch (error) {
          reject(error as Error);
        }
      });
    xhr.onerror = () => settle(() => reject(connectionLost()));
    xhr.onabort = () => settle(() => reject(aborted()));
    o.signal.addEventListener('abort', cancel, { once: true });

    const form = new FormData();
    form.append('file', file);
    xhr.open('POST', '/api/cv/parse');
    xhr.send(form);
  });
}

/**
 * The events of one answer. Every failure arrives as an `error` event, so the caller handles them in one place;
 * only the caller's own abort throws.
 */
export async function* streamChat(body: ChatRequest, o: { signal: AbortSignal }): AsyncGenerator<ChatEvent> {
  const connection = new AbortController();
  const stop = () => connection.abort();
  o.signal.addEventListener('abort', stop, { once: true });
  let silence: ReturnType<typeof setTimeout> | undefined;
  const heard = () => {
    clearTimeout(silence);
    silence = setTimeout(stop, SILENCE_LIMIT_MS);
  };

  try {
    heard();
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: connection.signal,
    });
    if (!response.ok) throw errorFrom(await response.text(), response.status);

    const reader = response.body!.getReader();
    const decoder = createSseDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      heard();
      for (const event of decoder.push(value)) {
        if (o.signal.aborted) throw aborted();
        yield event;
        if (event.event === 'done' || event.event === 'error') return;
      }
    }
    throw connectionLost();
  } catch (error) {
    if (o.signal.aborted) throw aborted();
    const known = error instanceof ApiClientError ? error : connectionLost();
    yield { event: 'error', ...known.body };
  } finally {
    clearTimeout(silence);
    o.signal.removeEventListener('abort', stop);
    connection.abort();
  }
}
