import { Module } from '@nestjs/common';
import { PublicConfigController } from './public-config.controller.js';
import { CodeSettingsSource, SETTINGS_SOURCE } from './settings-source.js';

@Module({
  controllers: [PublicConfigController],
  providers: [{ provide: SETTINGS_SOURCE, useClass: CodeSettingsSource }],
  exports: [SETTINGS_SOURCE],
})
export class ProviderSettingsModule {}
