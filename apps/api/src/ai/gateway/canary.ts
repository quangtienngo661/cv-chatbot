/**
 * Watches a stream for the canary. The last canary.length - 1 characters are held back until more text
 * arrives, so not even the start of a canary split across chunks reaches the client.
 */
export class CanaryHoldback {
  private held = '';
  private hit = false;

  constructor(private readonly canary: string) {}

  push(text: string): { safe: string; hit: boolean } {
    if (this.hit) return { safe: '', hit: true };
    this.held += text;
    if (this.held.includes(this.canary)) {
      this.hit = true;
      this.held = '';
      return { safe: '', hit: true };
    }
    const release = Math.max(0, this.held.length - (this.canary.length - 1));
    const safe = this.held.slice(0, release);
    this.held = this.held.slice(release);
    return { safe, hit: false };
  }

  /** The held-back rest, once the stream has ended well. */
  flush(): string {
    const rest = this.held;
    this.held = '';
    return rest;
  }
}
