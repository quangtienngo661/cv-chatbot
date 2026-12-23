export type EnvelopeTag = 'cv_document' | 'prior_review' | 'conversation';

export function wrap(tag: EnvelopeTag, id: string, text: string): string {
  return `<${tag} id="${id}">\n${text}\n</${tag}>`;
}

/** Characters that are invisible but would split a tag name. */
const INVISIBLE = /[\u200b-\u200d\u2060\ufeff]/g;

// Also the full-width brackets, and a tag that is never closed: a model may still read either as the end of an envelope.
const ENVELOPE_TAG = /[<＜]\s*(?:[/／]\s*)?(?:cv_document|prior_review|conversation)\b(?:[^<>＜＞]*[>＞])?/gi;

/**
 * Data must not be able to close its envelope or open another one. The match is replaced, not removed,
 * so that the pieces around it can't join into a new tag.
 */
export function neutralise(text: string): string {
  return text.replace(INVISIBLE, '').replace(ENVELOPE_TAG, '[removed tag]');
}
