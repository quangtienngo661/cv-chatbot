import { Body, Controller, Get, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { z } from 'zod';
import { ApiError } from '../src/common/api-error.js';
import { ZodBodyPipe } from '../src/common/zod-body.pipe.js';
import { captureLogs, SECRET, startApp } from './helpers.js';

@Controller('probe')
class ProbeController {
  @Post('rate')
  rate(): never {
    throw new ApiError('RATE_LIMITED', 12);
  }

  @Get('boom')
  boom(): never {
    throw new Error('secret detail');
  }

  @Post('echo')
  echo(@Body(new ZodBodyPipe(z.object({ name: z.string() }))) body: { name: string }) {
    return body;
  }
}

const invalid = {
  error: {
    code: 'VALIDATION_FAILED',
    message: "Something in the request isn't valid. Start over and try again.",
    retryable: false,
  },
};

describe('error format', () => {
  let app: NestExpressApplication;
  const http = () => request.agent(app.getHttpServer()).set('x-origin-secret', SECRET);

  beforeAll(async () => {
    app = await startApp({ controllers: [ProbeController] });
  });
  afterAll(() => app.close());

  it('turns an ApiError into its status and body', async () => {
    const res = await http().post('/probe/rate');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      error: {
        code: 'RATE_LIMITED',
        message: 'The AI services are busy. Try again shortly.',
        retryable: true,
        retryAfterSeconds: 12,
      },
    });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('hides the details of an unknown error from the client and the log', async () => {
    const logs = captureLogs();
    const res = await http().get('/probe/boom');
    logs.restore();
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side.', retryable: false },
    });
    expect(logs.text()).toContain('"error":"Error"');
    expect(logs.text()).not.toContain('secret detail');
  });

  it('rejects a body that fails its schema', async () => {
    const res = await http().post('/probe/echo').send({ name: 1 });
    expect(res.status).toBe(400);
    expect(res.body).toEqual(invalid);
    expect((await http().post('/probe/echo').send({ name: 'a' })).body).toEqual({ name: 'a' });
  });

  it('rejects malformed JSON without echoing it', async () => {
    const res = await http().post('/probe/echo').set('content-type', 'application/json').send('{"name": MARKER');
    expect(res.status).toBe(400);
    expect(res.body).toEqual(invalid);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('rejects a JSON body over 512 kB', async () => {
    const res = await http()
      .post('/probe/echo')
      .send({ name: 'x'.repeat(600 * 1024) });
    expect(res.status).toBe(400);
    expect(res.body).toEqual(invalid);
  });

  it('accepts a JSON body of 400 kB', async () => {
    const res = await http()
      .post('/probe/echo')
      .send({ name: 'x'.repeat(400 * 1024) });
    expect(res.status).toBe(201);
  });

  it('answers an unknown route with NOT_FOUND', async () => {
    const res = await http().get('/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: { code: 'NOT_FOUND', message: "This address doesn't exist.", retryable: false },
    });
  });

  it('reports health and sets the security headers', async () => {
    const res = await http().get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', db: 'disabled' });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers).not.toHaveProperty('x-powered-by');
  });
});
