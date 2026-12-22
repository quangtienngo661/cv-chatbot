import { ReviewSchema, type Review } from '@cvf/shared';

export type ParsedReview = { ok: true; review: Review } | { ok: false; reason: string };

/**
 * Reads the review out of a model reply. A code fence or a sentence around the JSON is accepted.
 * The reason goes into the repair prompt, so it names fields and rules and never quotes the reply.
 */
export function parseReview(text: string): ParsedReview {
  const start = text.indexOf('{');
  const stop = text.lastIndexOf('}');
  if (start === -1 || stop < start) return { ok: false, reason: 'no JSON object' };

  let value: unknown;
  try {
    value = JSON.parse(text.slice(start, stop + 1));
  } catch {
    return { ok: false, reason: 'not valid JSON' };
  }

  const result = ReviewSchema.safeParse(value);
  if (result.success) return { ok: true, review: result.data };
  const reason = result.error.issues
    // zod names unknown keys in its message, and a key is text the model wrote.
    .map((i) => `${i.path.join('.') || 'object'}: ${i.code === 'unrecognized_keys' ? 'has unknown keys' : i.message}`)
    .join('; ');
  return { ok: false, reason };
}
