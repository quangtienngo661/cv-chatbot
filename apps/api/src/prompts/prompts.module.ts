import { Module } from '@nestjs/common';
import { CodePromptSource, PROMPT_SOURCE } from './prompt-source.js';
import { PromptSecrets } from './secrets.js';

@Module({
  providers: [PromptSecrets, { provide: PROMPT_SOURCE, useClass: CodePromptSource }],
  exports: [PromptSecrets, PROMPT_SOURCE],
})
export class PromptsModule {}
