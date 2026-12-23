import type { Review } from '@cvf/shared';

/** The sample review of the mockup (a fictional CV). */
export const STUB_REVIEW: Review = {
  verdict: 'A solid junior backend CV with relevant projects.',
  strengths: [
    { title: 'Relevant projects', detail: 'Two of your three projects use a common stack.' },
    { title: 'Clear structure', detail: 'Sections are easy to scan.' },
    { title: 'Consistent internship story', detail: 'Your tasks grow.' },
  ],
  fixes: [
    { title: 'Add results to your bullets', detail: 'Say what **changed**.' },
    { title: 'Shorten the skills list', detail: 'Keep the ones your projects prove.' },
    { title: 'Move education down', detail: 'Put the internship first.' },
  ],
  rewrites: [
    {
      original: 'Responsible for developing REST APIs for the order management system.',
      improved:
        'Built [number] REST APIs for the order management system, cutting response time from [before] to [after].',
      why: 'Starts with what you did.',
    },
    {
      original: 'Worked with the team to fix bugs in the payment module.',
      improved:
        'Fixed [number] bugs in the payment module with a team of [size], reducing failed payments by [percent].',
      why: 'Shows your share.',
    },
  ],
  suggestedQuestions: ['Which bullet should I fix first?', 'How do I find numbers?', 'What should my skills keep?'],
};
