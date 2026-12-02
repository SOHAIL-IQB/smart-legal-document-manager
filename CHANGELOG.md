# Changelog

All notable changes to this project. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). `B1`–`B16` are the defects found in the
original code (`docs/development/PLAN.md` §4, `LOG.md` 002); `R1`–`R8` are findings of the backend
review (`LOG.md` 009). The log is `docs/development/LOG.md`. Entries before the repository was
restructured name files by their paths at the time.

## [Unreleased]

### Changed

- **The repository is laid out as `backend/` and `frontend/`.** The API, its migrations, tests and
  scripts are in `backend/`; the CI checks are in `tools/`; the plan, the log and the design notes are
  in `docs/development/`; the user guide is `docs/user-guide.md`. History follows every file.
- Removed `frontend/components.json`, the config for the shadcn CLI, which is no longer used.
- `CONTRIBUTING.md` and `CODE_OF_CONDUCT.md` added.

## [2.0.0] — 2026-12-02

The rebuild of the original submission, from 2026-11-22: the API (Phases 1–7), the Inkstep frontend
(Phases 8–9), and verification and launch (Phase 10). It is a major version because the API changed
incompatibly: see "Breaking". Tagged `v2.0.0`.

### Breaking

- Every route moved under `/api`; interactive docs are at `/api/docs`.
- Requests no longer carry a `user_id`: the caller comes from a signed session (B1).
- `GET /documents` returns `{items, total, limit, offset}` instead of a bare list (B6).
- Errors have one shape, `{"error": {"code", "message", "details", "request_id"}}`.
- `GET /users`, which listed every account, was removed.

### Added

- **Accounts and sharing:**
  - registration, sign-in, sign-out and `GET /auth/me`, with a JWT in an `httpOnly` cookie
    for browsers or a bearer token for API clients;
  - `GET /auth/session`, which answers 200 with `{"user": null}` when signed out, so a browser's
    first check on each visit isn't logged as a failed request;
  - per-document roles owner, editor and viewer, with endpoints to share, change roles and
    remove members. A document always keeps an owner.
- **Version history:**
  - fetch one version, and restore an old version as a new one;
  - every version has a SHA-256 hash, word count, optional change note and source
    (`manual`, `restore`, `upload`).
- **Comparison:** a word-level, side-by-side diff with per-line segments, a whitespace-only flag,
  add/remove/change stats and optional context collapsing (B10).
- **Search and listing:** search over titles and the latest text, a role filter, sorting and
  pagination; list items include the owner's name, live version count and word count (B6).
- **File upload:**
  - new documents and new versions from PDF, DOCX and TXT;
  - the type is detected from the file's bytes, and only the extracted text is stored, with the
    original file name.
- **Activity and notifications:**
  - an append-only activity log per document;
  - an in-app notification inbox (unread count, mark read, mark all read), written in the same
    transaction as the action (B9).
- **Your data:** `GET /auth/me/export` downloads your data as JSON. `DELETE /auth/me` deletes
  (anonymizes) your account after a password check, and is refused while you are the last owner
  of a shared document.
- **Operations:**
  - `/api/health/live` and `/api/health/ready` (checks the database; B15);
  - Prometheus metrics at `/metrics`, with an optional token;
  - an `X-Request-ID` on every response and in every error body;
  - one JSON log line per request, plus named events.
- **Demo and measurement:** `python -m scripts.seed` loads demo users and contracts;
  `scripts/bench.py` and `PERF.md` record a latency baseline.
- **Project records:**
  - `PLAN.md` and `LOG.md`;
  - ADR 0001 (authentication and authorization) and ADR 0002 (API contract and retry safety);
  - the Phase 7 spec;
  - `AGENTS.md`, and `CONSTRAINTS.md` with a floor guard that blocks weakened tests or silenced
    checks.
- **Frontend (Inkstep, in progress):** the landing page. Its sheet shows the sample agreement's real
  history; the margin column folds through the versions with the keyboard, a drag or Replay; and
  the turned-back corner opens a private demo workspace.
  - Sign in and sign up. The API's own messages are shown, with field errors on their fields. After
    signing in, the visitor returns to where they were going. The demo is offered on both pages.
  - The documents index: a numbered register with search, role filter, sort and pages kept in the
    address; a gold dot on documents changed in the last day; ⌘K to jump to any document; and "New
    document" from an uploaded PDF, Word or text file, or from pasted text.
  - The app header: navigation, the account menu with Sign out, and, for a demo visitor, a switch to
    the workspace's other people (`GET /demo/workspaces/current` lists them).
  - The document workspace:
    - every version in a margin column, with withdrawn and restored versions drawn by their line
      form;
    - reading any version, and writing the next one in place;
    - a side-by-side, word-by-word comparison that opens on the last real change;
    - restoring, and for owners withdrawing, a version;
    - the activity log as sentences; sharing by email with roles; renaming; uploading a file as a
      new version.
  - Notifications: the header's tag shows the unread count and opens the latest notices; each leads
    to the version it is about and is marked read on the way. `/notifications` lists them all, with
    an Unread filter and mark read, one or all.
  - The account page: your details, "Download your data", and deleting your account with your
    password, the consequences stated first and, when you are the last owner of shared documents,
    those documents linked. Demo accounts are told their workspace deletes itself.
  - A page for unknown addresses, with the ways back.
  - `docker compose up --build` serves the whole product at <http://localhost:8080>:
    - nginx (non-root) serves the built app with its own security headers and CSP;
    - it forwards `/api` on the same origin;
    - the API trusts its `X-Forwarded-For` and no one else's.
  - Opening a lazily loaded page directly announces "Loading…" to screen readers while its code
    arrives, instead of rendering nothing with a console warning.

### Changed (Phase 9)

- A collapsed comparison (`context=N`) never returns a `skip` row for a single line; the line is
  returned instead.
- The data export downloads as `inkstep-export-<user id>-<date>.json`, so it is recognizable among
  other downloads.
- **Landing page:**
  - choosing a version in the fold column folds the sheet once, straight to it; before, it folded
    through every version between, flashing each one's text for a moment. Replay still pauses on
    each version.
  - fixed: after a click on the fold column, the sheet's text could disappear until the page was
    reloaded. A timer left running brought back a cancelled fold and held the text panel edge-on.
- Closing a dialog (share, rename, upload, withdraw, new document, the ⌘K palette) gives focus back
  to whatever opened it; before, focus fell to the page and keyboard users lost their place.
- Frontend tests cover the version margin, the comparison and the share dialog on their own, and
  `npm run test:coverage` measures coverage (`@vitest/coverage-v8`).
- **CI:**
  - lint and a coverage floor (97.5%);
  - a PostgreSQL job that round-trips the migrations and runs the full suite;
  - a dependency audit (pip-audit), a secret scan (gitleaks) and the floor guard;
  - Dependabot (B16);
  - a frontend job: install from the lockfile without install scripts, typecheck, lint, tests with
    coverage floors, build, and a JavaScript bundle budget (`scripts/bundle_budget.py`).
- **The quality bar covers the frontend** (`CONSTRAINTS.md`):
  - coverage floors and bundle budgets are kept in `frontend/quality.json`;
  - `tests/test_constraints_sync.py` fails if CI or that file enforces a different number than
    `CONSTRAINTS.md` states (the backend's `--cov-fail-under` included);
  - the floor guard also treats `*.test.*` and `*.spec.*` files as tests, and flags `.only`,
    `skipIf`, `todo`, `@ts-expect-error`, `@ts-nocheck` and coverage-ignore comments.

### Changed (Phase 10)

- **End-to-end tests:** every flow runs in Chromium against the whole product (Docker Compose) at
  a desktop and a phone size, with Playwright. A flow fails on any console error or any axe-core
  violation of WCAG 2.2 A or AA. A new CI job runs them (`npm run e2e` in `frontend/`).
- The user in auth responses carries `is_demo`. The app asks for a demo workspace only for demo
  accounts; members used to get a 404 on every page.
- **Fixed, found by the end-to-end flows:**
  - signing out, or deleting an account, sent the visitor to sign-in instead of the start;
  - the account menu, the notifications button and the sign-in page's demo button had accessible
    names that left out text they show (WCAG 2.5.3).
- `cross-spawn` updated past GHSA-ghv9-86vm-4v8m (a dev-tool dependency).
- **Independent reviews** of accessibility, security, performance and code before release, each
  finding fixed with tests (LOG 045–046):
  - a draft could be saved into another document;
  - session handling;
  - the Compose stack's signing key and open ports;
  - the docs page's CDN script;
  - compression;
  - focus and announcements.
- **Deployment:** `docker-compose.prod.yml` puts Caddy (HTTPS, HTTP/2 and HTTP/3, HSTS) in front of
  nginx, the API and Postgres. Forwarded addresses are trusted one hop at a time, and the API uses a
  database role that isn't a superuser. See `docs/deploy.md`.
- **Fixed:** nginx compresses requests forwarded by a proxy (`gzip_proxied any`). Behind Caddy,
  pages had been going out uncompressed.
- **Docs:**
  - the README is rewritten around the product, with screenshots and a diagram;
  - ADRs 0003 (one origin through nginx) and 0004 (demo workspaces);
  - the user guide covers the app.

### Changed

- Code is split into `api/routes` (thin), `services` (rules and transactions), `core`, `db`,
  `schemas` and `utils`.
- Deleting a version hides it (`deleted_at`, `deleted_by`) instead of removing it. Fetching,
  comparing or restoring it returns `410`.
- Concurrent saves to one document queue on a row lock instead of colliding.
- Deleting a document cascades in the database instead of loading every version first (R2).
- Titles are trimmed, and content is stored exactly as sent.
- Timestamps come from the application clock and are always returned in UTC with a timezone.
- Dependencies upgraded for Python 3.12+; test and lint tools moved to `requirements-dev.txt`
  (B11).
- The Docker image uses Python 3.12 and runs as a non-root user without a `Server` header.
- The database URL is read only from settings, defaulting to the compose port 5434 (B12).

### Fixed

- Version numbers were reused after deleting the latest version (B2).
- Deleting the only version left a document that could never be edited again (B3); the last live
  version can no longer be deleted.
- Concurrent version saves raised an unhandled 500 (B4).
- Blank titles, names and content were accepted (B5).
- `ValueError` was treated as "not found" everywhere (B7).
- Saving a version loaded every version's full content (B8).
- A duplicate-email race on sign-up returned 500 instead of 409 (B14).
- The comparison reported hundreds of changed lines for one edit in documents with repeated
  headings (`difflib` auto-junk is off).
- `/health` answered "ok" with the database down (B15).

### Security

- **Passwords and sessions:**
  - passwords are hashed with Argon2id, and failed sign-ins are rate limited per IP and email;
  - tokens carry and require an issuer and audience;
  - production refuses a weak `SECRET_KEY`;
  - cookie-authenticated writes must send `X-Requested-With` (CSRF guard).
- **Access:** non-members get `404`, so document ids can't be probed.
- **CORS:** `*` origins are refused, because the API allows credentials (B13).
- **Request bodies:** capped while they stream in, before anything parses them. An unauthenticated
  300 MB body had pushed the server from 149 MB to 1,094 MB (R1).
- **PDF/DOCX parsing** runs in a confined worker process (R5):
  - a scrubbed environment, so no secrets;
  - 20 s CPU and wall-clock limits, and 1 GiB of memory on Linux;
  - no file writes and no new processes;
  - at most 4 at once.

  Other upload protections: encrypted, damaged, scanned and oversized PDFs are refused, and DOCX
  archives are size-checked before they are inflated.
- **Security headers:** `nosniff`, frame denial, referrer and permissions policies, COOP/CORP and a
  strict CSP for the API. HSTS is sent in production (R8).
- **Forwarded headers** are trusted only from `FORWARDED_ALLOW_IPS`; production refuses `*`, which
  would let clients forge their IP and dodge the sign-in limit (R4).
- **Logs** carry an allowlist of fields: no tokens, passwords, emails or bodies.
- **Account deletion** asks for the password again and has its own rate limit. Deleted accounts'
  tokens stop working.

## [1.0.0] — 2026-03-17

The original submission, tagged `v1.0.0` (earlier entries here called it 0.1.0):
- a FastAPI backend with documents, versions, a unified-diff comparison and log-only
  notifications;
- Docker, a CI job that ran pytest on SQLite, a README and a user guide.
