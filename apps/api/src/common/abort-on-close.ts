import type { Response } from 'express';

/** Aborts when the client goes away before the response is complete. */
export function abortOnClose(response: Response): AbortSignal {
  const controller = new AbortController();
  const check = () => {
    if (!response.writableFinished) controller.abort();
  };
  // The client may have left while the body was still being read.
  if (response.destroyed) check();
  else response.once('close', check);
  return controller.signal;
}
