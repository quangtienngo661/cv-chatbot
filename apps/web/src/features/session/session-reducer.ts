import type { ChatEvent, ParseResponse, ProviderId, Review } from '@cvf/shared';
import type { ApiErrorDetail } from '../../lib/api/errors';

export interface Turn {
  id: string;
  question: string;
  answer: string;
  status: 'waiting' | 'streaming' | 'done' | 'stopped' | 'interrupted' | 'failed';
  truncated?: boolean;
  error?: ApiErrorDetail;
}

/** `session` counts fresh starts: a late reply to an abandoned request carries an old number and is dropped. */
export type SessionState = { session: number } & (
  | { phase: 'upload'; error?: ApiErrorDetail }
  | { phase: 'parsing'; file: { name: string; size: number }; percent: number; consented: ProviderId[] }
  | {
      phase: 'talk';
      file: { name: string; pages: number };
      cvText: string;
      consented: ProviderId[];
      review: Review | null;
      reviewError?: ApiErrorDetail;
      turns: Turn[];
    }
  | { phase: 'closed' }
);

export type SessionAction =
  | { type: 'startOver' }
  | { type: 'close' }
  | { type: 'cancelReview' }
  | { type: 'stopTurn' }
  | { type: 'fileChosen'; file: { name: string; size: number }; consented: ProviderId[] }
  | { type: 'questionAsked' | 'turnRetried'; id: string; question: string }
  | { type: 'reviewRetried' }
  | { type: 'consentUpdated'; consented: ProviderId[] }
  | ({ session: number } & (
      | { type: 'uploadProgress'; percent: number }
      | { type: 'parsed'; result: ParseResponse }
      | { type: 'uploadFailed' | 'reviewFailed'; error: ApiErrorDetail }
      | { type: 'reviewed'; review: Review }
      | { type: 'turnEvent'; id: string; event: ChatEvent }
    ));

export const initialSession: SessionState = { phase: 'upload', session: 0 };

export const isAnswering = (turn: Turn) => turn.status === 'waiting' || turn.status === 'streaming';

function answered(turn: Turn, event: ChatEvent): Turn {
  switch (event.event) {
    case 'meta':
      return { ...turn, status: 'streaming' };
    case 'delta':
      return { ...turn, status: 'streaming', answer: turn.answer + event.text };
    case 'done':
      return { ...turn, status: 'done', truncated: event.truncated };
    case 'error': {
      const { event: _, ...error } = event;
      // Text the person has read stays on screen.
      return { ...turn, status: turn.answer ? 'interrupted' : 'failed', error };
    }
  }
}

const newTurn = (id: string, question: string): Turn => ({ id, question, answer: '', status: 'waiting' });

export function sessionReducer(s: SessionState, a: SessionAction): SessionState {
  if ('session' in a && a.session !== s.session) return s;
  const fresh = s.session + 1;

  switch (a.type) {
    case 'startOver':
      return { phase: 'upload', session: fresh };
    case 'close':
      return { phase: 'closed', session: fresh };
    case 'cancelReview':
      return s.phase === 'parsing' || (s.phase === 'talk' && !s.review) ? { phase: 'upload', session: fresh } : s;
    case 'fileChosen':
      return { phase: 'parsing', session: s.session, file: a.file, percent: 0, consented: a.consented };
    case 'uploadProgress':
      return s.phase === 'parsing' ? { ...s, percent: a.percent } : s;
    case 'uploadFailed':
      return s.phase === 'parsing' ? { phase: 'upload', session: s.session, error: a.error } : s;
    case 'parsed':
      if (s.phase !== 'parsing') return s;
      return {
        phase: 'talk',
        session: s.session,
        file: { name: s.file.name, pages: a.result.pages },
        cvText: a.result.text,
        consented: s.consented,
        review: null,
        turns: [],
      };
    case 'consentUpdated':
      return s.phase === 'parsing' || s.phase === 'talk' ? { ...s, consented: a.consented } : s;
    default:
      break;
  }

  if (s.phase !== 'talk') return s;
  const last = s.turns.at(-1);
  const replaceLast = (turn: Turn) => ({ ...s, turns: [...s.turns.slice(0, -1), turn] });

  switch (a.type) {
    case 'reviewed':
      return { ...s, review: a.review, reviewError: undefined };
    case 'reviewFailed':
      return { ...s, reviewError: a.error };
    case 'reviewRetried':
      return { ...s, reviewError: undefined };
    case 'questionAsked':
      if (!s.review || (last && isAnswering(last))) return s;
      return { ...s, turns: [...s.turns, newTurn(a.id, a.question)] };
    case 'turnRetried':
      return last && !isAnswering(last) ? replaceLast(newTurn(a.id, a.question)) : s;
    case 'stopTurn':
      return last && isAnswering(last) ? replaceLast({ ...last, status: 'stopped' }) : s;
    case 'turnEvent': {
      const turn = s.turns.find((t) => t.id === a.id);
      if (!turn || !isAnswering(turn)) return s;
      return { ...s, turns: s.turns.map((t) => (t === turn ? answered(t, a.event) : t)) };
    }
  }
}
