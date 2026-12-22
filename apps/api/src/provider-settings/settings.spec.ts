import { ProviderIdSchema } from '@cvf/shared';
import { CodeSettingsSource, DEFAULT_SETTINGS, MODEL_ALLOWLIST } from './settings-source.js';

describe('default settings', () => {
  it('has Groq first, Cloudflare second and Gemini off', async () => {
    expect(await new CodeSettingsSource().get()).toEqual([
      { provider: 'groq', enabled: true, priority: 1, model: 'openai/gpt-oss-120b' },
      { provider: 'cloudflare', enabled: true, priority: 2, model: '@cf/openai/gpt-oss-120b' },
      { provider: 'gemini', enabled: false, priority: 3, model: 'gemini-3.8-flash' },
    ]);
  });

  it('uses only models from the allowlist', () => {
    expect(DEFAULT_SETTINGS.map((s) => s.provider)).toEqual(ProviderIdSchema.options);
    for (const s of DEFAULT_SETTINGS) expect(MODEL_ALLOWLIST[s.provider]).toContain(s.model);
  });
});
