# Fallbacks for the smoke tests

Ready to apply if a check in spec §17 fails. Neither has been run yet.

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
