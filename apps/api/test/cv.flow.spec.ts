import { ParseResponseSchema } from '@cvf/shared';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { makePdf } from './fixtures/pdf.js';
import { captureLogs, SECRET, startApp } from './helpers.js';

const MB = 1024 * 1024;

describe('POST /cv/parse', () => {
  let app: NestExpressApplication;
  const post = (ip = '10.0.0.1') =>
    request(app.getHttpServer()).post('/cv/parse').set('x-origin-secret', SECRET).set('x-client-ip', ip);
  const upload = (file: Buffer, field = 'file') => post().attach(field, file, 'cv.pdf');

  beforeAll(async () => {
    app = await startApp();
  });
  afterAll(() => app.close());

  it('returns the text of an uploaded PDF without logging it', async () => {
    const logs = captureLogs();
    const res = await upload(await makePdf({ text: `ZEBRAMARKER ${'word '.repeat(60)}` }));
    logs.restore();
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(ParseResponseSchema.parse(res.body).text).toContain('ZEBRAMARKER');
    expect(logs.text()).not.toContain('ZEBRAMARKER');
  });

  it('accepts exactly 4 MB and rejects one byte more', async () => {
    const exact = await upload(Buffer.alloc(4 * MB));
    expect([exact.status, exact.body.error.code]).toEqual([415, 'CV_NOT_PDF']);
    const over = await upload(Buffer.alloc(4 * MB + 1));
    expect([over.status, over.body.error.code]).toEqual([413, 'CV_TOO_LARGE']);
  });

  it('rejects 5 MB while it is still arriving', async () => {
    const res = await upload(Buffer.alloc(5 * MB));
    expect([res.status, res.body.error.code]).toEqual([413, 'CV_TOO_LARGE']);
  });

  it('needs exactly one file in the field "file"', async () => {
    for (const res of [await post(), await upload(Buffer.from('x'), 'cv'), await post().send({ file: 'x' })]) {
      expect([res.status, res.body.error.code]).toEqual([400, 'VALIDATION_FAILED']);
    }
  });

  it('allows 20 uploads an hour from one address', async () => {
    for (let i = 0; i < 20; i++) expect((await post('10.0.0.2')).status).toBe(400);
    const next = await post('10.0.0.2');
    expect([next.status, next.body.error.code]).toEqual([429, 'TOO_MANY_REQUESTS']);
  });
});
