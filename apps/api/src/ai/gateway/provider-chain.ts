import type { ProviderId } from '@cvf/shared';

export interface ProviderSetting {
  provider: ProviderId;
  enabled: boolean;
  priority: number;
  model: string;
}

/** The providers to try, in order: enabled, configured, and named in the notice this user saw. */
export function selectChain(i: {
  settings: ProviderSetting[];
  configured: ReadonlySet<ProviderId>;
  consented: ProviderId[];
}): ProviderSetting[] {
  return i.settings
    .filter((s) => s.enabled && i.configured.has(s.provider) && i.consented.includes(s.provider))
    .sort((a, b) => a.priority - b.priority);
}
