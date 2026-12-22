import { Module } from '@nestjs/common';
import { LoggerTelemetrySink, TELEMETRY_SINK } from './telemetry-sink.js';

@Module({
  providers: [{ provide: TELEMETRY_SINK, useFactory: () => new LoggerTelemetrySink() }],
  exports: [TELEMETRY_SINK],
})
export class TelemetryModule {}
