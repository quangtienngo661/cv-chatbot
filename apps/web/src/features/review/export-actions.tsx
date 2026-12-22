'use client';

import type { Review } from '@cvf/shared';
import { Button } from '../../components/ui/button';
import { Icon } from '../../components/ui/icons';
import { toMarkdown } from './export-markdown';

export function ExportActions({ review }: { review: Review }) {
  function download() {
    const file = new Blob([toMarkdown(review)], { type: 'text/markdown;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = 'cv-review.md';
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <div className="row noprint">
      <Button variant="line" onClick={download}>
        <Icon name="save" />
        Download .md
      </Button>
      <Button variant="line" onClick={() => window.print()}>
        <Icon name="file" />
        Save as PDF
      </Button>
    </div>
  );
}
