import type { Review } from '@cvf/shared';
import { plain } from './plain';

/**
 * The review is model output, and the file opens in viewers that load images, render HTML and hide the address of a
 * link, none of which the page does. All three are escaped: opening the file contacts nobody, and an address is
 * always in sight.
 */
const safe = (text: string) =>
  text
    .replace(/(\\*)<(?=[A-Za-z/!?])/g, '$1$1\\<')
    .replaceAll('![', '!\\[')
    .replaceAll('](', ']\\(')
    .replaceAll(']:', ']\\:');

/** A heading is one line, and a `#` or `|` in it is text. Inside code an escape would show, and none is needed. */
const heading = (title: string) =>
  safe(title.replace(/\s*\n\s*/g, ' '))
    .split(/(`[^`]*`)/)
    .map((part, i) => (i % 2 ? part : part.replace(/[#|]/g, '\\$&')))
    .join('');

/** A bullet is plain text on the page, so its `*` and its `_` around words stay characters. */
const bullet = (text: string) => safe(plain(text).replace(/\*|(?<![A-Za-z0-9])_|_(?![A-Za-z0-9])/g, '\\$&'));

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
      `**Before:** ${bullet(rewrite.original)}`,
      `**After:** ${bullet(rewrite.improved)}`,
      safe(rewrite.why),
    ]),
  ];
  return `${blocks.join('\n\n')}\n`;
}
