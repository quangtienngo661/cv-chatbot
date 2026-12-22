import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { PromptsModule } from '../prompts/prompts.module.js';
import { ProviderSettingsModule } from '../provider-settings/provider-settings.module.js';
import { AdminAuthController } from './admin-auth.controller.js';
import { AdminDb } from './admin-db.js';
import { AdminPromptsController } from './admin-prompts.controller.js';
import { AdminProvidersController } from './admin-providers.controller.js';
import { AdminStatsController } from './admin-stats.controller.js';
import { AdminGuard } from './admin.guard.js';
import { OriginGuard } from './origin.guard.js';
import { Passwords } from './passwords.js';

@Module({
  imports: [AiModule, PromptsModule, ProviderSettingsModule],
  controllers: [AdminAuthController, AdminPromptsController, AdminProvidersController, AdminStatsController],
  providers: [AdminDb, Passwords, AdminGuard, OriginGuard],
})
export class AdminModule {}
