import type { Review } from '@cvf/shared';
import { plain } from './plain';

/**
 * The review is model output, and the file opens in viewers that load images and render HTML, which the page never
 * does. Both are escaped, so that opening the file contacts nobody.
 */
const safe = (text: string) => text.replace(/(\\*)<(?=[A-Za-z/!?])/g, '$1$1\\<').replaceAll('![', '!\\[');

/** A heading is one line, and a `#` or `|` in it is text. */
const heading = (title: string) => safe(title.replace(/\s*\n\s*/g, ' ')).replace(/[#|]/g, '\\$&');

export function toMarkdown(review: Review): string {
  const points = (title: string, list: Review['strengths']) => [
    `## ${title}`,
    ...list.flatMap((point) => [`### ${heading(point.title)}`, safe(point.detail)]),
  ];
  const blocks = [
    '# CV review',
    '## Verdict',
    safe(review.verdict),
    ...points('Strengths', review.strengths),
    ...points('What to fix', review.fixes),
    '## Rewritten bullets',
    ...review.rewrites.flatMap((rewrite) => [
      `**Before:** ${safe(plain(rewrite.original))}`,
      `**After:** ${safe(plain(rewrite.improved))}`,
      safe(rewrite.why),
    ]),
  ];
  return `${blocks.join('\n\n')}\n`;
}
