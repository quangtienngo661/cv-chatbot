import { Cooldowns } from './cooldowns.js';
import { DailyBudget } from './daily-budget.js';
import { selectChain, type ProviderSetting } from './provider-chain.js';

const DAY_1 = Date.parse('2026-12-24T23:59:59Z');
const DAY_2 = Date.parse('2026-12-25T00:00:00Z');

describe('Cooldowns', () => {
  it('blocks until the time has passed', () => {
    const cooldowns = new Cooldowns();
    cooldowns.set('groq', { reason: 'rate_limit', until: 1000 });
    expect(cooldowns.get('groq', 999)).toEqual({ reason: 'rate_limit', until: 1000 });
    expect(cooldowns.get('groq', 1000)).toBeNull();
    expect(cooldowns.get('cloudflare', 0)).toBeNull();
  });

  it('does not let a short block replace a longer one', () => {
    const cooldowns = new Cooldowns();
    cooldowns.set('groq', { reason: 'quota', until: 5000 });
    cooldowns.set('groq', { reason: 'rate_limit', until: 1000 });
    expect(cooldowns.get('groq', 2000)).toEqual({ reason: 'quota', until: 5000 });
  });
});

describe('DailyBudget', () => {
  const budget = () => new DailyBudget({ groq: 2, cloudflare: null, gemini: 1 });

  it('counts down and starts again at midnight UTC', () => {
    const b = budget();
    expect([b.tryConsume('groq', DAY_1), b.tryConsume('groq', DAY_1), b.tryConsume('groq', DAY_1)]).toEqual([
      true,
      true,
      false,
    ]);
    expect(b.remaining('groq', DAY_1)).toBe(0);
    expect(b.remaining('groq', DAY_2)).toBe(2);
    expect(b.tryConsume('groq', DAY_2)).toBe(true);
    expect(b.remaining('groq', DAY_2)).toBe(1);
  });

  it('never runs out without a limit', () => {
    const b = budget();
    for (let i = 0; i < 100; i++) expect(b.tryConsume('cloudflare', DAY_1)).toBe(true);
    expect(b.remaining('cloudflare', DAY_1)).toBe(Infinity);
  });
});

describe('selectChain', () => {
  const setting = (provider: ProviderSetting['provider'], priority: number, enabled = true): ProviderSetting => ({
    provider,
    priority,
    enabled,
    model: `${provider}-model`,
  });
  const settings = [setting('gemini', 3), setting('cloudflare', 2), setting('groq', 1)];
  const chain = (o: Partial<Parameters<typeof selectChain>[0]> = {}) =>
    selectChain({
      settings,
      configured: new Set(['groq', 'cloudflare', 'gemini']),
      consented: ['cloudflare', 'groq'],
      ...o,
    }).map((s) => s.provider);

  it('orders the consented providers by priority', () => {
    expect(chain()).toEqual(['groq', 'cloudflare']);
    expect(chain({ consented: ['gemini', 'cloudflare', 'groq'] })).toEqual(['groq', 'cloudflare', 'gemini']);
  });

  it('drops disabled, unconfigured and non-consented providers', () => {
    expect(chain({ settings: [setting('groq', 1, false), setting('cloudflare', 2)] })).toEqual(['cloudflare']);
    expect(chain({ configured: new Set(['cloudflare']) })).toEqual(['cloudflare']);
    expect(chain({ consented: ['groq'] })).toEqual(['groq']);
    expect(chain({ consented: [] })).toEqual([]);
  });
});
