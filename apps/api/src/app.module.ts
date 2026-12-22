import { type DynamicModule, Module } from '@nestjs/common';
import { AdminModule } from './admin/admin.module.js';
import { ChatModule } from './chat/chat.module.js';
import { ConfigModule } from './config/config.module.js';
import type { AppConfig } from './config/env.js';
import { CvModule } from './cv/cv.module.js';
import { DbModule } from './db/db.module.js';
import { ProviderSettingsModule } from './provider-settings/provider-settings.module.js';
import { ReviewModule } from './review/review.module.js';
import { HealthController } from './health/health.controller.js';
import { SecurityModule } from './security/security.module.js';

@Module({})
export class AppModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.register(config),
        DbModule.register(config.env),
        SecurityModule,
        ProviderSettingsModule,
        CvModule,
        ReviewModule,
        ChatModule,
        AdminModule,
      ],
      controllers: [HealthController],
    };
  }
}
