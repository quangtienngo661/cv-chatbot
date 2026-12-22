import { ProviderIdSchema } from '@cvf/shared';
import type { ProviderSetting } from '../ai/gateway/provider-chain.js';
import { DEFAULT_SETTINGS, MODEL_ALLOWLIST, type SettingsSource } from '../provider-settings/settings-source.js';
import { cachedRead } from './cached-read.js';
import type { PrismaService } from './prisma.service.js';

export class PrismaSettingsSource implements SettingsSource {
  private readonly read: (() => Promise<ProviderSetting[]>) & { clear(): void };

  constructor(db: PrismaService) {
    this.read = cachedRead({
      source: 'provider_settings',
      fallback: DEFAULT_SETTINGS,
      load: async () => {
        const rows = await db.providerSetting.findMany({
          orderBy: { priority: 'asc' },
          select: { provider: true, enabled: true, priority: true, model: true },
        });
        const settings = rows.flatMap((row) => {
          const provider = ProviderIdSchema.safeParse(row.provider);
          if (!provider.success) return [];
          // A model removed from the code must not be sent to the provider.
          const model = MODEL_ALLOWLIST[provider.data].includes(row.model)
            ? row.model
            : MODEL_ALLOWLIST[provider.data][0]!;
          return [{ ...row, provider: provider.data, model }];
        });
        return settings.length > 0 ? settings : null;
      },
    });
  }

  get(): Promise<ProviderSetting[]> {
    return this.read();
  }

  clear(): void {
    this.read.clear();
  }
}
