'use client';

import type { PromptKind, PromptVersion } from '@cvf/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/button';
import { activatePrompt, getPrompts, savePrompt } from '../../lib/api/admin';
import { ApiClientError, type ApiErrorDetail } from '../../lib/api/errors';
import { Failure } from './failure';
import { useAdminError } from './use-admin';

const KINDS: [PromptKind, string][] = [
  ['review', 'Review'],
  ['chat', 'Chat'],
];

export function PromptsEditor() {
  const [kind, setKind] = useState<PromptKind>('review');
  const [versions, setVersions] = useState<PromptVersion[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorDetail | null>(null);
  const fail = useAdminError(setError);
  /** The kind on screen, so that a slow answer about the other one is dropped. */
  const current = useRef(kind);
  /** What was typed, per kind, so that looking at the other one loses nothing. */
  const drafts = useRef<Partial<Record<PromptKind, string>>>({});
  const [ended, setEnded] = useState(false);

  const load = useCallback(
    (next: PromptKind) => {
      current.current = next;
      setKind(next);
      setVersions(null);
      setText('');
      setError(null);
      setEnded(false);
      getPrompts(next).then((answer) => {
        if (current.current !== next) return;
        setVersions(answer.versions);
        setText(drafts.current[next] ?? answer.versions.find((v) => v.active)?.body ?? '');
      }, fail);
    },
    [fail],
  );

  useEffect(() => load('review'), [load]);

  /**
   * A save or an activation. The editor keeps its text either way, so an ended session does not leave for the
   * sign-in page here: signing in in another tab renews the cookie for this one.
   */
  async function change(request: () => Promise<{ versions: PromptVersion[] }>) {
    const asked = current.current;
    setBusy(true);
    setError(null);
    setEnded(false);
    try {
      const answer = await request();
      if (current.current === asked) setVersions(answer.versions);
    } catch (failure) {
      if (failure instanceof ApiClientError && failure.body.code === 'UNAUTHORIZED') setEnded(true);
      else fail(failure);
    }
    setBusy(false);
  }

  return (
    <>
      <h1 className="title">Prompts</h1>
      <div className="order">
        {KINDS.map(([value, label]) => (
          <Button
            key={value}
            variant={kind === value ? 'default' : 'line'}
            aria-pressed={kind === value}
            onClick={() => load(value)}
          >
            {label}
          </Button>
        ))}
      </div>
      <Failure error={error} />
      {ended && (
        <p className="alert" role="alert">
          Your session has ended.
          <a href="/admin/login" target="_blank">
            Sign in in a new tab
          </a>
          Then try again here.
        </p>
      )}
      {versions ? (
        <>
          <label>
            Prompt
            <textarea
              className="prompt"
              rows={18}
              value={text}
              onChange={(e) => {
                drafts.current[kind] = e.target.value;
                setText(e.target.value);
              }}
            />
          </label>
          <Button disabled={busy} onClick={() => void change(() => savePrompt(kind, text))}>
            Save as new version
          </Button>
          <p className="lead">A saved version is used only after you activate it.</p>
          {kind === 'chat' && (
            <p className="lead">A longer chat prompt leaves less room for earlier questions and answers.</p>
          )}
          <ul className="versions">
            {versions.map((v) => (
              <li key={v.version}>
                <strong>Version {v.version}</strong>
                {v.active ? (
                  <span className="badge">Active</span>
                ) : (
                  <Button
                    variant="line"
                    disabled={busy}
                    onClick={() => void change(() => activatePrompt(kind, v.version))}
                  >
                    Activate version {v.version}
                  </Button>
                )}
                <details>
                  <summary>Show text</summary>
                  <pre>{v.body}</pre>
                </details>
              </li>
            ))}
          </ul>
        </>
      ) : (
        !error && <p>Loading…</p>
      )}
    </>
  );
}
