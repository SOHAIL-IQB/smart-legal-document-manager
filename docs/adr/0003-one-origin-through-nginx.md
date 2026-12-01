# ADR 0003: The app and the API on one origin, through nginx

- Status: accepted (2026-11-30; the production front added 2026-12-02)
- Phase: 9 (F12), deployment in Phase 10 (V8)

## Context

The browser app signs in with an `httpOnly` session cookie (ADR 0001). Every request that changes
data must also carry `X-Requested-With: XMLHttpRequest`, the CSRF defence.

Both depend on where the app and the API are served from:
- **On one origin,** the cookie is first-party, `SameSite=Lax` holds, and the custom header needs no
  CORS preflight.
- **On two sites** (the plan's original idea: the frontend on Vercel or Netlify, the API
  elsewhere):
  - the cookie is third-party, which browsers increasingly block;
  - it needs `SameSite=None; Secure`, and so loses Lax's protection against cross-site requests;
  - the API must allow credentialed CORS from the frontend's origin, and preflight every write.

Rate limits (sign-in, demo workspaces) need each visitor's own address. Behind proxies, that
address arrives in `X-Forwarded-For`, which any client can also send.

## Decision

1. **One origin.** nginx (`frontend/Dockerfile`, NGINX's unprivileged image) serves the built app
   and forwards `/api/` to the API on the same origin. The API allows no cross-origin access:
   `CORS_ORIGINS` is empty in both Compose files.
2. **Security headers in two places.**
   - nginx sets them on pages and assets, with a CSP limiting scripts to this origin.
   - The API sets its own, stricter set on API responses.
   - In production, Caddy adds HSTS for the pages.
3. **Each hop trusts forwarded addresses from the one before it only**, by a fixed address on the
   stack's own network:
   - the API trusts nginx (`FORWARDED_ALLOW_IPS`);
   - in production, nginx trusts Caddy (`deploy/nginx-edge/real-ip.conf`, the real_ip module);
   - nginx states the visitor's address instead of extending what the client sent.
4. **In production, Caddy terminates TLS in front of nginx** (`docker-compose.prod.yml`): automatic
   certificates, HTTP/2 and HTTP/3. It is the only service with published ports.

## Alternatives considered

- **The frontend and the API on separate sites.** Rejected for the cookie and CSRF reasons above,
  with more moving parts (CORS, preflights, two deployments) and no gain for one product.
- **FastAPI serving the built files.** One process fewer, but static files, caching headers,
  compression and the page CSP would go through Python, and a TLS front would still be needed. nginx
  does these as standard (decided with the owner in the Phase 9 spec).
- **Caddy alone, without nginx.** Possible, but the dev stack's nginx already carries the CSP,
  caching and body limits, which CI's end-to-end suite tests. Keeping nginx in both stacks means
  production runs what CI checked. Caddy adds only TLS, HSTS and the outer address.
- **Bearer tokens in browser storage instead of a cookie.** Rejected in ADR 0001: any XSS could
  read them.

## Consequences

- **Two Compose files.** `docker-compose.yml` (development, loopback-only ports, no TLS) and
  `docker-compose.prod.yml` (Caddy in front).
- **nginx must compress proxied requests** (`gzip_proxied any`). Caddy adds `Via`, which otherwise
  turns gzip off; pages then weighed twice as much (LOG 047).
- **The fixed addresses are configuration.** If the network range clashes with a host's, the
  subnet and both trusted addresses change together.
- **Rate limits are kept in memory, per process,** so the API runs as one process (ADR 0001).
