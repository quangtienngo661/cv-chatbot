import { ReviewSchema, type Review } from '@cvf/shared';

/** A figure on its own: the digits in `OAuth2`, `S3` or `v1.3` are part of a name. */
const FIGURE = /(?<![\p{L}\d]|\d[.,])\d+(?:[.,]\d+)*/gu;
const ANY_FIGURE = /\d+(?:[.,]\d+)*/g;
const WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const WORD = new RegExp(`\\b(?:${WORDS.join('|')})\\b`, 'gi');
const PLACEHOLDER = /\[[^\]]*\]/g;
const MAX_IMPROVED = ReviewSchema.shape.rewrites.element.shape.improved.maxLength!;

/** `1,700` and `1700` are the same figure, and so are `06` and `6`. */
const plain = (figure: string) => figure.replace(/[.,]/g, '').replace(/^0+(?=\d)/, '');

const figuresIn = (text: string) =>
  new Set([
    ...(text.match(ANY_FIGURE) ?? []).map(plain),
    ...(text.match(WORD) ?? []).map((word) => String(WORDS.indexOf(word.toLowerCase()) + 1)),
  ]);

const unique = (figures: string[]) => [...new Set(figures)];
const withoutPlaceholders = (text: string) => text.replace(PLACEHOLDER, ' ');

/** The figures a text claims and the CV does not have. One inside a placeholder is a suggestion, not a claim. */
export function inventedFigures(text: string, cvText: string): string[] {
  const known = figuresIn(cvText);
  return unique(withoutPlaceholders(text).match(FIGURE) ?? []).filter((figure) => !known.has(plain(figure)));
}

function lostFigures(original: string, improved: string, cvText: string): string[] {
  const known = figuresIn(cvText);
  const kept = figuresIn(withoutPlaceholders(improved));
  return unique(original.match(FIGURE) ?? []).filter((figure) => known.has(plain(figure)) && !kept.has(plain(figure)));
}

/** What is wrong with the figures in the rewritten bullets, in words for the repair prompt; null when nothing is. */
export function figureProblem(review: Review, cvText: string): string | null {
  const invented = unique(review.rewrites.flatMap((r) => inventedFigures(r.improved, cvText)));
  const lost = unique(review.rewrites.flatMap((r) => lostFigures(r.original, r.improved, cvText)));
  const problems = [
    invented.length > 0 &&
      `"improved" used ${invented.join(', ')}, which the CV does not contain: write a placeholder in square brackets instead`,
    lost.length > 0 && `"improved" left out ${lost.join(', ')}, which "original" has: keep every figure`,
  ].filter(Boolean);
  return problems.length > 0 ? problems.join('; ') : null;
}

/** Puts `[number]` over every invented figure, so that no reader pastes one into a CV. */
export function hideInventedFigures(review: Review, cvText: string): Review {
  const rewrites = review.rewrites.map((r) => {
    const invented = new Set(inventedFigures(r.improved, cvText));
    const improved = r.improved
      .split(/(\[[^\]]*\])/)
      .map((part, i) => (i % 2 === 1 ? part : part.replace(FIGURE, (f) => (invented.has(f) ? '[number]' : f))))
      .join('');
    return { ...r, improved: improved.length > MAX_IMPROVED ? r.original : improved };
  });
  return { ...review, rewrites };
}
