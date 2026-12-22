import type { Type } from '@nestjs/common';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/create-app.js';

export const SECRET = 'test-secret-0123456789';

export const TEST_ENV = {
  NODE_ENV: 'test',
  PROXY_SHARED_SECRET: SECRET,
  WEB_ORIGIN: 'http://localhost:3000',
  AI_STUB: '1',
  AI_STUB_DELAY_MS: '0',
};

export async function startApp(o: { env?: Record<string, string>; controllers?: Type[] } = {}) {
  class TestRoot {}
  const app = await createApp({
    module: TestRoot,
    imports: [AppModule.register(loadConfig({ ...TEST_ENV, ...o.env }))],
    controllers: o.controllers ?? [],
  });
  await app.init();
  return app;
}

/** Collects everything written to stdout and stderr, which is where the logger writes. */
export function captureLogs() {
  const chunks: string[] = [];
  const grab = (chunk: unknown) => {
    chunks.push(String(chunk));
    return true;
  };
  const spies = [
    vi.spyOn(process.stdout, 'write').mockImplementation(grab),
    vi.spyOn(process.stderr, 'write').mockImplementation(grab),
  ];
  return { text: () => chunks.join(''), restore: () => spies.forEach((spy) => spy.mockRestore()) };
}
