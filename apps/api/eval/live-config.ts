import { loadConfig, type AppConfig } from '../src/config/env.js';

/** For a run that needs no web app and no database: the settings it does not use get placeholders. */
export const liveConfig = (source: NodeJS.ProcessEnv): AppConfig =>
  loadConfig({
    ...source,
    PROXY_SHARED_SECRET: source['PROXY_SHARED_SECRET'] || 'eval-only-not-used-0000',
    WEB_ORIGIN: source['WEB_ORIGIN'] || 'http://localhost:3000',
    DATABASE_URL: '',
  });
