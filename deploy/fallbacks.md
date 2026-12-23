# Fallbacks for the smoke tests

Ready to apply if a check in spec §17 fails. None of them has run on Vercel or on the server.

## S1: the Vercel proxy does not work (streaming, cookie, upload size, visitor address or abort)

Use Vercel's own routing instead of `proxy.ts` for `/api/*`.

1. Add `routes` to `apps/web/vercel.json`, keeping its `buildCommand`, and set `API_ORIGIN` and `PROXY_SHARED_SECRET` in
   the Vercel project:

   ```json
   {
     "$schema": "https://openapi.vercel.sh/vercel.json",
     "buildCommand": "pnpm --filter \"@cvf/web...\" build",
     "routes": [
       {
         "src": "/api/(.*)",
         "dest": "$API_ORIGIN/$1",
         "env": ["API_ORIGIN"],
         "transforms": [
           {
             "type": "request.headers",
             "op": "set",
             "target": { "key": "x-origin-secret" },
             "args": "$PROXY_SHARED_SECRET",
             "env": ["PROXY_SHARED_SECRET"]
           },
           { "type": "request.headers", "op": "delete", "target": { "key": "x-client-ip" } }
         ]
       }
     ]
   }
   ```

2. In `apps/web/src/proxy.ts`, remove `forwardToApi` and the `/api/` branch, and add `api/` to the exclusions in
   `config.matcher`.
3. The visitor's address now arrives in `x-real-ip`, which Vercel sets itself. A route transform cannot copy it into
   `x-client-ip`, so change `apps/api/src/security/client-throttler.guard.ts` to read `x-real-ip`.
4. Keep the `delete` transform: without it a visitor could send their own `x-client-ip`.

A variable that is missing in Vercel stays as the literal text `$NAME`, and the API then answers 403.

### S1, second fallback: the routes fail too

Forward `/api/*` with a route handler, so that it runs as a Vercel Function (request body limit 4.5 MB; uploads stop at
4 MB). It passed `pnpm test:e2e` in containers. A 4 MB upload through it has not been tried.

1. Undo the first fallback: remove `routes` from `apps/web/vercel.json`, and read `x-client-ip` in the guard again.
2. Create `apps/web/src/app/api/[...path]/route.ts`:

   ```ts
   import type { NextRequest } from 'next/server';

   export const dynamic = 'force-dynamic';

   /** Headers that belong to one connection. fetch refuses most of them. */
   const CONNECTION_HEADERS = ['connection', 'expect', 'host', 'keep-alive', 'transfer-encoding', 'upgrade'];

   async function forward(request: NextRequest): Promise<Response> {
     const target = new URL(process.env.API_ORIGIN!);
     // Set the path, never resolve it: '//another.host' would become the destination, and receive the secret.
     target.pathname = request.nextUrl.pathname.slice('/api'.length);
     target.search = request.nextUrl.search;

     const headers = new Headers(request.headers);
     for (const name of CONNECTION_HEADERS) headers.delete(name);
     // Both are overwritten, so a visitor can't choose them.
     headers.set('x-origin-secret', process.env.PROXY_SHARED_SECRET ?? '');
     headers.set('x-client-ip', request.headers.get('x-real-ip') ?? 'local');
     // fetch would decode an encoded answer and keep the header that says it is still encoded.
     headers.set('accept-encoding', 'identity');

     const upstream = await fetch(target, {
       method: request.method,
       headers,
       body: request.body,
       // Required to send a body that is still arriving.
       duplex: 'half',
       redirect: 'manual',
       // The visitor leaving ends this call, and with it the call to the AI service.
       signal: request.signal,
       cache: 'no-store',
     } as RequestInit);
     return new Response(upstream.body, { status: upstream.status, headers: upstream.headers });
   }

   export { forward as GET, forward as POST, forward as PUT };
   ```

3. In `apps/web/src/proxy.ts`, remove `forwardToApi` and the `/api/` branch, and add `api/` to the exclusions in
   `config.matcher`.

## S6: Caddy cannot get a certificate

Serve plain HTTP and close the admin paths to the internet. Passwords must not travel unencrypted.

1. Replace `deploy/Caddyfile` with:

   ```caddyfile
   :80 {
   	@admin path /admin /admin/*
   	respond @admin 403
   	reverse_proxy api:3001
   }
   ```

2. Set `API_ORIGIN` in Vercel to `http://<server address>`, and `API_HOSTNAME=unused` on the server.
3. Reach the admin paths through an SSH tunnel, then use `http://127.0.0.1:3001`:

   ```bash
   ssh -N -L 3001:127.0.0.1:3001 ubuntu@<server address>
   ```

4. Record in the README that visitor traffic between Vercel and the server is not encrypted.
