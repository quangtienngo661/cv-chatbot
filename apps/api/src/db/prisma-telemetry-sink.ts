import { LoggerTelemetrySink, type AiCallRecord, type TelemetrySink } from '../telemetry/telemetry-sink.js';
import { reasonOf, throttledWarning } from './cached-read.js';
import type { PrismaService } from './prisma.service.js';

export class PrismaTelemetrySink implements TelemetrySink {
  private readonly warn = throttledWarning('ai_calls');

  constructor(
    private readonly db: PrismaService,
    private readonly fallback: TelemetrySink = new LoggerTelemetrySink(),
  ) {}

  record(r: AiCallRecord): void {
    const keep = (error: unknown) => {
      this.warn(reasonOf(error));
      this.fallback.record(r);
    };
    // Field by field, so that nothing else a caller's object may carry reaches the database.
    const { requestId, kind, provider, model, promptVersionId, attempt, outcome, httpStatus, usage } = r;
    const { inputTokens, cachedTokens, outputTokens } = usage;
    const latencyMs = Math.round(r.latencyMs);
    const ttftMs = r.ttftMs === null ? null : Math.round(r.ttftMs);
    const data = { requestId, kind, provider, model, promptVersionId, attempt, outcome, httpStatus };
    try {
      void this.db.aiCall
        .create({ data: { ...data, latencyMs, ttftMs, inputTokens, cachedTokens, outputTokens } })
        .catch(keep);
    } catch (error) {
      keep(error);
    }
  }
}
