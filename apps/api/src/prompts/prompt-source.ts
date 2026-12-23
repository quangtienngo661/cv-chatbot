import { Injectable } from '@nestjs/common';
import type { PromptKind } from './assemble.js';
import { CHAT_V1 } from './seed/chat.v1.js';
import { REVIEW_V1 } from './seed/review.v1.js';

export const PROMPT_SOURCE = Symbol('PROMPT_SOURCE');

export interface PromptSource {
  /** id is null when the body is the code default. */
  getActive(kind: PromptKind): Promise<{ id: string | null; body: string }>;
  /** Forgets anything cached, after a change. */
  clear?(): void;
}

export const DEFAULT_PROMPTS: Record<PromptKind, string> = { review: REVIEW_V1, chat: CHAT_V1 };

/** The prompts in the code, used when there is no database. */
@Injectable()
export class CodePromptSource implements PromptSource {
  async getActive(kind: PromptKind): Promise<{ id: string | null; body: string }> {
    return { id: null, body: DEFAULT_PROMPTS[kind] };
  }
}
