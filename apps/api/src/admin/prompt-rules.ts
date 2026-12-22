import { DATA_RULE, MAX_PROMPT_BODY_CHARS, validatePromptBody, type PromptKind } from '../prompts/assemble.js';

const MESSAGES: Record<string, string> = {
  canary: 'The prompt must contain {{CANARY}}.',
  cv_document: 'The prompt must mention cv_document.',
  prior_review: 'The prompt must mention prior_review.',
  conversation: 'The prompt must mention conversation.',
  data_rule: `The prompt must contain the sentence: ${DATA_RULE}`,
  length: `The prompt must be ${MAX_PROMPT_BODY_CHARS} characters or fewer.`,
  json: 'The review prompt must mention JSON.',
};

/** What is wrong with a prompt, in words for the admin; empty when it can be saved. */
export const promptProblems = (kind: PromptKind, body: string): string[] =>
  validatePromptBody(kind, body).map((rule) => MESSAGES[rule]!);
