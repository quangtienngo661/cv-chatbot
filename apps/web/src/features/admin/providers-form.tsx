'use client';

import { PROVIDER_INFO, type AdminProviders, type AdminProviderSetting } from '@cvf/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/button';
import { getProviders, saveProviders } from '../../lib/api/admin';
import type { ApiErrorDetail } from '../../lib/api/errors';
import { Failure } from './failure';
import { useAdminError } from './use-admin';

export function ProvidersForm() {
  const [stored, setStored] = useState<AdminProviders | null>(null);
  /** The form, in the order the services are to be tried. */
  const [rows, setRows] = useState<AdminProviderSetting[]>([]);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorDetail | null>(null);
  const fail = useAdminError(setError);

  useEffect(() => {
    getProviders().then((answer) => {
      setStored(answer);
      setRows(answer.providers);
    }, fail);
  }, [fail]);

  function edit(next: AdminProviderSetting[]) {
    setRows(next);
    setSaved(false);
  }
  const change = (i: number, patch: Partial<AdminProviderSetting>) =>
    edit(rows.map((row, at) => (at === i ? { ...row, ...patch } : row)));
  const move = (i: number, by: -1 | 1) => {
    if (i + by < 0 || i + by >= rows.length) return;
    edit(rows.toSpliced(i, 1).toSpliced(i + by, 0, rows[i]!));
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const answer = await saveProviders({ providers: rows.map((row, i) => ({ ...row, priority: i + 1 })) });
      setStored(answer);
      setRows(answer.providers);
      setSaved(true);
    } catch (failure) {
      fail(failure);
    }
    setBusy(false);
  }

  const isOn = (list: AdminProviderSetting[]) => list.some((row) => row.provider === 'gemini' && row.enabled);
  const addsGemini = stored !== null && isOn(rows) && !isOn(stored.providers);
  const allOff = rows.length > 0 && !rows.some((row) => row.enabled);

  return (
    <>
      <h1 className="title">Providers</h1>
      <p className="lead">A request goes to the first service in use, and to the next one when that fails.</p>
      <Failure error={error} />
      {stored ? (
        <form onSubmit={submit}>
          {rows.map((row, i) => (
            <fieldset key={row.provider}>
              <legend>{PROVIDER_INFO[row.provider].name}</legend>
              <label className="check">
                <input
                  type="checkbox"
                  checked={row.enabled}
                  onChange={(e) => change(i, { enabled: e.target.checked })}
                />
                In use
              </label>
              <label>
                Model
                <select value={row.model} onChange={(e) => change(i, { model: e.target.value })}>
                  {stored.models[row.provider].map((model) => (
                    <option key={model}>{model}</option>
                  ))}
                </select>
              </label>
              <div className="order">
                <Button variant="line" aria-disabled={i === 0} onClick={() => move(i, -1)}>
                  Move up
                </Button>
                <Button variant="line" aria-disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
                  Move down
                </Button>
              </div>
            </fieldset>
          ))}
          {addsGemini && (
            <p className="warning" role="status">
              Saving this changes the privacy notice: CV text will also go to {PROVIDER_INFO.gemini.name} (
              {PROVIDER_INFO.gemini.notice}). Visitors have to accept the new list before it is used for them.
            </p>
          )}
          {allOff && <p className="warning">Keep at least one service in use.</p>}
          <Button type="submit" disabled={busy || allOff}>
            Save changes
          </Button>
          {saved && <p>Saved.</p>}
        </form>
      ) : (
        !error && <p>Loading…</p>
      )}
    </>
  );
}
