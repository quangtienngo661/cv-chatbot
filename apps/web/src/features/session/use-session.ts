'use client';

import type { HistoryMessage, ProviderId } from '@cvf/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { requestReview, streamChat, uploadCv } from '../../lib/api/client';
import { ApiClientError, detail, type ApiErrorDetail } from '../../lib/api/errors';
import { chatHistory } from './history';
import { initialSession, sessionReducer, type SessionAction } from './session-reducer';

const errorOf = (error: unknown): ApiErrorDetail =>
  error instanceof ApiClientError ? error.body : detail('INTERNAL_ERROR');

/** The whole session, in memory only. Each request has its own AbortController. */
export function useSession({ maxHistoryPairs }: { maxHistoryPairs: number }) {
  const [state, setState] = useState(initialSession);
  // Requests read and write the state outside of rendering, so it is kept in a ref that is always up to date.
  const current = useRef(state);
  const apply = useCallback((action: SessionAction) => {
    current.current = sessionReducer(current.current, action);
    setState(current.current);
  }, []);

  /** The upload and the review belong together: cancelling one cancels the other. */
  const cvRequest = useRef<AbortController | null>(null);
  const chatRequest = useRef<AbortController | null>(null);
  const abortAll = useCallback(() => {
    cvRequest.current?.abort();
    chatRequest.current?.abort();
  }, []);

  const review = async (signal: AbortSignal) => {
    const s = current.current;
    if (signal.aborted || s.phase !== 'talk') return;
    const { session, cvText, consented } = s;
    try {
      const result = await requestReview(
        { cvText, consentedProviders: consented },
        { idempotencyKey: crypto.randomUUID(), signal },
      );
      apply({ type: 'reviewed', session, review: result.review });
    } catch (error) {
      if (!signal.aborted) apply({ type: 'reviewFailed', session, error: errorOf(error) });
    }
  };

  const process = async (file: File, signal: AbortSignal) => {
    const { session } = current.current;
    try {
      const result = await uploadCv(file, {
        signal,
        onProgress: (percent) => apply({ type: 'uploadProgress', session, percent }),
      });
      apply({ type: 'parsed', session, result });
    } catch (error) {
      if (!signal.aborted) apply({ type: 'uploadFailed', session, error: errorOf(error) });
      return;
    }
    await review(signal);
  };

  const answer = async (id: string, question: string, history: HistoryMessage[]) => {
    const s = current.current;
    // The reducer may have refused the turn, for example while another one is still being answered.
    if (s.phase !== 'talk' || !s.review || s.turns.at(-1)?.id !== id) return;
    const controller = new AbortController();
    chatRequest.current = controller;
    const { session, cvText, review, consented } = s;
    try {
      const body = { cvText, review, history, question, consentedProviders: consented };
      for await (const event of streamChat(body, { signal: controller.signal })) {
        apply({ type: 'turnEvent', session, id, event });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      apply({ type: 'turnEvent', session, id, event: { event: 'error', ...errorOf(error) } });
    }
  };

  const newRequest = () => {
    cvRequest.current?.abort();
    cvRequest.current = new AbortController();
    return cvRequest.current.signal;
  };

  const holdsCv = state.phase === 'parsing' || state.phase === 'talk';
  useEffect(() => {
    if (!holdsCv) return;
    const warn = (event: Event) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [holdsCv]);
  useEffect(() => abortAll, [abortAll]);

  return {
    state,
    upload: (file: File, consented: ProviderId[]) => {
      const signal = newRequest();
      apply({ type: 'fileChosen', file: { name: file.name, size: file.size }, consented });
      void process(file, signal);
    },
    retryReview: () => {
      const signal = newRequest();
      apply({ type: 'reviewRetried' });
      void review(signal);
    },
    ask: (question: string) => {
      const s = current.current;
      if (s.phase !== 'talk') return;
      const history = chatHistory(s.turns, maxHistoryPairs);
      const id = crypto.randomUUID();
      apply({ type: 'questionAsked', id, question });
      void answer(id, question, history);
    },
    retryTurn: () => {
      const s = current.current;
      const last = s.phase === 'talk' ? s.turns.at(-1) : undefined;
      if (s.phase !== 'talk' || !last) return;
      const history = chatHistory(s.turns.slice(0, -1), maxHistoryPairs);
      const id = crypto.randomUUID();
      apply({ type: 'turnRetried', id, question: last.question });
      void answer(id, last.question, history);
    },
    stop: () => {
      chatRequest.current?.abort();
      apply({ type: 'stopTurn' });
    },
    /** Gives up on the upload or the first review. */
    cancel: () => {
      abortAll();
      apply({ type: 'cancelReview' });
    },
    startOver: () => {
      abortAll();
      apply({ type: 'startOver' });
    },
    close: () => {
      abortAll();
      apply({ type: 'close' });
    },
    updateConsent: (consented: ProviderId[]) => {
      apply({ type: 'consentUpdated', consented });
    },
  };
}
