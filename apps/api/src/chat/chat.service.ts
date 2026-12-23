import type { ChatEvent, ChatRequest } from '@cvf/shared';
import { Inject, Injectable } from '@nestjs/common';
import { ChatRunner } from '../ai/gateway/chat-runner.js';
import { PROMPT_SOURCE, type PromptSource } from '../prompts/prompt-source.js';
import { PromptSecrets } from '../prompts/secrets.js';
import { chatPromptBuilder } from './context-window.js';

@Injectable()
export class ChatService {
  constructor(
    private readonly runner: ChatRunner,
    private readonly secrets: PromptSecrets,
    @Inject(PROMPT_SOURCE) private readonly prompts: PromptSource,
  ) {}

  async *chat(requestId: string, request: ChatRequest, signal: AbortSignal): AsyncGenerator<ChatEvent> {
    const { id, body } = await this.prompts.getActive('chat');
    const { cvText, review, history, question, consentedProviders } = request;
    const buildPrompt = chatPromptBuilder({
      body,
      promptVersionId: id,
      secrets: this.secrets.forCv(cvText),
      cvText,
      review,
      history,
      question,
    });
    const run = this.runner.run({ requestId, consented: consentedProviders, signal, buildPrompt });
    for await (const event of run) yield event.event === 'meta' ? { ...event, requestId } : event;
  }
}
