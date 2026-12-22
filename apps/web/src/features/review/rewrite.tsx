'use client';

import type { Review } from '@cvf/shared';
import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';
import { Icon } from '../../components/ui/icons';
import { Markdown } from '../../components/ui/markdown';
import { diffWords } from './diff-words';

/** Bullets are shown and copied as plain text, so that the marks and the copy match the same string. */
const plain = (text: string) => text.replace(/\*\*|`/g, '');

export function Rewrite({ rewrite }: { rewrite: Review['rewrites'][number] }) {
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no');
  const original = plain(rewrite.original);
  const improved = plain(rewrite.improved);

  useEffect(() => {
    if (copied === 'no') return;
    const timer = setTimeout(() => setCopied('no'), 1800);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <div className="rw">
      <p className="old">
        <span className="sr-only">Before: </span>
        {original}
      </p>
      <p className="new">
        <span className="sr-only">After: </span>
        {diffWords(original, improved).map((piece, i) =>
          piece.added ? <mark key={i}>{piece.text}</mark> : <span key={i}>{piece.text}</span>,
        )}
      </p>
      <div className="foot">
        <div className="why">
          <Markdown text={rewrite.why} />
        </div>
        <Button
          variant="line"
          className="noprint"
          onClick={() =>
            void navigator.clipboard.writeText(improved).then(
              () => setCopied('yes'),
              () => setCopied('failed'),
            )
          }
        >
          <Icon name={copied === 'yes' ? 'check' : 'copy'} />
          <span aria-live="polite">{{ no: 'Copy', yes: 'Copied', failed: "Couldn't copy" }[copied]}</span>
        </Button>
      </div>
    </div>
  );
}
