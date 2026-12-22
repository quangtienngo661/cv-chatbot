// Starts shared, API and web for local development: `pnpm dev`.
// This is the one place that reads the env file; the apps themselves read only process.env.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const envFile = fileURLToPath(new URL('../.env', import.meta.url));

// Does not replace variables that are already set in the shell.
if (existsSync(envFile)) process.loadEnvFile(envFile);

const fill = (name, value) => {
  if (!process.env[name]) process.env[name] = value;
};

// `pnpm dev` runs the web app and the API on this machine, so the addresses are always local.
process.env.WEB_ORIGIN = 'http://localhost:3000';
process.env.API_ORIGIN = 'http://localhost:3001';
fill('PROXY_SHARED_SECRET', 'dev-only-secret-0000');

// Without any provider key the API runs on the stub provider.
const keys = ['GROQ_API_KEY', 'CLOUDFLARE_API_TOKEN', 'GEMINI_API_KEY'];
if (!keys.some((name) => process.env[name])) fill('AI_STUB', '1');

const options = { cwd: root, stdio: 'inherit', shell: true };
const build = spawnSync('pnpm build:shared', options);
if (build.status !== 0) process.exit(build.status ?? 1);

spawn('pnpm -r --parallel dev', options).on('exit', (code) => process.exit(code ?? 0));
