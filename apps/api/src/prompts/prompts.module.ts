import { Module } from '@nestjs/common';
import { PRISMA } from '../db/db.module.js';
import { PrismaPromptSource } from '../db/prisma-prompt-source.js';
import type { PrismaService } from '../db/prisma.service.js';
import { CodePromptSource, PROMPT_SOURCE } from './prompt-source.js';
import { PromptSecrets } from './secrets.js';

@Module({
  providers: [
    PromptSecrets,
    {
      provide: PROMPT_SOURCE,
      inject: [PRISMA],
      useFactory: (db: PrismaService | null) => (db ? new PrismaPromptSource(db) : new CodePromptSource()),
    },
  ],
  exports: [PromptSecrets, PROMPT_SOURCE],
})
export class PromptsModule {}
