import { Module } from '@nestjs/common';
import { PRISMA } from '../db/db.module.js';
import { PrismaSettingsSource } from '../db/prisma-settings-source.js';
import type { PrismaService } from '../db/prisma.service.js';
import { PublicConfigController } from './public-config.controller.js';
import { CodeSettingsSource, SETTINGS_SOURCE } from './settings-source.js';

@Module({
  controllers: [PublicConfigController],
  providers: [
    {
      provide: SETTINGS_SOURCE,
      inject: [PRISMA],
      useFactory: (db: PrismaService | null) => (db ? new PrismaSettingsSource(db) : new CodeSettingsSource()),
    },
  ],
  exports: [SETTINGS_SOURCE],
})
export class ProviderSettingsModule {}
