// @vitest-environment node
import { NextRequest } from 'next/server';
import { config, proxy } from './proxy';

/** The headers the rewritten request will carry, as Next.js encodes them on the response. */
const forwarded = (response: Response, name: string) => response.headers.get(`x-middleware-request-${name}`);
const get = (path: string, headers: Record<string, string> = {}) =>
  proxy(new NextRequest(`https://web.example${path}`, { headers }));

describe('proxy', () => {
  beforeEach(() => {
    vi.stubEnv('API_ORIGIN', 'https://api.example');
    vi.stubEnv('PROXY_SHARED_SECRET', 'the-real-secret');
  });
  afterEach(() => void vi.unstubAllEnvs());

  it('forwards /api/* to the API without the prefix', () => {
    const response = get('/api/config/public?x=1');
    expect(response.headers.get('x-middleware-rewrite')).toBe('https://api.example/config/public?x=1');
    expect(response.headers.get('x-vercel-enable-rewrite-caching')).toBe('0');
  });

  it('overwrites the secret and the client address a visitor supplies', () => {
    const spoofed = { 'x-origin-secret': 'guess', 'x-client-ip': '1.1.1.1' };
    const local = get('/api/review', spoofed);
    expect(forwarded(local, 'x-origin-secret')).toBe('the-real-secret');
    expect(forwarded(local, 'x-client-ip')).toBe('local');
    const behindVercel = get('/api/review', { ...spoofed, 'x-real-ip': '203.0.113.7' });
    expect(forwarded(behindVercel, 'x-client-ip')).toBe('203.0.113.7');
  });

  it.each(['/api//evil.example/steal', '/api/\\\\evil.example/steal'])(
    'never sends %s, and the secret with it, to another host',
    (path) => {
      const target = new URL(get(path).headers.get('x-middleware-rewrite')!);
      expect(target.host).toBe('api.example');
    },
  );

  it('gives every page its own nonce and no inline scripts', () => {
    const [a, b] = [get('/'), get('/')].map((r) => r.headers.get('content-security-policy')!);
    const nonce = (csp: string) => /'nonce-([^']+)'/.exec(csp)![1];
    expect(nonce(a!)).not.toBe(nonce(b!));
    const scripts = a!.split('; ').find((d) => d.startsWith('script-src '))!;
    expect(scripts).toBe(`script-src 'self' 'nonce-${nonce(a!)}' 'strict-dynamic'`);
    for (const directive of [
      "default-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
    ]) {
      expect(a!.split('; ')).toContain(directive);
    }
  });

  it('hands the policy to the page render, so that Next.js can add the nonce to its scripts', () => {
    const response = get('/');
    expect(forwarded(response, 'content-security-policy')).toBe(response.headers.get('content-security-policy'));
  });

  it('allows eval in development only', () => {
    vi.stubEnv('NODE_ENV', 'development');
    expect(get('/').headers.get('content-security-policy')).toContain("'strict-dynamic' 'unsafe-eval'");
  });

  it('skips the static files', () => {
    expect(config.matcher).toBe('/((?!_next/static|_next/image|favicon.ico).*)');
  });
});
