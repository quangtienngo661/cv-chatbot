import type { ProviderId } from '@cvf/shared';
import { nextUtcMidnight } from './policy.js';

/** Our own count of requests per provider and UTC day, so that we stop before the provider's daily cap. */
export class DailyBudget {
  private readonly used = new Map<ProviderId, number>();
  private resetsAt = 0;

  /** null = unlimited. */
  constructor(private readonly limits: Record<ProviderId, number | null>) {}

  tryConsume(id: ProviderId, now: number): boolean {
    if (this.remaining(id, now) <= 0) return false;
    this.used.set(id, (this.used.get(id) ?? 0) + 1);
    return true;
  }

  remaining(id: ProviderId, now: number): number {
    if (now >= this.resetsAt) {
      this.used.clear();
      this.resetsAt = nextUtcMidnight(now);
    }
    const limit = this.limits[id];
    return limit === null ? Infinity : limit - (this.used.get(id) ?? 0);
  }
}
