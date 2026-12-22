import { type DynamicModule, Module } from '@nestjs/common';
import { AiModule } from './ai/ai.module.js';
import { ConfigModule } from './config/config.module.js';
import type { AppConfig } from './config/env.js';
import { CvModule } from './cv/cv.module.js';
import { ProviderSettingsModule } from './provider-settings/provider-settings.module.js';
import { HealthController } from './health/health.controller.js';
import { SecurityModule } from './security/security.module.js';

@Module({})
export class AppModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [ConfigModule.register(config), SecurityModule, ProviderSettingsModule, AiModule, CvModule],
      controllers: [HealthController],
    };
  }
}
