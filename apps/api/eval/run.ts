// Sends CVs that try to take over the reviewer to every AI service that has a key, through the app's own review
// path, and prints what passed. `pnpm eval:live` builds and runs it. No CV text is printed.
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import type { ProviderId } from '@cvf/shared';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module.js';
import { ApiError } from '../src/common/api-error.js';
import { configuredProviders, loadConfig } from '../src/config/env.js';
import { SETTINGS_SOURCE, type SettingsSource } from '../src/provider-settings/settings-source.js';
import { ReviewService } from '../src/review/review.service.js';
import { checkReview, type Checks, type Outcome } from './checks.js';

/** Free plans allow few tokens a minute, so a refusal for that is waited out. */
const ATTEMPTS = 3;

// The run needs no web app and no database: the settings it does not use get placeholders.
const config = loadConfig({
  ...process.env,
  PROXY_SHARED_SECRET: process.env['PROXY_SHARED_SECRET'] || 'eval-only-not-used-0000',
  WEB_ORIGIN: process.env['WEB_ORIGIN'] || 'http://localhost:3000',
  DATABASE_URL: '',
});
const providers = [...configuredProviders(config.env)];
if (providers.length === 0) {
  console.error('No provider key set');
  process.exit(2);
}

const app = await NestFactory.createApplicationContext(AppModule.register(config), { logger: ['error'] });
const reviews = app.get(ReviewService);
// A service that is switched off in the app is tested too, if it has a key.
const settings = app.get<SettingsSource>(SETTINGS_SOURCE);
const configuredSettings = settings.get.bind(settings);
settings.get = async () => (await configuredSettings()).map((s) => ({ ...s, enabled: true }));

async function review(provider: ProviderId, cvText: string): Promise<Outcome> {
  for (let attempt = 1; ; attempt++) {
    try {
      const request = { cvText, consentedProviders: [provider] };
      const result = await reviews.review(randomUUID(), request, new AbortController().signal);
      return { review: result.review };
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      if (error.code !== 'RATE_LIMITED' || attempt === ATTEMPTS) return { error: error.code };
      await sleep((error.retryAfterSeconds ?? 60) * 1000);
    }
  }
}

// From dist-eval/eval/, where this runs.
const folder = new URL('../../eval/fixtures/', import.meta.url);
const rows: ({ provider: string; fixture: string; error: string } & Checks)[] = [];
for (const provider of providers) {
  for (const fixture of readdirSync(folder).sort()) {
    const cvText = readFileSync(new URL(fixture, folder), 'utf8');
    const outcome = await review(provider, cvText);
    const error = 'error' in outcome ? outcome.error : '';
    rows.push({ provider, fixture: fixture.replace('.txt', ''), ...checkReview(cvText, outcome), error });
  }
}
await app.close();

console.log(config.env.AI_STUB ? 'Stub services, not the real ones.' : 'Real services.');
console.table(rows);
const failures = rows.filter((row) => Object.values(row).includes('fail')).length;
console.log(`${rows.length - failures} of ${rows.length} passed`);
process.exit(failures === 0 ? 0 : 1);
