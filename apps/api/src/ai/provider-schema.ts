const text = { type: 'string' } as const;

/** Strict mode: every property required, no others. */
const object = <P extends Record<string, unknown>>(properties: P) => ({
  type: 'object' as const,
  properties,
  required: Object.keys(properties),
  additionalProperties: false as const,
});

const list = <T>(items: T) => ({ type: 'array' as const, items });

/**
 * The review schema sent to the provider. It carries the structure only: Groq does not list length or count
 * keywords as supported, so ReviewSchema (zod) enforces those on every provider's answer.
 */
export const REVIEW_PROVIDER_SCHEMA = object({
  verdict: text,
  strengths: list(object({ title: text, detail: text })),
  fixes: list(object({ title: text, detail: text })),
  rewrites: list(object({ original: text, improved: text, why: text })),
  suggestedQuestions: list(text),
});
