import { ProviderIdSchema, type ProviderId } from '@cvf/shared';
import { Module } from '@nestjs/common';
import { AI_LIMITS, ENV, type AiLimits, type Env } from '../config/env.js';
import { ProviderSettingsModule } from '../provider-settings/provider-settings.module.js';
import { SETTINGS_SOURCE, type SettingsSource } from '../provider-settings/settings-source.js';
import { TELEMETRY_SINK, type TelemetrySink } from '../telemetry/telemetry-sink.js';
import { TelemetryModule } from '../telemetry/telemetry.module.js';
import { createAdapters } from './adapters/create.js';
import { ChatRunner } from './gateway/chat-runner.js';
import { Cooldowns } from './gateway/cooldowns.js';
import { DailyBudget } from './gateway/daily-budget.js';
import { Gateway } from './gateway/gateway.js';
import { ReviewRunner } from './gateway/review-runner.js';

function createGateway(env: Env, limits: AiLimits, settings: SettingsSource, telemetry: TelemetrySink): Gateway {
  const daily = Object.fromEntries(
    ProviderIdSchema.options.map((id) => [id, limits.providers[id].dailyRequests]),
  ) as Record<ProviderId, number | null>;
  return new Gateway(createAdapters(env), settings, new Cooldowns(), new DailyBudget(daily), telemetry, limits);
}

@Module({
  imports: [ProviderSettingsModule, TelemetryModule],
  providers: [
    { provide: Gateway, inject: [ENV, AI_LIMITS, SETTINGS_SOURCE, TELEMETRY_SINK], useFactory: createGateway },
    ReviewRunner,
    ChatRunner,
  ],
  exports: [ReviewRunner, ChatRunner, Gateway],
})
export class AiModule {}
