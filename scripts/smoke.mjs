// `pnpm smoke:providers`: the provider smoke tests of spec §17. Parts can be named: errors, cloudflare, groq, estimate.
import { runLive } from './live.mjs';

runLive('smoke/providers.js', process.argv.slice(2));
