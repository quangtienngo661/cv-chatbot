import type { Review } from '@cvf/shared';
import { STUB_REVIEW } from '../session/review.spec-helper';
import { toMarkdown } from './export-markdown';

const EXPECTED = `# CV review

## Verdict

A solid junior backend CV with relevant projects.

## Strengths

### Relevant projects

Two of your three projects use a common stack.

### Clear structure

Sections are easy to scan.

### Consistent internship story

Your tasks grow.

## What to fix

### Add results to your bullets

Say what **changed**.

### Shorten the skills list

Keep the ones your projects prove.

### Move education down

Put the internship first.

## Rewritten bullets

**Before:** Responsible for developing REST APIs for the order management system.

**After:** Built [number] REST APIs for the order management system, cutting response time from [before] to [after].

Starts with what you did.

**Before:** Worked with the team to fix bugs in the payment module.

**After:** Fixed [number] bugs in the payment module with a team of [size], reducing failed payments by [percent].

Shows your share.
`;

const withFix = (change: Partial<Review['fixes'][number]>): Review => ({
  ...STUB_REVIEW,
  fixes: [{ ...STUB_REVIEW.fixes[0]!, ...change }, ...STUB_REVIEW.fixes.slice(1)],
});

describe('toMarkdown', () => {
  it('writes the whole review', () => {
    expect(toMarkdown(STUB_REVIEW)).toBe(EXPECTED);
  });

  it('keeps # and | in a title literal', () => {
    expect(toMarkdown(withFix({ title: 'List C# | F# #' }))).toContain('\n### List C\\# \\| F\\# \\#\n');
  });

  it('keeps a title on its own line', () => {
    expect(toMarkdown(withFix({ title: 'One\n# two' }))).toContain('\n### One \\# two\n');
  });

  it('leaves a # in code as it is, where no escape works', () => {
    expect(toMarkdown(withFix({ title: 'Say `C#` | not #' }))).toContain('\n### Say `C#` \\| not \\#\n');
  });

  // The page shows where a link goes, so the file must not hide it behind other words.
  it.each([
    ['[Click here](https://evil.example/)', '[Click here]\\(https://evil.example/)'],
    ['[here]: https://evil.example/', '[here]\\: https://evil.example/'],
  ])('shows the address in %s', (from, to) => {
    expect(toMarkdown(withFix({ detail: from }))).toContain(`\n${to}\n`);
  });

  it('keeps the characters of a bullet, which the page shows as plain text', () => {
    const [first, second] = STUB_REVIEW.rewrites;
    const improved = 'Wrote __init__ for snake_case *.py files';
    const review = { ...STUB_REVIEW, rewrites: [{ ...first!, improved }, second!] };
    expect(toMarkdown(review)).toContain('**After:** Wrote \\_\\_init\\_\\_ for snake_case \\*.py files\n');
  });

  // The file opens in viewers that do load images and HTML; the page never does.
  it.each([
    ['![x](https://evil.example/?d=1)', '!\\[x]\\(https://evil.example/?d=1)'],
    ['![x][ref]', '!\\[x][ref]'],
    ['<img src="https://evil.example/">', '\\<img src="https://evil.example/">'],
    ['\\<b>x</b>', '\\\\\\<b>x\\</b>'],
  ])('lets nothing in %s load by itself', (from, to) => {
    expect(toMarkdown(withFix({ detail: from }))).toContain(`\n${to}\n`);
  });

  it('writes a bullet without the marks that the page hides', () => {
    const [first, second] = STUB_REVIEW.rewrites;
    const review = { ...STUB_REVIEW, rewrites: [{ ...first!, improved: 'Used **`SQL`** daily' }, second!] };
    expect(toMarkdown(review)).toContain('**After:** Used SQL daily\n');
  });
});
