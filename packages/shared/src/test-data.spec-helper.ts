import type { Review } from './index.js';

export function validReview(): Review {
  const point = (n: number) => ({ title: `Title ${n}`, detail: `Detail ${n}` });
  return {
    verdict: 'A solid junior backend CV.',
    strengths: [point(1), point(2), point(3)],
    fixes: [point(4), point(5), point(6)],
    rewrites: [
      { original: 'Did things.', improved: 'Built [number] things.', why: 'Shows results.' },
      { original: 'Helped out.', improved: 'Fixed [number] bugs.', why: 'Shows your share.' },
    ],
    suggestedQuestions: ['What first?', 'How?', 'Why?'],
  };
}
