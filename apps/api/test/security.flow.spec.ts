import { Controller, Get } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import request from 'supertest';
import { THROTTLE } from '../src/security/throttle-limits.js';
import { SECRET, startApp } from './helpers.js';

@Controller('limited')
class LimitedController {
  @Get()
  @Throttle({ default: { limit: 2, ttl: 60_000 } })
  get() {
    return { ok: true };
  }
}

const forbidden = { error: { code: 'FORBIDDEN', message: "This request isn't allowed.", retryable: false } };

describe('shared secret and throttling', () => {
  let app: NestExpressApplication;
  const http = () => request(app.getHttpServer());
  const call = (ip: string, forwarded = '10.0.0.1') =>
    http().get('/limited').set('x-origin-secret', SECRET).set('x-client-ip', ip).set('x-forwarded-for', forwarded);

  beforeAll(async () => {
    app = await startApp({ controllers: [LimitedController] });
  });
  afterAll(() => app.close());

  it('refuses a request without the secret', async () => {
    const res = await http().get('/limited');
    expect(res.status).toBe(403);
    expect(res.body).toEqual(forbidden);
  });

  it('refuses a wrong secret of another length', async () => {
    const res = await http().get('/limited').set('x-origin-secret', 'short');
    expect(res.status).toBe(403);
    expect(res.body).toEqual(forbidden);
  });

  it('refuses a wrong secret of the same length', async () => {
    const res = await http().get('/limited').set('x-origin-secret', SECRET.replace('t', 'x'));
    expect(res.status).toBe(403);
  });

  it('leaves /health open and never throttles it', async () => {
    const server = app.getHttpServer();
    let last = 0;
    for (let i = 0; i < 301; i++) last = (await request(server).get('/health')).status;
    expect(last).toBe(200);
  }, 30_000);

  it('throttles each client ip on its own, whatever x-forwarded-for says', async () => {
    expect((await call('1.1.1.1')).status).toBe(200);
    expect((await call('1.1.1.1')).status).toBe(200);
    const third = await call('1.1.1.1', '10.9.9.9');
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(third.body.error.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(third.body.error.retryAfterSeconds).toBeLessThanOrEqual(60);
    expect((await call('2.2.2.2')).status).toBe(200);
  });

  it('does not let requests without the secret use up a client limit', async () => {
    for (let i = 0; i < 3; i++) await http().get('/limited').set('x-client-ip', '3.3.3.3');
    expect((await call('3.3.3.3')).status).toBe(200);
    expect((await call('3.3.3.3')).status).toBe(200);
  });

  it('pins the limits of each route', () => {
    expect(THROTTLE).toEqual({
      default: { limit: 300, ttl: 3_600_000 },
      cvParse: { limit: 20, ttl: 3_600_000 },
      review: { limit: 10, ttl: 3_600_000 },
      chat: { limit: 60, ttl: 3_600_000 },
      adminLogin: { limit: 5, ttl: 900_000 },
    });
  });
});
