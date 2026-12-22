export type EnvelopeTag = 'cv_document' | 'prior_review' | 'conversation';

export function wrap(tag: EnvelopeTag, id: string, text: string): string {
  return `<${tag} id="${id}">\n${text}\n</${tag}>`;
}

const ENVELOPE_TAG = /<\s*\/?\s*(?:cv_document|prior_review|conversation)\b[^<>]*>/gi;

/**
 * Data must not be able to close its envelope or open another one. The match is replaced, not removed,
 * so that the pieces around it can't join into a new tag.
 */
export function neutralise(text: string): string {
  return text.replace(ENVELOPE_TAG, '[removed tag]');
}
