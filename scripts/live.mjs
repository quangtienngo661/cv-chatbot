// Builds an API script and runs it against the real services. Like dev.mjs, it reads the env file when there is one;
// in CI the keys come from the environment.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const api = fileURLToPath(new URL('../apps/api', import.meta.url));
const envFile = fileURLToPath(new URL('../.env', import.meta.url));

/** `script` is the built file, relative to apps/api/dist-eval. */
export function runLive(script, args = []) {
  // Does not replace variables that are already set in the shell.
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const build = spawnSync('pnpm build:shared && pnpm --filter @cvf/api build:eval', {
    cwd: root,
    stdio: 'inherit',
    shell: true,
  });
  if (build.status !== 0) process.exit(build.status ?? 1);

  // Run directly, so that the exit code of the script is the exit code of this one.
  const run = spawnSync(process.execPath, [`dist-eval/${script}`, ...args], { cwd: api, stdio: 'inherit' });
  process.exit(run.status ?? 1);
}
