import { createHmac, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';

export interface Secrets {
  envelopeId: string;
  canary: string;
}

/**
 * The envelope id and the canary are derived from a random value that only this process knows, so a CV author
 * can't guess them. They stay the same for every turn about one CV: a new value per request would change the
 * start of the prompt and defeat prompt caching.
 */
@Injectable()
export class PromptSecrets {
  private readonly processKey = randomBytes(32);

  forCv(cvText: string): Secrets {
    const hex = createHmac('sha256', this.processKey).update(cvText).digest('hex');
    return { envelopeId: hex.slice(0, 12), canary: `ref-${hex.slice(12, 36)}` };
  }
}
