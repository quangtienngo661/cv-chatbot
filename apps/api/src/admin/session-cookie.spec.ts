import { signSession, verifySession } from './session-cookie.js';

const secret = 'session-secret-0123456789';
const now = 1_800_000_000_000;
const cookie = signSession({ sub: 'admin@example.com', exp: now + 1000 }, secret);
const [payload, signature] = cookie.split('.') as [string, string];
const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('the admin session cookie', () => {
  it('is the payload in base64url and its HMAC', () => {
    expect(JSON.parse(Buffer.from(payload, 'base64url').toString())).toEqual({
      sub: 'admin@example.com',
      exp: now + 1000,
    });
    expect(signature).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('is accepted until it expires', () => {
    expect(verifySession(cookie, secret, now + 999)).toEqual({ sub: 'admin@example.com' });
    expect(verifySession(cookie, secret, now + 1000)).toBeNull();
  });

  it.each([
    ['a changed payload', `${encode({ sub: 'other@example.com', exp: now + 1000 })}.${signature}`],
    ['a later expiry', `${encode({ sub: 'admin@example.com', exp: now + 9_999_999 })}.${signature}`],
    ['a changed signature', `${payload}.${signature.startsWith('A') ? 'B' : 'A'}${signature.slice(1)}`],
    ['a shorter signature', `${payload}.${signature.slice(1)}`],
    ['no signature', payload],
    ['nothing', ''],
    ['an extra part', `${cookie}.x`],
  ])('is refused with %s', (_, forged) => {
    expect(verifySession(forged, secret, now)).toBeNull();
  });

  it('is refused when it was signed with another secret', () => {
    expect(verifySession(cookie, `${secret}!`, now)).toBeNull();
  });
});
