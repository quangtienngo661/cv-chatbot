import { estimateTokens, LIMITS, type HistoryMessage, type Review } from '@cvf/shared';
import { TUNING } from '../config/tuning.js';
import {
  assembleChat,
  historyLine,
  type AssembledPrompt,
  type ChatMessage,
  type ReviewForm,
} from '../prompts/assemble.js';
import { wrap } from '../prompts/envelope.js';
import type { Secrets } from '../prompts/secrets.js';

const size = (messages: ChatMessage[]) => estimateTokens(messages.map((m) => m.content).join(''));

function shorten(message: HistoryMessage, chars: number): HistoryMessage {
  const { role, content, incomplete } = message;
  if (role !== 'assistant' || content.length <= chars) return message;
  // Of an unfinished answer the end matters: that is where it has to be continued.
  return { ...message, content: incomplete ? `…${content.slice(-chars)}` : `${content.slice(0, chars)}…` };
}

/** Fits the history into what the rest of the prompt leaves: long answers are cut first, then old pairs dropped. */
export function trimHistory(i: {
  fixedTokens: number;
  history: HistoryMessage[];
  maxInputTokens: number;
  assistantChars: number;
}): HistoryMessage[] {
  const fits = (history: HistoryMessage[]) =>
    i.fixedTokens + estimateTokens(history.map(historyLine).join('\n')) <= i.maxInputTokens;
  if (fits(i.history)) return i.history;
  let history = i.history.map((message) => shorten(message, i.assistantChars));
  while (history.length > 0 && !fits(history)) history = history.slice(2);
  return history;
}

/** Builds the chat prompt for one provider's input limit; null when the CV and review can't fit it. */
export function chatPromptBuilder(i: {
  body: string;
  promptVersionId: string | null;
  secrets: Secrets;
  cvText: string;
  review: Review;
  history: HistoryMessage[];
  question: string;
}): (maxInputTokens: number) => AssembledPrompt | null {
  const { body, secrets, cvText, review } = i;
  const assemble = (history: HistoryMessage[], question: string, reviewForm: ReviewForm) =>
    assembleChat({ body, secrets, cvText, review, history, question, reviewForm });

  return (maxInputTokens) => {
    // The form of the review depends on the CV and the review alone, so it is the same on every turn and the
    // provider can reuse the start of the prompt.
    const longest = 'x'.repeat(LIMITS.maxQuestionChars);
    const { historyReserveTokens, assistantHistoryChars } = TUNING.chat;
    let form: ReviewForm = 'full';
    if (size(assemble([], longest, 'full')) + historyReserveTokens > maxInputTokens) {
      const found = (['short', 'minimal'] as const).find((f) => size(assemble([], longest, f)) <= maxInputTokens);
      if (!found) return null;
      form = found;
    }

    const envelope = estimateTokens(wrap('conversation', secrets.envelopeId, ''));
    const history = trimHistory({
      fixedTokens: size(assemble([], i.question, form)) + envelope,
      history: i.history,
      maxInputTokens,
      assistantChars: assistantHistoryChars,
    });
    return {
      messages: assemble(history, i.question, form),
      canary: secrets.canary,
      promptVersionId: i.promptVersionId,
    };
  };
}
