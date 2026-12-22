import { LIMITS, type HistoryMessage } from '@cvf/shared';
import { isAnswering, type Turn } from './session-reducer';

function answerMessage(turn: Turn): HistoryMessage {
  const incomplete = turn.status === 'stopped' || turn.status === 'interrupted' || turn.truncated === true;
  const max = LIMITS.maxHistoryMessageChars;
  // Of an unfinished answer the end matters: that is where it has to be continued.
  const content = incomplete ? turn.answer.slice(-max) : turn.answer.slice(0, max);
  return incomplete ? { role: 'assistant', content, incomplete } : { role: 'assistant', content };
}

/** The earlier turns to send with a new question: the last ones that have an answer. */
export function chatHistory(turns: Turn[], maxPairs: number): HistoryMessage[] {
  return turns
    .filter((t) => !isAnswering(t) && t.answer !== '')
    .slice(-maxPairs)
    .flatMap((t) => [{ role: 'user' as const, content: t.question }, answerMessage(t)]);
}
