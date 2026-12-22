'use client';

import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';
import { Icon } from '../../components/ui/icons';
import type { ApiErrorDetail } from '../../lib/api/errors';

export interface Recovery {
  onRetry: () => void;
  onStartOver: () => void;
  onReadNotice: () => void;
}

/** Counts the seconds down to zero, by the clock: a background tab delays timers. */
function useCountdown(seconds: number): number {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    if (seconds <= 0) return;
    const until = Date.now() + seconds * 1000;
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLeft(remaining);
      if (remaining === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [seconds]);
  return left;
}

/** A failure and, where it can be acted on, the way out of it. */
export function ErrorNotice(props: { error: ApiErrorDetail; prefix?: string; recovery?: Recovery }) {
  const { error, recovery } = props;
  const wait = useCountdown(error.retryAfterSeconds ?? 0);
  const action =
    recovery &&
    (error.code === 'NOTICE_CHANGED' ? (
      <Button variant="line" onClick={recovery.onReadNotice}>
        Read the notice
      </Button>
    ) : error.retryable ? (
      <Button variant="line" disabled={wait > 0} onClick={recovery.onRetry}>
        Retry
      </Button>
    ) : (
      <Button variant="line" onClick={recovery.onStartOver}>
        Start over
      </Button>
    ));

  return (
    <div className="error">
      <div className="alert" role="alert">
        <Icon name="warn" />
        <span>
          {props.prefix}
          {error.message}
          {wait > 0 && ` You can retry in ${wait} seconds.`}
        </span>
      </div>
      {action && <div className="tag">{action}</div>}
    </div>
  );
}
