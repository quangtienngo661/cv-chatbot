import type { ProviderId, Usage } from '@cvf/shared';
import type { AttemptOutcome } from '../ai/types.js';
import type { PromptKind } from '../prompts/assemble.js';

export const TELEMETRY_SINK = Symbol('TELEMETRY_SINK');

/** One attempt at a provider. It has no field for any content, and none may be added (spec §8). */
export interface AiCallRecord {
  requestId: string;
  kind: PromptKind;
  provider: ProviderId;
  model: string;
  promptVersionId: string | null;
  attempt: number;
  outcome: AttemptOutcome;
  httpStatus: number | null;
  latencyMs: number;
  ttftMs: number | null;
  usage: Usage;
}

export interface TelemetrySink {
  /** Never throws and is never awaited: telemetry must not fail or delay a request. */
  record(r: AiCallRecord): void;
}

export class LoggerTelemetrySink implements TelemetrySink {
  constructor(private readonly write: (line: string) => unknown = (line) => process.stdout.write(line)) {}

  record(r: AiCallRecord): void {
    // Field by field, so that nothing else a caller's object may carry reaches the log.
    const { requestId, kind, provider, model, promptVersionId, attempt, outcome, httpStatus } = r;
    const { latencyMs, ttftMs, usage } = r;
    const line = { requestId, kind, provider, model, promptVersionId, attempt, outcome, httpStatus };
    try {
      this.write(`${JSON.stringify({ ...line, latencyMs, ttftMs, usage })}\n`);
    } catch {
      // Losing a telemetry line is better than failing the request.
    }
  }
}

export class MemoryTelemetrySink implements TelemetrySink {
  readonly rows: AiCallRecord[] = [];

  record(r: AiCallRecord): void {
    this.rows.push(r);
  }
}
