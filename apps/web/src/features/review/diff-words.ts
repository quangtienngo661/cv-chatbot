export interface Piece {
  text: string;
  added: boolean;
}

/** Above this share of new words, marking them would mark almost everything. */
const MAX_ADDED_SHARE = 0.8;

const normal = (word: string) => word.toLowerCase().replace(/[.,;:]/g, '');
const words = (text: string) => text.split(/\s+/).filter(Boolean);

/** Which words of `improved` are new compared with `original`: everything outside their longest common subsequence. */
function newWords(original: string[], improved: string[]): boolean[] {
  const a = original.map(normal);
  const b = improved.map(normal);
  // length[i][j]: the longest common subsequence of a from i and b from j.
  const length = Array.from({ length: a.length + 1 }, () => Array.from({ length: b.length + 1 }, () => 0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      length[i]![j] = a[i] === b[j] ? length[i + 1]![j + 1]! + 1 : Math.max(length[i + 1]![j]!, length[i]![j + 1]!);
    }
  }

  const added: boolean[] = [];
  let i = 0;
  let j = 0;
  while (j < b.length) {
    if (i < a.length && a[i] === b[j]) {
      added[j++] = false;
      i++;
    } else if (i < a.length && length[i + 1]![j]! >= length[i]![j + 1]!) {
      i++;
    } else {
      added[j++] = true;
    }
  }
  return added;
}

/** The improved text cut into pieces, the new ones marked. The pieces join back to exactly `improved`. */
export function diffWords(original: string, improved: string): Piece[] {
  const added = newWords(words(original), words(improved));
  const count = added.filter(Boolean).length;
  if (count === 0 || count > added.length * MAX_ADDED_SHARE) return [{ text: improved, added: false }];

  const pieces: Piece[] = [];
  let index = 0;
  // Words and the space between them, in order.
  const tokens = improved.split(/(\s+)/).filter(Boolean);
  tokens.forEach((token, at) => {
    const space = /^\s/.test(token);
    // Space between two new words belongs to the mark.
    const isNew = space ? Boolean(added[index - 1] && added[index] && at > 0) : added[index++]!;
    const last = pieces.at(-1);
    if (last && last.added === isNew) last.text += token;
    else pieces.push({ text: token, added: isNew });
  });
  return pieces;
}
