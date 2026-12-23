// Starts the stack in containers, runs the browser tests against it and removes the stack again.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const compose = fileURLToPath(new URL('../deploy/docker-compose.test.yml', import.meta.url));
const playwright = createRequire(import.meta.url).resolve('@playwright/test/cli');
const cwd = fileURLToPath(new URL('.', import.meta.url));

const run = (command, args) => spawnSync(command, args, { cwd, stdio: 'inherit' }).status ?? 1;
const docker = (...args) => run('docker', ['compose', '--file', compose, ...args]);

let status = 1;
try {
  status = docker('up', '--detach', '--build', '--wait');
  if (status === 0) status = run(process.execPath, [playwright, 'test', ...process.argv.slice(2)]);
  if (status !== 0) docker('logs', '--no-color', '--tail', '100');
} finally {
  docker('down', '--volumes');
}
process.exit(status);
