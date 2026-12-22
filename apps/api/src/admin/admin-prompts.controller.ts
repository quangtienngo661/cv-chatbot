import { PromptKindSchema, SavePromptSchema, type AdminPrompts, type SavePrompt } from '@cvf/shared';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { ApiError } from '../common/api-error.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import type { PromptKind } from '../prompts/assemble.js';
import { PROMPT_SOURCE, type PromptSource } from '../prompts/prompt-source.js';
import { AdminDb } from './admin-db.js';
import { AdminGuard } from './admin.guard.js';
import { OriginGuard } from './origin.guard.js';
import { promptProblems } from './prompt-rules.js';
import { activateVersion, listVersions, saveVersion } from './prompt-versions.js';

/** Digits only, and few enough for the column that stores it. */
const VersionSchema = z
  .string()
  .regex(/^[1-9]\d{0,8}$/)
  .transform(Number);

/** A kind or a version that cannot exist is an address that does not exist. */
function parsed<T>(schema: z.ZodType<T, unknown>, value: string): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new ApiError('NOT_FOUND');
  return result.data;
}

@Controller('admin/prompts')
@UseGuards(OriginGuard, AdminGuard)
export class AdminPromptsController {
  constructor(
    private readonly database: AdminDb,
    @Inject(PROMPT_SOURCE) private readonly prompts: PromptSource,
  ) {}

  @Get(':kind')
  list(@Param('kind') kind: string): Promise<AdminPrompts> {
    return this.versions(parsed(PromptKindSchema, kind));
  }

  @Post(':kind')
  @HttpCode(200)
  async save(
    @Param('kind') kind: string,
    @Body(new ZodBodyPipe(SavePromptSchema)) { body }: SavePrompt,
  ): Promise<AdminPrompts> {
    const known = parsed(PromptKindSchema, kind);
    const problems = promptProblems(known, body);
    if (problems.length > 0) throw new ApiError('VALIDATION_FAILED', undefined, problems);
    await this.database.run((db) => saveVersion(db, known, body));
    return this.versions(known);
  }

  @Post(':kind/:version/activate')
  @HttpCode(200)
  async activate(@Param('kind') kind: string, @Param('version') version: string): Promise<AdminPrompts> {
    const known = parsed(PromptKindSchema, kind);
    const number = parsed(VersionSchema, version);
    const found = await this.database.run((db) => activateVersion(db, known, number));
    if (!found) throw new ApiError('NOT_FOUND');
    this.prompts.clear?.();
    return this.versions(known);
  }

  private async versions(kind: PromptKind): Promise<AdminPrompts> {
    return { versions: await this.database.run((db) => listVersions(db, kind)) };
  }
}
