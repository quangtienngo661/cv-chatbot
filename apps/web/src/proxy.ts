import { NextResponse, type NextRequest } from 'next/server';

export const config = { matcher: '/((?!_next/static|_next/image|favicon.ico).*)' };

export function proxy(request: NextRequest): NextResponse {
  return request.nextUrl.pathname.startsWith('/api/') ? forwardToApi(request) : pageWithPolicy(request);
}

/**
 * Sends /api/* to the API. The secret never reaches the browser. The API's address does under `next start`, in the
 * x-middleware-rewrite response header that Next needs; the secret is what protects the API.
 */
function forwardToApi(request: NextRequest): NextResponse {
  const target = new URL(process.env.API_ORIGIN!);
  // Set the path, never resolve it: '//another.host' would become the destination, and receive the secret.
  target.pathname = request.nextUrl.pathname.slice('/api'.length);
  target.search = request.nextUrl.search;

  const headers = new Headers(request.headers);
  // Both are overwritten, so a visitor can't choose them.
  headers.set('x-origin-secret', process.env.PROXY_SHARED_SECRET ?? '');
  headers.set('x-client-ip', request.headers.get('x-real-ip') ?? 'local');

  const response = NextResponse.rewrite(target, { request: { headers } });
  response.headers.set('x-vercel-enable-rewrite-caching', '0');
  return response;
}

function pageWithPolicy(request: NextRequest): NextResponse {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  // React needs eval for its error overlay, in development only.
  const evalInDev = process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : '';
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${evalInDev}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

  // Next.js reads the nonce from the policy on the request and puts it on its own scripts.
  const headers = new Headers(request.headers);
  headers.set('content-security-policy', policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('content-security-policy', policy);
  return response;
}
