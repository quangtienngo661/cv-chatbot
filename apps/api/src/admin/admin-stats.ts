import { ProviderIdSchema, type AdminCall, type AdminStats, type ProviderId } from '@cvf/shared';
import type { PrismaService } from '../db/prisma.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;

interface Row {
  provider: string;
  calls: number;
  outcomes: Record<string, number>;
  p50: number | null;
  p95: number | null;
  input: number;
  cached: number;
  output: number;
}

const rounded = (value: number | null | undefined) => (value == null ? null : Math.round(value));

/** The last 24 hours, per service. Every service is listed, so that its remaining budget is shown. */
export async function readStats(
  db: PrismaService,
  now: number,
  remaining: (id: ProviderId) => number | null,
): Promise<AdminStats> {
  const since = new Date(now - DAY_MS);
  const rows = await db.$queryRaw<Row[]>`
    WITH recent AS (SELECT * FROM ai_calls WHERE created_at >= ${since}),
    by_outcome AS (
      SELECT provider, jsonb_object_agg(outcome, n) AS outcomes
      FROM (SELECT provider, outcome, count(*)::int AS n FROM recent GROUP BY provider, outcome) counted
      GROUP BY provider
    )
    SELECT provider,
      count(*)::int AS calls,
      (SELECT outcomes FROM by_outcome b WHERE b.provider = recent.provider) AS outcomes,
      percentile_cont(0.5) WITHIN GROUP (ORDER BY latency_ms) FILTER (WHERE outcome = 'ok') AS p50,
      percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms) FILTER (WHERE outcome = 'ok') AS p95,
      coalesce(sum(input_tokens), 0)::int AS input,
      coalesce(sum(cached_tokens), 0)::int AS cached,
      coalesce(sum(output_tokens), 0)::int AS output
    FROM recent
    GROUP BY provider`;
  const [fallback] = await db.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n FROM (
      SELECT request_id FROM ai_calls WHERE created_at >= ${since}
      GROUP BY request_id HAVING count(DISTINCT provider) > 1
    ) fell_back`;

  const providers = ProviderIdSchema.options.map((provider) => {
    const row = rows.find((r) => r.provider === provider);
    return {
      provider,
      calls: row?.calls ?? 0,
      outcomes: row?.outcomes ?? {},
      p50Ms: rounded(row?.p50),
      p95Ms: rounded(row?.p95),
      inputTokens: row?.input ?? 0,
      cachedTokens: row?.cached ?? 0,
      outputTokens: row?.output ?? 0,
      remainingToday: remaining(provider),
    };
  });
  return { providers, fallbackRequests: fallback?.n ?? 0 };
}

export async function readCalls(db: PrismaService, limit: number): Promise<AdminCall[]> {
  const rows = await db.aiCall.findMany({
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
    omit: { id: true, promptVersionId: true },
  });
  return rows.map(({ createdAt, ...row }) => ({ ...row, createdAt: createdAt.toISOString() }));
}
