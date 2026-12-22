'use client';

import { PROVIDER_INFO, ProviderIdSchema, type AdminCall, type AdminStats, type ProviderStats } from '@cvf/shared';
import { useEffect, useState } from 'react';
import { getCalls, getStats } from '../../lib/api/admin';
import type { ApiErrorDetail } from '../../lib/api/errors';
import { Failure } from './failure';
import { useAdminError } from './use-admin';

const nameOf = (provider: string) => {
  const known = ProviderIdSchema.safeParse(provider);
  return known.success ? PROVIDER_INFO[known.data].name : provider;
};
const ms = (value: number | null) => (value === null ? '-' : `${value} ms`);
const errorsOf = (s: ProviderStats) =>
  Object.entries(s.outcomes)
    .filter(([outcome]) => outcome !== 'ok')
    .map(([outcome, n]) => `${outcome} ${n} (${Math.round((n / s.calls) * 100)}%)`)
    .join(', ') || 'none';

function Services({ stats }: { stats: AdminStats }) {
  return (
    <section>
      <div className="scroll-x" tabIndex={0}>
        <table>
          <caption>Last 24 hours</caption>
          <thead>
            <tr>
              <th scope="col">Service</th>
              <th scope="col">Calls</th>
              <th scope="col">Errors</th>
              <th scope="col">p50</th>
              <th scope="col">p95</th>
              <th scope="col">Input tokens</th>
              <th scope="col">Output tokens</th>
              <th scope="col">Left today</th>
            </tr>
          </thead>
          <tbody>
            {stats.providers.map((s) => (
              <tr key={s.provider}>
                <th scope="row">{nameOf(s.provider)}</th>
                <td>{s.calls}</td>
                <td>{errorsOf(s)}</td>
                <td>{ms(s.p50Ms)}</td>
                <td>{ms(s.p95Ms)}</td>
                <td>
                  {s.inputTokens} ({s.cachedTokens} cached)
                </td>
                <td>{s.outputTokens}</td>
                <td>{s.remainingToday ?? 'unlimited'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>Requests that needed a second service: {stats.fallbackRequests}</p>
    </section>
  );
}

function Calls({ calls }: { calls: AdminCall[] }) {
  if (calls.length === 0) return <p>No AI calls yet.</p>;
  return (
    <div className="scroll-x" tabIndex={0}>
      <table>
        <caption>Recent calls</caption>
        <thead>
          <tr>
            <th scope="col">Time</th>
            <th scope="col">Kind</th>
            <th scope="col">Service</th>
            <th scope="col">Model</th>
            <th scope="col">Attempt</th>
            <th scope="col">Outcome</th>
            <th scope="col">HTTP</th>
            <th scope="col">Latency</th>
          </tr>
        </thead>
        <tbody>
          {calls.map((call, i) => (
            <tr key={`${call.requestId}-${i}`}>
              <td>{new Date(call.createdAt).toLocaleString('en-GB')}</td>
              <td>{call.kind}</td>
              <td>{nameOf(call.provider)}</td>
              <td>{call.model}</td>
              <td>{call.attempt}</td>
              <td>{call.outcome}</td>
              <td>{call.httpStatus ?? '-'}</td>
              <td>{ms(call.latencyMs)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Overview() {
  const [data, setData] = useState<{ stats: AdminStats; calls: AdminCall[] } | null>(null);
  const [error, setError] = useState<ApiErrorDetail | null>(null);
  const fail = useAdminError(setError);

  useEffect(() => {
    Promise.all([getStats(), getCalls()]).then(([stats, { calls }]) => setData({ stats, calls }), fail);
  }, [fail]);

  return (
    <>
      <h1 className="title">Overview</h1>
      <Failure error={error} />
      {data ? (
        <>
          <Services stats={data.stats} />
          <Calls calls={data.calls} />
        </>
      ) : (
        !error && <p>Loading…</p>
      )}
    </>
  );
}
