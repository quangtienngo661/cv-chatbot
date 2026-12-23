import type { ProviderId } from '@cvf/shared';
import { Injectable } from '@nestjs/common';
import type { Block } from './policy.js';

/** In memory: correct for the single API instance. */
@Injectable()
export class Cooldowns {
  private readonly blocks = new Map<ProviderId, Block>();

  set(id: ProviderId, block: Block): void {
    // A request that was already under way must not shorten a longer block.
    const current = this.blocks.get(id);
    if (!current || block.until > current.until) this.blocks.set(id, block);
  }

  get(id: ProviderId, now: number): Block | null {
    const block = this.blocks.get(id);
    return block && block.until > now ? block : null;
  }
}
