# Inkstep

**Version control for contracts.** Inkstep keeps every version of a legal document, compares any
two word by word, and shares each document with owners, editors and viewers. A withdrawn draft
stays on the record, and nothing is ever overwritten.

[![CI](https://github.com/SOHAIL-IQB/smart-legal-document-manager/actions/workflows/ci.yml/badge.svg)](https://github.com/SOHAIL-IQB/smart-legal-document-manager/actions/workflows/ci.yml)

![The landing page: a vermilion sheet folded four times, one fold per version of a sample contract, beside the list of those versions](docs/screenshots/landing.jpg)

A full-stack portfolio project:
- **Backend:** a FastAPI API on PostgreSQL.
- **Frontend:** a React and TypeScript app designed around one idea, a sheet that keeps every fold.
- **Serving:** nginx on one origin, with Caddy for HTTPS in production.

It began as a backend-only assignment (`v1.0.0`) and was rebuilt in phases (`v2.0.0`), each planned in
`PLAN.md`, specified in `docs/specs/` and recorded with its evidence in `LOG.md`.

## Try it

Requires Docker.

```bash
docker compose up --build -d
```

Open <http://localhost:8080> and turn the red sheet's corner, "Open your demo workspace".
- **Your own copy:** you get a private copy of the demo, with four sample contracts, their history,
  and two other people you can switch to. It's deleted after 24 hours, and no account is needed.
- **An account of your own:** **Create an account** instead.
- **Seeded accounts** (optional): `docker compose exec api python -m scripts.seed` creates
  `asha@demo.example`, `ben@demo.example` and `chloe@demo.example`, password `demo password 2026`.
- **Stop it:** `docker compose down` (add `-v` to delete the database).

Guides:
- [`USER_GUIDE.md`](USER_GUIDE.md) walks through the app, then every API call with `curl`.
- [`docs/deploy.md`](docs/deploy.md) runs it on a server behind HTTPS.

## What it does

| | |
|---|---|
| ![A contract's page: its versions in the margin, the current one being read](docs/screenshots/document.jpg) | **Every version, in the margin.** Each save is a new version, numbered for good. A withdrawn version stays on the record, marked by a dashed line. A restore adds the old text again as a new version, marked by a double line. Concurrent saves queue instead of colliding. |
| ![Two versions compared side by side, removed words struck through and added words underlined](docs/screenshots/compare.jpg) | **Compare any two, word by word.** Side by side, removed words struck through and added words underlined. Unchanged stretches fold away, and spacing-only changes are said as such. A 2 MB contract compares in hundredths of a second, with a fixed budget per request. |
| ![The share dialog: the owner and an editor, and a field to add someone by email as a viewer](docs/screenshots/share.jpg) | **Share with roles.** Owners manage access and can withdraw; editors write, upload and restore; viewers read and compare. Someone without access can't tell a document exists: the answer is 404, not 403. |

Also:
- **Uploads:** PDF, Word or text, parsed in a confined worker process.
- **Search and filters**, over titles and the latest text.
- **Notifications** of meaningful changes, and an **activity log** that is never edited. Both are
  written in the same transaction as the action.
- **⌘K to jump** to any document.
- **Your data:** export it, or delete your account.
- **A layout for phones:**

<p>
  <img src="docs/screenshots/landing-phone.jpg" alt="The landing page on a phone" width="270">
  <img src="docs/screenshots/compare-phone.jpg" alt="A comparison on a phone: each changed line shown as version 1, then version 4" width="270">
</p>

## How it's built

```mermaid
flowchart LR
  browser([Browser])
  subgraph host [One Docker host]
    caddy["Caddy<br/>TLS, HTTP/2 and HTTP/3, HSTS<br/>(production only)"]
    nginx["nginx<br/>the built React app<br/>CSP and security headers<br/>/api forwarded"]
    api["FastAPI<br/>routes, then services<br/>one transaction per action"]
    worker["Parse worker<br/>PDF and DOCX, confined<br/>time and memory limits"]
    db[("PostgreSQL 16")]
  end
  browser -->|HTTPS| caddy --> nginx
  browser -.->|development: :8080| nginx
  nginx -->|/api| api --> db
  api --> worker
```

- **One origin.** The app and the API share one origin, so the `httpOnly` session cookie and the
  CSRF header work without CORS ([ADR 0003](docs/adr/0003-one-origin-through-nginx.md)).
- **Forwarded addresses are trusted one hop at a time,** so rate limits see each visitor.
- **Backend:** Python 3.12, FastAPI, SQLAlchemy 2, Alembic, pydantic-settings, PyJWT, Argon2id,
  pypdf, python-docx.
- **Frontend** (`frontend/`): React 19, TypeScript, Vite, Tailwind CSS 4, TanStack Query, React
  Router, Radix primitives, and its own design world, written down in `DESIGN.md`.

Decisions, each with the alternatives weighed:
- [0001 Authentication and authorization](docs/adr/0001-authentication-and-authorization.md): a JWT
  in an `httpOnly` cookie or a bearer token, roles, the CSRF guard, the threat model.
- [0002 API contract](docs/adr/0002-api-contract.md): naming, pagination, the one error shape, status
  codes, and which writes are safe to retry.
- [0003 One origin through nginx](docs/adr/0003-one-origin-through-nginx.md): why the app and the API
  share an origin, and how each proxy hop is trusted.
- [0004 Demo workspaces](docs/adr/0004-demo-workspaces.md): a private, expiring copy of the demo for
  each visitor.

## How it's checked

Every push runs five CI jobs, and [`CONSTRAINTS.md`](CONSTRAINTS.md) holds the bar they enforce:

| Job | What it runs |
|---|---|
| backend | ruff; about 540 tests on SQLite, failing below 97.5% coverage (98% now) |
| backend-postgres | migrations up, down and up with no drift; the whole suite on PostgreSQL 16 |
| frontend | typecheck, ESLint, about 150 Vitest tests with coverage floors (93% statements now), the build, and a JavaScript budget (127 of 133 kB initial, gzipped) |
| e2e | Playwright: 29 flows through the whole product in Docker, at a desktop and a phone size, failing on any console error, CSP violation or axe-core violation of WCAG 2.2 AA |
| security | pip-audit, gitleaks, and a floor guard that fails a change which skips a test, removes an assertion, adds a suppression or lowers a threshold |

Before release, each area also had an independent review: accessibility (WCAG 2.2 AA), security,
web performance and code. What they found is fixed, with tests (LOG 045–047). Lighthouse, mobile,
in the production setup behind HTTPS:

| Page | Performance | Accessibility | Best practices | Largest paint |
|---|---|---|---|---|
| Landing | 100 | 100 | 100 | 1.70 s |
| Sign in | 99 | 100 | 100 | 2.02 s |
| Documents | 99 | 100 | 100 | 2.03 s |
| A document | 99 | 100 | 100 | 2.08 s |

Every fix starts with a failing test, and every new guard is broken once on purpose to show its
test fails. The records:
- `PLAN.md`: the plan.
- `LOG.md`: what was done, with commands and results.
- `CHANGELOG.md`: what changed.
- `docs/specs/`: per-phase specs.
- `AGENTS.md`: how to work on this repository.

```text
app/            the API: api/ (routes, access), core/ (config, errors, security, limits, logging,
                metrics), db/ (models), schemas/, services/ (business rules), utils/ (diff, parsing)
migrations/     Alembic, each migration additive with a tested downgrade
frontend/       Inkstep: src/ (the app), e2e/ (Playwright), nginx/ (serving and security headers)
deploy/         production: Caddyfile, the database role, nginx behind Caddy, .env.example
scripts/        seed, purge_demo, bench, floor_guard, bundle_budget, ensure_secret_key
tests/          pytest (SQLite by default, PostgreSQL with TEST_DATABASE_URL)
docs/           adr/, specs/, deploy.md, screenshots/
```

## Data Model

| Table | Purpose |
|---|---|
| `users` | `id`, `name`, `email` (unique, lowercase), `password_hash` (Argon2id), `created_at`, `deleted_at` (set when the account is deleted and anonymized) |
| `documents` | `id`, `title`, `created_by`, `created_at`, `updated_at` |
| `document_members` | `document_id`, `user_id`, `role` (`owner` / `editor` / `viewer`), `added_at` |
| `document_versions` | `id`, `document_id`, `version_number`, `content`, `content_hash` (SHA-256), `word_count`, `change_note`, `source` (`manual` / `restore` / `upload`), `restored_from`, `edited_by`, `created_at`, `deleted_at`, `deleted_by` |
| `activity_events` | `id`, `document_id`, `actor_id`, `action`, `details` (JSON), `created_at`; append-only |
| `notifications` | `id`, `user_id`, `document_id` (set to NULL when the document is deleted), `actor_id`, `kind`, `message`, `version_number`, `read_at`, `created_at` |

Each version stores a full content snapshot, so earlier content is never overwritten.
Versions are never hard-deleted: "deleting" one hides it but keeps it for the audit trail, its
number is never reused, and a document always keeps at least one live version. Saves to the same
document are serialized with a row lock, so concurrent edits get distinct version numbers.

## Authentication and Permissions

Sign up or log in to get a session. Browsers receive an `httpOnly` cookie; API clients can use
the returned token as `Authorization: Bearer <token>`. Every document has members with a role:

| Action | viewer | editor | owner |
|---|:-:|:-:|:-:|
| Read document, versions, comparisons, members | ✓ | ✓ | ✓ |
| Add or restore a version, rename | | ✓ | ✓ |
| Delete a version or the document, manage members | | | ✓ |

**Private demo workspaces.** `POST /demo/workspaces` gives a visitor with no account their own copy
of the demo, and signs them in as its first account:
- three accounts and the four sample contracts, with history, sharing, activity and notifications;
- `POST /demo/workspaces/current/switch` becomes another account of the same workspace, to see each
  role.

Demo accounts can't sign in with a password, and can share only inside their own workspace. A
workspace expires after 24 hours (`DEMO_WORKSPACE_HOURS`): its sessions stop at once, and
`python -m scripts.purge_demo` (also run on every new workspace) deletes everything in it. Creation
needs the `X-Requested-With` header and is limited per IP (`DEMO_WORKSPACES_PER_IP`).

**Your data.** `GET /auth/me/export` downloads your profile, memberships, the versions you wrote,
your activity and your notifications, for the documents you can still access, as
`inkstep-export-<user id>-<date>.json`.
`DELETE /auth/me` deletes your account after asking for your password again:
- Documents only you belong to are deleted, and you leave the others.
- It is refused (`409`, with the list) while you are the last owner of a document other people
  still use.
- The account is anonymized rather than removed, because versions and the append-only activity
  log refer to it: it shows as "Deleted user", and its sessions stop working.
- Names already written into past activity details or other people's notifications stay as they
  were.

Users who aren't members get `404`, so document ids can't be probed. Design and threat model:
[`docs/adr/0001-authentication-and-authorization.md`](docs/adr/0001-authentication-and-authorization.md).

## API Endpoints

All endpoints are under `/api`. Interactive docs: `http://localhost:8000/api/docs`.

| Method | Path | Who |
|---|---|---|
| `POST` | `/auth/register`, `/auth/login`, `/auth/logout` | anyone |
| `GET` | `/auth/me` | signed in |
| `GET` | `/auth/session` (`{"user": ...}`, `null` when signed out; never 401) | anyone |
| `GET` | `/auth/me/export` (your data as a JSON download) | signed in |
| `DELETE` | `/auth/me` (body: `{"password": "..."}`) | signed in |
| `POST` | `/demo/workspaces` (send `X-Requested-With`) | anyone; 5 per IP per hour |
| `GET` | `/demo/workspaces/current` (its expiry and its people) | a demo account |
| `POST` | `/demo/workspaces/current/switch` (body: `{"user_id": ...}`) | a demo account, within its own workspace |
| `GET` / `POST` | `/documents` (`?q=&role=&sort=&order=&limit=&offset=`) | signed in (lists only your documents) |
| `GET` | `/documents/{id}` | viewer+ |
| `PATCH` | `/documents/{id}/title` | editor+ |
| `DELETE` | `/documents/{id}?confirm=true` | owner |
| `GET` / `POST` | `/documents/{id}/versions` (`?include_deleted=true`) | viewer+ / editor+ |
| `GET` | `/documents/{id}/versions/{n}` (full content) | viewer+ |
| `POST` | `/documents/{id}/versions/{n}/restore` | editor+ |
| `DELETE` | `/documents/{id}/versions/{n}` (soft delete) | owner |
| `GET` | `/documents/{id}/compare?v1=&v2=&context=` | viewer+ |
| `POST` | `/documents/upload` (multipart: `file`, `title`) | signed in |
| `POST` | `/documents/{id}/versions/upload` (multipart: `file`, `change_note`) | editor+ |
| `GET` / `POST` | `/documents/{id}/members` | viewer+ / owner |
| `PATCH` / `DELETE` | `/documents/{id}/members/{user_id}` | owner (any member may remove themselves) |
| `GET` | `/documents/{id}/activity` | viewer+ |
| `GET` | `/notifications` (`?unread_only=&limit=&offset=`), `/notifications/unread-count` | signed in |
| `POST` | `/notifications/{id}/read`, `/notifications/read-all` | signed in (own notifications only) |
| `GET` | `/health/live` (process up), `/health/ready` and `/health` (database reachable) | anyone |

Errors always have the shape `{"error": {"code": "...", "message": "...", "details": ..., "request_id": "..."}}`;
`request_id` matches the `X-Request-ID` response header and the server logs. Naming, pagination,
status codes and which writes are safe to retry: [ADR 0002](docs/adr/0002-api-contract.md).

## Comparison Logic

`GET /documents/{id}/compare` aligns the two versions line by line, then compares each changed
line word by word:
1. Lines that occur exactly once in each version anchor the alignment, the idea behind
   patience diff. Real contracts are mostly unique paragraphs, so a 2 MB document with
   scattered edits compares in a few hundredths of a second.
2. The gaps between anchors are matched exactly with Python's `difflib`, with auto-junk off, so
   repeated headings and signature lines still align.

Matching has a fixed budget per request. A version made to be slow to compare (many repeated
lines with dense edits) can't tie up the server: once the budget is spent, the remaining region is
shown as one replaced block and the response says `"approximate": true`.

The response contains:

- `rows`: side-by-side rows of type `equal`, `insert`, `delete`, `replace` or `skip`, with line
  numbers for each side. `replace` rows carry `old_segments` / `new_segments`
  (`{"op": "equal" | "delete" | "insert", "text": ...}`) that rebuild each line exactly, and a
  `whitespace_only` flag.
- `stats`: lines added / removed / changed and words added / removed.
- `context=N` keeps N unchanged lines around each change and collapses the rest into `skip` rows. A
  `skip` never stands for a single line; that line is returned instead.
- `has_meaningful_changes`, `approximate`, plus `before`, `after` and a unified diff in `changes`.

## Searching and Listing

`GET /documents` returns `{items, total, limit, offset}` for documents you belong to. `q` searches
titles and the latest live version's text (case-insensitive; `%` and `_` match literally).
Filter with `role`, sort by `updated_at` (default), `created_at` or `title`, and page with
`limit` (1–100, default 20) and `offset`. Each item includes the owner's name, your role, the
latest version, the number of live versions and the latest word count.

## File Upload

Documents and new versions can be created from **PDF, DOCX or TXT** files; only the extracted text
is stored (as a version with `source: "upload"` and the original `source_filename`).

- The type is detected from the file's bytes and must match the extension; the browser's
  Content-Type is ignored.
- Limit: 10 MB (`MAX_UPLOAD_BYTES`); every other request body: 9 MB (`MAX_JSON_BYTES`, enough for
  the 2,000,000-character content limit). Bodies are counted while they stream in, with or without a
  `Content-Length`, and refused with `413` before anything parses them, even for signed-out clients.
- Refused with a clear `422`: password-protected or damaged PDFs, PDFs with no selectable text
  (scans; OCR isn't supported), PDFs over 500 pages, non-UTF-8 text, DOCX files over 50 MB
  uncompressed (zip bombs), and files with no text.
- DOCX paragraphs and tables are extracted in document order (table cells joined with ` | `).
  python-docx parses XML with entity resolution off (no XXE).
- PDF and DOCX files are parsed in a separate, short-lived worker process. It gets no secrets
  (a scrubbed environment), runs from `/`, can't write files or start processes, and is stopped
  after 20 s of wall time or 20 s of CPU, with a 1 GiB memory limit on Linux. A file that takes
  too long is a `422`. At most 4 files are parsed at once; when all 4 slots stay busy for 5 s, the
  upload gets `503 busy` and can be retried. Size the container for 4 workers (about 4 GiB plus
  the API) or lower `PARSE_MAX_CONCURRENT` in `app/utils/extract.py`.

## Notifications and Activity Log

Both are written **in the same database transaction** as the action that causes them, so a
failed action never leaves a half-recorded event or a notification about something that didn't
happen.

**Activity log** (`GET /documents/{id}/activity`, any member): an append-only timeline of
`document.created`, `version.created`, `version.restored`, `version.deleted`, `document.renamed`,
`member.added`, `member.role_changed` and `member.removed`, each with the actor and details
(version number, source, file name, change note, old and new title or role). The ORM refuses to
update or delete events, and there is no API to change them. History from before this feature
was backfilled from the versions table (`"backfilled": true`).

**Notification inbox** (`GET /notifications`, `/notifications/unread-count`,
`POST /notifications/{id}/read`, `POST /notifications/read-all`):

| Event | Who is notified |
|---|---|
| A meaningful new version (typed, uploaded or restored) | every other member; whitespace-only edits notify nobody |
| Document shared with you / your role changed / you were removed | that member (not when you leave yourself) |
| Document deleted | every other member; the notification outlives the document |

## Commands

Local development uses Python 3.12 in `.venv` and Postgres from Docker (host port 5434).

| Purpose | Command |
|---|---|
| Set up | `python3.12 -m venv .venv && source .venv/bin/activate && pip install -r requirements-dev.txt && cp .env.example .env` |
| Start the database | `docker compose up -d db` |
| Migrate | `alembic upgrade head` |
| Run the API (reloads on change) | `uvicorn app.main:app --reload` |
| Demo data | `python -m scripts.seed` |
| Delete expired demo workspaces (run hourly) | `python -m scripts.purge_demo` |
| Lint and format check | `ruff check . && ruff format --check .` |
| Tests on SQLite, with coverage | `pytest --cov` |
| Create the Postgres test database (once) | `docker compose exec db createdb -U postgres sldm_test` |
| Tests on PostgreSQL | `TEST_DATABASE_URL=postgresql+psycopg://postgres:postgres@localhost:5434/sldm_test pytest` |
| Quality floor (weakened tests, new suppressions) | `python scripts/floor_guard.py --base origin/main` |
| Latency baseline (API running) | `python -m scripts.bench --base http://localhost:8000` |
| Frontend dev server (API running on 8000) | `cd frontend && npm ci && npm run dev` → <http://localhost:5173> |
| Frontend checks | `cd frontend && npm run typecheck && npm run lint && npm run test:coverage && npm run build` |
| JavaScript bundle budget (after the build) | `python scripts/bundle_budget.py` |
| End-to-end flows (first time: `npx playwright install chromium`) | `docker compose -f docker-compose.yml -f docker-compose.e2e.yml up --build -d`, then `cd frontend && npm run e2e` |
| Production, behind HTTPS | `docker compose -f docker-compose.prod.yml --env-file deploy/.env up --build -d` ([docs/deploy.md](docs/deploy.md)) |

CI (`.github/workflows/ci.yml`) runs the five jobs described in "How it's checked" above. The rules
each check enforces are in [`CONSTRAINTS.md`](CONSTRAINTS.md).

## Operations

### Health checks

| Endpoint | Checks | Use for |
|---|---|---|
| `GET /api/health/live` | the process answers; never touches the database | liveness probe (restart if failing) |
| `GET /api/health/ready` (also `/api/health`) | `SELECT 1` on the database; `503 unavailable` if it fails | readiness probe (stop routing traffic) |

### Logs

Logs are JSON, one object per line, on stdout. Every request writes one `http_request` line with
`request_id`, `method`, the route template, `status`, `duration_ms` and `user_id`. Named events:
- `login_failed`, `login_rate_limited`;
- `upload_rejected` (with a reason code);
- `version_conflict`;
- `account_deleted`, `account_delete_refused`, `account_delete_rate_limited`;
- `demo_workspace_created`, `demo_workspace_rate_limited`;
- `unhandled_error` (with the traceback).

Fields are allowlisted: no tokens, passwords, emails or request bodies.

Every response carries an `X-Request-ID`, and every error body repeats it. To find a user's
failed request in the logs, search for that ID. A valid incoming UUID is kept, so a proxy's ID
carries through.

### Metrics

`GET /metrics` serves Prometheus metrics. It is not under `/api` and not in the API docs.
- `http_requests_total{method, route, status_class}`
- `http_request_duration_seconds{method, route}`

Labels use route templates and fixed sets only, so clients can't create new series. Set
`METRICS_TOKEN` to require `Authorization: Bearer <token>`; without it, the endpoint is open.

### Environment variables

Read from the environment or a local `.env` (see `.env.example`).

| Variable | Default | Notes |
|---|---|---|
| `ENVIRONMENT` | `development` | `production` turns on secure cookies and HSTS, and refuses the checks marked below |
| `DATABASE_URL` | Postgres on `localhost:5434` | SQLAlchemy URL, e.g. `postgresql+psycopg://user:pass@host:5432/db` |
| `SECRET_KEY` | development placeholder | **Production refuses** the default or anything under 32 characters |
| `CORS_ORIGINS` | `["http://localhost:5173"]` | JSON list; `*` is refused because the API uses cookies |
| `ACCESS_TOKEN_MINUTES` | `720` | Session length, 5 minutes to 7 days |
| `LOGIN_MAX_FAILURES`, `LOGIN_WINDOW_SECONDS` | `10`, `900` | Failed sign-ins (and wrong passwords on account deletion) before `429` |
| `LOGIN_MAX_FAILURES_PER_IP` | `100` | Failed sign-ins from one IP across all emails in the same window, so one address can't spray a password at every account |
| `DEMO_WORKSPACE_HOURS` | `24` | Lifetime of a private demo workspace (1–168) |
| `DEMO_WORKSPACES_PER_IP` | `5` | New demo workspaces one IP may start per hour |
| `MAX_UPLOAD_BYTES` | `10485760` (10 MB) | Set the same limit on any reverse proxy |
| `MAX_JSON_BYTES` | `9437184` (9 MB) | Every other request body |
| `FORWARDED_ALLOW_IPS` | `127.0.0.1,::1` | Proxies trusted for `X-Forwarded-For`. **Production refuses `*`**, which would let clients forge their IP |
| `METRICS_TOKEN` | unset | Bearer token for `/metrics` |
| `LOG_LEVEL` | `INFO` | `DEBUG`, `INFO`, `WARNING` or `ERROR` |

### Deploying

[`docs/deploy.md`](docs/deploy.md) covers one Docker host behind HTTPS with `docker-compose.prod.yml`:
- Caddy for TLS, nginx and the API, each trusting forwarded addresses from the hop before it only;
- a database role that isn't a superuser;
- backups, updates and the checks to run.

Two limits apply to any deployment:
- **One API process:** the sign-in rate limiter and the parse-slot limit are kept in memory, per
  process (ADR 0001).
- **Memory:** size the API for 4 parse workers of up to 1 GiB each (about 5 GiB), or lower
  `PARSE_MAX_CONCURRENT` in `app/utils/extract.py`.
