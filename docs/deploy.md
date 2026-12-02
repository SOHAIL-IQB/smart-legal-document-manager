# Deploying Inkstep

One Docker host behind HTTPS, with `docker-compose.prod.yml`. The development stack
(`docker-compose.yml`) is not for the internet: it signs sessions with a per-install key but runs
in development mode, without TLS.

```
Browser ──HTTPS (HTTP/2, HTTP/3)──▶ Caddy ──▶ nginx ──/api──▶ API ──▶ Postgres
                                    TLS       the app          FastAPI
                                    HSTS      + /api proxy
```

- **One origin.** The app and the API share one origin, which the session cookie and the CSRF
  header require. Don't host the frontend on a separate site
  ([ADR 0003](adr/0003-one-origin-through-nginx.md)).
- **Only Caddy is published.** It gets and renews the certificate itself.
- **Forwarded addresses are trusted one hop at a time.** nginx accepts a visitor's address only
  from Caddy, and the API only from nginx, each by a fixed address on the stack's own network. The
  rate limits then see each visitor, not the proxy.
- **The API is a plain database role.** It owns its database, so it can run its own migrations, but
  it is not a superuser.

## What you need

- A host with Docker Engine and Compose v2, about 6 GB of memory (see "Memory" below), and ports 80
  and 443 open to the internet.
- A DNS name pointing at the host (an `A` or `AAAA` record), for the certificate.

## First start

```bash
git clone https://github.com/SOHAIL-IQB/smart-legal-document-manager.git
cd smart-legal-document-manager
cp deploy/.env.example deploy/.env
```

In `deploy/.env`, set `SITE_ADDRESS` to your DNS name. Then set `SECRET_KEY`,
`POSTGRES_PASSWORD` and `APP_DB_PASSWORD` to separate random values, for example from
`openssl rand -base64 48`. The file stays on the host. It is ignored by git: never commit it.

```bash
docker compose -f docker-compose.prod.yml --env-file deploy/.env up --build -d
```

Compose refuses to start if a required value is missing, and the API refuses a weak `SECRET_KEY`.
The API applies its migrations on every start.

## Check it

```bash
curl -s https://YOUR.NAME/api/health/ready                                  # {"status":"ok","database":"ok"}
curl -sI https://YOUR.NAME/ | grep -iE "^HTTP|strict-transport|content-security"
curl -s -o /dev/null -w "%{http_code}\n" https://YOUR.NAME/api/docs        # 404: no docs page in production
docker compose -f docker-compose.prod.yml --env-file deploy/.env ps        # only caddy has published ports
```

After signing in, the `sldm_session` cookie is `Secure`, `HttpOnly` and `SameSite=Lax`.

## A trial on one machine

Set `SITE_ADDRESS=inkstep.localhost`. Caddy then uses its own local certificate authority instead
of a public one. If 80 and 443 are taken, set `HTTP_PORT` and `HTTPS_PORT`. Open
`https://inkstep.localhost:<HTTPS_PORT>` and accept the certificate, or trust Caddy's root
certificate from its `caddy_data` volume.

Use a name other than plain `localhost`. The HSTS header would otherwise make your browser insist
on HTTPS for every `localhost` port, the development stack's too.

## Running it

- **Updates:** `git pull`, then the same `up --build -d`. Migrations run on start.
- **Logs:** `docker compose -f docker-compose.prod.yml --env-file deploy/.env logs -f api`.
  - The API writes one JSON line per request, with its request ID, the one shown to users as a
    "Reference". It doesn't log visitors' addresses.
- **Backups:** a dump of the API's database, kept off the host:

  ```bash
  docker compose -f docker-compose.prod.yml --env-file deploy/.env exec -T db pg_dump -U postgres inkstep > inkstep-$(date +%F).sql
  ```

- **Demo workspaces:** they expire after 24 hours. Starting a new one also removes expired ones. To
  clear them when nobody starts one, run this hourly:

  ```bash
  docker compose -f docker-compose.prod.yml --env-file deploy/.env exec -T api python -m scripts.purge_demo
  ```

- **Metrics:** set `METRICS_TOKEN` to enable Prometheus metrics at the API's `/metrics`, with
  `Authorization: Bearer <token>`.
  - It isn't reachable from outside: nginx forwards only `/api`, so `/metrics` there is just the
    app's page.
  - Scrape it from inside the stack's network, at `http://api:8000/metrics`.
- **One API process:** the sign-in rate limiter and the limit on concurrent file parsing are kept in
  memory, per process. Run one API container, or add a shared store first
  ([ADR 0001](adr/0001-authentication-and-authorization.md)).
- **Memory:** each file parse runs in a worker limited to 1 GiB, with 4 at once. Size the host for
  about 5 GiB plus Postgres, or lower `PARSE_MAX_CONCURRENT` in `backend/app/utils/extract.py`.

## Verified

This setup was run on a development machine with `SITE_ADDRESS=inkstep.localhost` (LOG 047):
- **HTTPS:** HTTP/2 with HTTP/3 offered, HSTS, the CSP, and a 308 from HTTP to HTTPS.
- **Session cookie:** `Secure`.
- **Docs page:** a 404 in production.
- **Exposure:** only Caddy published.
- **Database role:** the API's role is not a superuser and owns its database.
- **Visitor addresses:** nginx recorded each visitor's own address. Without
  `deploy/nginx-edge/real-ip.conf` it recorded Caddy's.
- **Lighthouse** (mobile):

  | Page | Performance | Accessibility | Best practices | LCP |
  |---|---|---|---|---|
  | Landing | 100 | 100 | 100 | 1.70 s |
  | Sign in | 99 | 100 | 100 | 2.02 s |
  | Documents | 99 | 100 | 100 | 2.03 s |
  | A document | 99 | 100 | 100 | 2.08 s |
