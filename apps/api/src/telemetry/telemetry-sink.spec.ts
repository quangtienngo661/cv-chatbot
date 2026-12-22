import { LoggerTelemetrySink, MemoryTelemetrySink, type AiCallRecord } from './telemetry-sink.js';

const record: AiCallRecord = {
  requestId: '6f1f5c0e-0d7a-4b7e-9a53-3f3f2f6a9d10',
  kind: 'review',
  provider: 'groq',
  model: 'openai/gpt-oss-120b',
  promptVersionId: null,
  attempt: 1,
  outcome: 'ok',
  httpStatus: null,
  latencyMs: 1200,
  ttftMs: null,
  usage: { inputTokens: 100, cachedTokens: 0, outputTokens: 50 },
};

describe('LoggerTelemetrySink', () => {
  it('writes one JSON line with exactly the fields of the record', () => {
    const lines: string[] = [];
    new LoggerTelemetrySink((line) => lines.push(line)).record({ ...record, text: 'CV TEXT' } as AiCallRecord);
    expect(lines).toHaveLength(1);
    expect(lines[0]!.endsWith('\n')).toBe(true);
    expect(JSON.parse(lines[0]!)).toEqual(record);
  });

  it('does not let a failing writer reach the caller', () => {
    const sink = new LoggerTelemetrySink(() => {
      throw new Error('disk full');
    });
    expect(() => sink.record(record)).not.toThrow();
  });
});

describe('MemoryTelemetrySink', () => {
  it('keeps the records in order', () => {
    const sink = new MemoryTelemetrySink();
    sink.record(record);
    sink.record({ ...record, attempt: 2 });
    expect(sink.rows.map((r) => r.attempt)).toEqual([1, 2]);
  });
});
