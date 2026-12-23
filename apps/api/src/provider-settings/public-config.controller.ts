import { ProviderIdSchema, type PublicConfig } from '@cvf/shared';
import { Controller, Get, Inject } from '@nestjs/common';
import { selectChain } from '../ai/gateway/provider-chain.js';
import { AI_LIMITS, configuredProviders, ENV, type AiLimits, type Env } from '../config/env.js';
import { SETTINGS_SOURCE, type SettingsSource } from './settings-source.js';

/** What the web app needs to know: whom the CV is sent to, and the limits to check before sending it. */
@Controller('config')
export class PublicConfigController {
  constructor(
    @Inject(ENV) private readonly env: Env,
    @Inject(AI_LIMITS) private readonly limits: AiLimits,
    @Inject(SETTINGS_SOURCE) private readonly settings: SettingsSource,
  ) {}

  @Get('public')
  async publicConfig(): Promise<PublicConfig> {
    const chain = selectChain({
      settings: await this.settings.get(),
      configured: configuredProviders(this.env),
      consented: [...ProviderIdSchema.options],
    });
    return { providers: chain.map((s) => s.provider), limits: this.limits.runtime };
  }
}
