import { ProviderIdSchema } from '@cvf/shared';
import type { ProviderSetting } from '../ai/gateway/provider-chain.js';
import { DEFAULT_SETTINGS, modelInUse, type SettingsSource } from '../provider-settings/settings-source.js';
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
          return [{ ...row, provider: provider.data, model: modelInUse(provider.data, row.model) }];
        });
        return settings.length > 0 ? settings : null;
      },
    });
    // Read at start-up, so that there is a stored value to keep if the database fails before the first request.
    void this.read();
  }

  get(): Promise<ProviderSetting[]> {
    return this.read();
  }

  clear(): void {
    this.read.clear();
  }
}
