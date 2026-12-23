import { STUB_REVIEW } from '../session/review.spec-helper';
import { diffWords } from './diff-words';

const added = (original: string, improved: string) =>
  diffWords(original, improved)
    .filter((piece) => piece.added)
    .map((piece) => piece.text);

describe('diffWords', () => {
  const [first, second] = STUB_REVIEW.rewrites;

  it('marks the new words of the first example', () => {
    expect(added(first!.original, first!.improved)).toEqual([
      'Built [number]',
      'cutting response time from [before] to [after].',
    ]);
  });

  it('marks the new words of the second example', () => {
    expect(added(second!.original, second!.improved)).toEqual([
      'Fixed [number]',
      'with a team of [size], reducing failed payments by [percent].',
    ]);
  });

  it('marks nothing when almost every word is new', () => {
    const improved = 'Led the migration of [number] services to Docker';
    expect(diffWords('Did various tasks.', improved)).toEqual([{ text: improved, added: false }]);
  });

  it('ignores case and punctuation', () => {
    expect(added('Built the API, tested it.', 'built the api tested it daily')).toEqual(['daily']);
  });

  it.each([
    [first!.original, first!.improved],
    ['', 'Built  things\nfast.'],
    ['Built things.', ''],
    ['', ''],
    ['a b c', '  c b a  '],
  ])('keeps the improved text as it is: %j → %j', (original, improved) => {
    expect(
      diffWords(original, improved)
        .map((piece) => piece.text)
        .join(''),
    ).toBe(improved);
  });
});
