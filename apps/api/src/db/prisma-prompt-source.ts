import type { PromptKind } from '../prompts/assemble.js';
import { DEFAULT_PROMPTS, type PromptSource } from '../prompts/prompt-source.js';
import { cachedRead } from './cached-read.js';
import type { PrismaService } from './prisma.service.js';

type Prompt = { id: string | null; body: string };

export class PrismaPromptSource implements PromptSource {
  private readonly read: Record<PromptKind, (() => Promise<Prompt>) & { clear(): void }>;

  constructor(db: PrismaService) {
    const reader = (kind: PromptKind) =>
      cachedRead<Prompt>({
        source: `prompt_${kind}`,
        fallback: { id: null, body: DEFAULT_PROMPTS[kind] },
        load: () => db.promptVersion.findFirst({ where: { kind, isActive: true }, select: { id: true, body: true } }),
      });
    this.read = { review: reader('review'), chat: reader('chat') };
    // Read at start-up, so that there is a stored value to keep if the database fails before the first request.
    void this.read.review();
    void this.read.chat();
  }

  getActive(kind: PromptKind): Promise<Prompt> {
    return this.read[kind]();
  }

  clear(): void {
    this.read.review.clear();
    this.read.chat.clear();
  }
}
