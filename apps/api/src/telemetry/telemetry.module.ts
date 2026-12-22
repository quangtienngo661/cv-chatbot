import { Module } from '@nestjs/common';
import { PRISMA } from '../db/db.module.js';
import { PrismaTelemetrySink } from '../db/prisma-telemetry-sink.js';
import type { PrismaService } from '../db/prisma.service.js';
import { LoggerTelemetrySink, TELEMETRY_SINK } from './telemetry-sink.js';

@Module({
  providers: [
    {
      provide: TELEMETRY_SINK,
      inject: [PRISMA],
      useFactory: (db: PrismaService | null) => (db ? new PrismaTelemetrySink(db) : new LoggerTelemetrySink()),
    },
  ],
  exports: [TELEMETRY_SINK],
})
export class TelemetryModule {}
