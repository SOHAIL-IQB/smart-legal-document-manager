# LOG — Smart Legal Document Manager

> Append-only record of what was actually done. Newest entry at the bottom.
> Every entry lists **what changed**, **commands run**, and **results observed**.
> Nothing is marked verified here unless the output was actually seen.

---

## 001 — 2026-11-22 — Clone and read

- Cloned `https://github.com/SOHAIL-IQB/smart-legal-document-manager` to `~/Desktop/smart-legal-document-manager`, branch `main`, HEAD `76c18e1`.
- Read every tracked file (≈1,574 lines): `app/` (config, main, database, schemas, routers, services, utils, notifications), `migrations/`, `tests/`, Docker, CI, README, USER_GUIDE, examples.
- Toolchain on this Mac: Python 3.15.2 (default), 3.12 and 3.14 also present; Node v26.13.0; npm; uv; Docker CLI present but **daemon not running**.

## 002 — 2026-11-22 — Baseline and defect probes

Commands and results:

| Command | Result |
|---|---|
| `python3 -m venv .venv && pip install -r requirements.txt` (Python 3.15) | **FAIL**: `No matching distribution found for psycopg-binary==3.2.13` |
| `python3.12 -m venv .venv && pip install -r requirements.txt` | OK |
| `pytest -q` (Python 3.12) | **6 passed**, 1 deprecation warning (starlette/anyio) |

Probe script (run outside the repo against SQLite with `TestClient`) — observed results:

| Probe | Observed |
|---|---|
| A. Create v2, delete v2, create new version | new version number = **2** (number reused) |
| B. Delete the only remaining version, then add a version | delete → 200; add → **404**; document shows `version_count: 0` |
| C. Create document passing someone's `user_id`, no credentials | **201** (no auth) |
| D. Title `" "` and content `"   "` | **201** (accepted) |
| E. `GET /documents?limit=1` with 3 documents | returned **3** (no pagination) |

Defects recorded as B1–B16 in PLAN.md §4.

## 003 — 2026-11-22 — Decisions confirmed by owner

- Location: `~/Desktop/smart-legal-document-manager`; work on `main` (no new branch).
- Frontend: React + Vite + TypeScript.
- Auth: JWT + per-document roles (owner/editor/viewer) with sharing.
- Extras: rich diff + search/pagination/restore; PDF/DOCX upload; notifications + audit log. AI summary declined.
- Wrote `PLAN.md` and `LOG.md`. No source code changed yet. Nothing committed.

## 004 — 2026-11-22 — Phase 1: backend foundation

**Housekeeping:** moving the session to Desktop copied an earlier throwaway clone in as a nested
`smart-legal-document-manager/` folder. Diffed it against the repo (only `tests/test.db` differed,
a gitignored test artifact) and deleted it.

**Changed**
- Dependencies: `requirements.txt` (runtime) and `requirements-dev.txt` (pytest 9.2, pytest-cov 7.1,
  httpx, ruff 0.17). Versions taken from `pip index versions` on 2026-11-22: fastapi 0.165.0,
  SQLAlchemy 2.1.9, alembic 1.20.1, psycopg 3.3.9, pydantic-settings 2.16.3, uvicorn 0.54.0.
  `uv pip compile` resolves on Python 3.12 and 3.15 (B11). Installed and tested on 3.12 only.
- Layout (`git mv`, history kept): `app/core/{config,errors}.py`, `app/db/{models,session}.py`,
  `app/api/router.py` + `app/api/routes/{health,users,documents,versions,compare}.py`,
  `app/services/{users,documents,versions}.py`, `app/schemas/{common,user,document}.py`,
  `app/utils/diff.py`. Removed `app/services/diff_service.py` (folded into `services/versions.py`).
- Errors (B7): `AppError` → `NotFoundError` / `ConflictError` / `PermissionDeniedError` /
  `AuthenticationError`. One set of handlers returns `{"error": {"code", "message", "details"?}}`
  for domain errors, validation errors, HTTP errors and unexpected errors (generic 500, details only in logs).
- Transactions: replaced the `begin_nested()/begin()` pattern with one `commit()` per service call;
  `get_db` rolls back on exceptions. SQLite now enforces foreign keys, as Postgres does.
- Config (B12, B13): DB URL default matches compose port 5434; `alembic.ini` no longer contains a URL
  (`migrations/env.py` reads settings); `CORS_ORIGINS` containing `*` is rejected at startup;
  CORS methods and headers are listed explicitly.
- Validation (B5): blank or whitespace-only titles, names and content → 422. Titles are trimmed.
  Content is stored exactly as sent. Content capped at 2,000,000 characters.
- Docker: Python 3.12, non-root user, runs migrations then the server; compose sets env explicitly
  instead of loading `.env.example`; `.dockerignore` added.
- CI: Python 3.12, installs dev requirements, `ruff check`, `ruff format --check`, `pytest --cov-fail-under=85`.
- `pyproject.toml`: ruff (incl. bandit `S` rules), pytest, coverage config.

**Behaviour changes (intentional)**
- All endpoints are now under `/api` (e.g. `/api/documents`); Swagger is at `/api/docs`.
- Emails are stored lowercase; duplicate check is case-insensitive.
- Adding a version to a document with no versions → 409 (was 404). Phase 3 removes that state entirely.
- Error bodies use the shape above instead of FastAPI's `{"detail": ...}`.

**Verified**
| Command | Result |
|---|---|
| `pytest --cov --cov-fail-under=85` | **23 passed**, coverage **97.36%** |
| `diff <(git show HEAD:tests/test_document_api.py) <(sed 's#/api/#/#g' tests/test_document_api.py)` before ruff | identical — original 6 tests changed only by URL prefix |
| `ruff check .` / `ruff format --check .` | clean (after `ruff --fix` + `ruff format`; fixes were line wrapping, import order, `x == "lit"` order) |
| `uvicorn app.main:app` + curl | `/` 200, `/api/health` `{"status":"ok"}`, create user 201, blank title → 422 in new error shape, `/api/docs` 200, no errors in server log |

**Not verified yet:** Postgres + `alembic upgrade head` (Docker daemon not running); Docker image build.
**Still open from audit:** B2, B3, B4, B8 (Phase 3) reproduce as before — expected.
Nothing committed.

## 005 — 2026-11-22 — Phase 1 committed; Phase 2: authentication and roles

**Commits (Phase 1):** `c066166` docs: plan + log · `2947ca3` chore: dependencies · `0a3e640` refactor: layers, errors, validation, CORS.

**Design:** threat model + decisions in `docs/adr/0001-authentication-and-authorization.md`.
Library APIs checked by running them, not from memory: `pwdlib.PasswordHash.recommended()` →
`$argon2id$v=19$m=65536,t=3,p=4`; `jwt.decode(..., options={"require": [...]})` (PyJWT 2.15.1).

**Changed**
- Deps: `pyjwt==2.15.1`, `pwdlib[argon2]==0.4.2`.
- `app/core/config.py`: `SECRET_KEY` (production refuses the default or anything < 32 chars), 12 h token
  lifetime, cookie name, rate-limit settings, `cookie_secure` in production.
- `app/core/security.py`: Argon2id hashing, dummy-hash verify for unknown emails (timing), JWT create/decode
  (`sub`, `typ=access`, `iat`, `exp` required; HS256 only), in-memory `LoginRateLimiter`
  (prunes empty keys so memory can't grow without bound).
- `app/db/models.py`: `Role` enum with ranks; `users.password_hash`, `users.created_at`;
  `documents.updated_at`; new `DocumentMember` (composite PK, role CHECK, cascade delete).
- `migrations/versions/20261122_0002_auth_and_members.py`: adds the columns/table and backfills each
  document's creator as owner; legacy users get an unusable hash.
- `app/api/deps.py`: `get_current_user` (bearer first, else cookie; cookie writes need
  `X-Requested-With`), `require_role()` → `ViewerAccess` / `EditorAccess` / `OwnerAccess`.
- `app/api/routes/auth.py` (register/login/logout/me), `app/api/routes/members.py` (sharing),
  `app/services/members.py` (last-owner guard locks owner rows `FOR UPDATE`).
- Documents/versions/compare routes take the authorized document from the dependency; `user_id`
  removed from every request body; list shows only the caller's documents with `my_role`.
- Removed `app/api/routes/users.py` (`GET /users` listed every account).
- Tests: `conftest.py` gains `signup`/`alice`/`make_document` fixtures and `TEST_DATABASE_URL`;
  original 6 tests ported to bearer auth with assertions kept, plus `test_meaningful_change_sends_notification`
  (the old suite only proved the *negative* case) and edited-by attribution; new `test_auth.py`,
  `test_permissions.py` (40-cell matrix + sharing rules).
- Docs: README sections for schema/auth/endpoints/running/tests rewritten; `USER_GUIDE.md` rewritten
  for the auth flow; `examples/curl_requests.md` removed (duplicated the guide).

**Bugs I introduced and caught during this phase**
- `document.updated_at = func.now()` would leave a SQL expression on the object after commit
  (`expire_on_commit=False`) → replaced with `datetime.now(UTC)`.
- 403 message read "you are a editor" → "your role is editor".

**Verified**
| Check | Result |
|---|---|
| `pytest --cov --cov-fail-under=85` (SQLite) | **108 passed**, coverage **98.07%** |
| same suite with `TEST_DATABASE_URL` → Postgres 16 | **108 passed** |
| Mutation check: 6 security checks broken one at a time (role rank, membership scoping, CSRF, token type, last-owner guard, rate limit) | **6/6 made the suite fail**; files restored, suite green after |
| `alembic upgrade` → seed legacy rows → `upgrade head` → `downgrade base` → `upgrade head` → `alembic check` (SQLite and Postgres) | backfill `owner|old@x.com|!unusable`; no server default left on `password_hash`; no model drift |
| `docker compose up --build api` | image builds, migrations run, `/api/health` ok, process runs as `appuser` |
| curl flow on live server | cookie write w/o header → 403; with header → 201; outsider → 404; viewer edit → 403 |
| Every `bash` block in `USER_GUIDE.md` executed in order against a live server | all responses match the guide |
| `ruff check .` / `ruff format --check .` | clean |

**Known limits (documented in ADR 0001):** logout doesn't revoke copied tokens; rate limiter is per process;
owners can tell whether an email is registered when sharing.
**Still open from audit:** B2, B3, B4, B8 (Phase 3). Phase 2 not committed yet.

## 006 — 2026-11-22 — Phase 2 pushed; Phase 3: versioning correctness

**Pushed:** owner asked to push to GitHub at the end of every phase. Phase 1+2 commits pushed
(`76c18e1..c9d8f3b`). Checked first: no AI attribution in any commit message or tracked file.
CI run `44993011933` on `c9d8f3b`: **success**.

**Red first (Prove-It).** `tests/test_version_regressions.py` written before any fix, run on the old code:

| Test | SQLite (old) | Postgres (old) |
|---|---|---|
| B2 numbers never reused | FAIL `assert 2 == 3` | FAIL |
| B3 last version can't be deleted | FAIL `assert 200 == 409` | FAIL |
| B4 8 concurrent saves | skipped (needs row locks) | FAIL `[500, 201, …, 500]` — confirms B4, which was only inferred from code before |

**Changed**
- `document_versions`: `content_hash` (sha256), `word_count`, `change_note` (≤500, trimmed), `source`
  (`manual|restore|upload`, CHECK), `restored_from`, `deleted_at`, `deleted_by`. Migration `0003`
  backfills hash and word count.
- `app/services/versions.py` rewritten around three invariants: numbers only grow (`MAX` over all
  versions incl. deleted), soft delete only and ≥1 live version, `SELECT … FOR UPDATE` on the document
  row for every save/delete. Unique-constraint clash → 409 instead of 500.
- New `GoneError` (410): fetching, comparing or restoring a deleted version; deleting twice.
- Endpoints: `GET /documents/{id}/versions/{n}` (full content), `POST …/versions/{n}/restore`,
  `GET …/versions?include_deleted=true`. History list now returns summaries **without content**
  (editor name, hash, word count, source, note, deletion info).
- Detail `version_count` / `latest_version` count live versions only.
- CI: new `backend-postgres` job (Postgres 16 service): `alembic upgrade → downgrade base → upgrade → check`, then the full suite.
- Docs: README schema/invariants/endpoints; USER_GUIDE sections 4–7.

**Test changes**
- `test_content_whitespace_is_preserved_exactly` now reads content from `GET /versions/1` because the
  list no longer includes content (assertion unchanged).
- New `tests/test_versioning.py` (16 tests); permission matrix gains "get one version" (viewer+) and
  "restore version" (editor+).

**Verified**
| Check | Result |
|---|---|
| Regression tests after fix, Postgres | B2, B3, B4 **PASSED**; B4 repeated 3× — passed each time |
| `pytest --cov` (SQLite) | **132 passed, 1 skipped** (B4), coverage **98%** |
| Full suite on Postgres 16 | **133 passed** |
| Mutations, one at a time (row lock removed [on Postgres], hard delete, numbering ignores deleted, last-version guard off, list shows deleted, deleted readable, restore unmarked) | **7/7 made the suite fail**; `versions.py` restored byte-for-byte (shasum) |
| Migration 0003 with a seeded legacy row, SQLite and Postgres: upgrade → downgrade → upgrade → `alembic check` | backfill `word_count=5`, hash `cf13f4ac…` = `shasum -a 256` of the content; no drift |
| Every `bash` block in USER_GUIDE.md run against a live server | matches the documented responses |
| `ruff check` / `ruff format --check` | clean |
| B8 | `grep -rn "\.versions\b" app/` finds no use of the relationship |

**Note:** the new CI job is validated as YAML locally; its first real run is on this push.

## 007 — 2026-11-22 — Phase 4: structured diff, search and pagination

**CI for Phase 3 push** (`ef73400`, run `44993754153`): `backend` success, `backend-postgres` success —
the B4 concurrency test now runs in CI.

**Changed**
- `app/utils/diff.py`: `diff_documents()` → side-by-side `rows` (`equal|insert|delete|replace|skip`, 1-based
  line numbers per side), word-level `old_segments`/`new_segments` for `replace` rows, `whitespace_only`,
  `stats` (lines added/removed/changed, words added/removed), optional `context` collapsing.
  Tokenizer: `\w+|\s+|[^\w\s]` (Unicode), so segments rebuild each line exactly.
  Line and word matching use `autojunk=False`. A whitespace-only match between two changes is
  absorbed so "1 year" → "2 years" is one change. `build_unified_diff` / `has_meaningful_changes` kept.
- `GET /documents/{id}/compare`: adds `rows`, `stats`, `version_1_meta`, `version_2_meta`, `context` (0–50).
  `before`, `after`, `changes`, `has_meaningful_changes` unchanged.
- `app/services/documents.py`: one query (`_summaries_for`) for list and detail: membership join,
  live-version stats subquery, latest version join, creator join. `search_documents()` adds `ILIKE` on
  title + latest live content with `%`, `_`, `\` escaped; role filter; sort `updated_at|created_at|title`
  (title via `lower()`); `limit` 1–100, `offset` ≥ 0; total counted from the filtered query.
- **Breaking:** `GET /documents` returns `{items, total, limit, offset}` instead of a list. Document responses
  gain `created_by_name`, `latest_version`, `version_count`, `word_count`.
- `pyproject.toml`: tests may use seeded `random` (ruff S311).
- Docs: README comparison + search sections and endpoint table; USER_GUIDE sections 5–6.

**Tests:** written before the engine and run red (`ImportError: cannot import name 'diff_documents'`).
First green run: 4 failures.
- 2 were wrong expectations in my tests: the blank-line fixture already ended in a newline, so
  appending `"\nNew…"` really inserts two lines; and 10 unchanged lines with 2 lines of context
  collapse to 8, not 10. Fixed the tests.
- 2 were a real engine gap: words split around a matched space ("1", " ", "year"). Fixed in the
  engine (whitespace absorption).
New files: `tests/test_diff_engine.py` (27, incl. a 300-case seeded invariant test: rows rebuild both
documents, line numbers are contiguous, segments rebuild each line, stats equal row counts) and
`tests/test_document_list.py` (22). Adjusted for the new list shape: three `.json()` → `.json()["items"]`
in `test_permissions.py`; the 500 test patches `search_documents`. Assertions unchanged.

**Mutation testing found two weak tests**
- Turning line autojunk on survived: my blank-line example doesn't trigger difflib's junk heuristic.
  A random search (400 trials) found autojunk adding up to 393 wrong changed lines. Added a
  deterministic case: 400 lines over 20 repeated headings, one edit → 1 changed row
  (autojunk: 200). Now caught.
- Dropping `lower()` from title sort survived: the titles sorted the same either way. Added
  "Delta" (byte order: Apple, Delta, banana). Now caught on SQLite. On Postgres (`en_US.utf8`
  collation) the result is identical with or without `lower()`, so nothing can catch it there.
  `lower()` stays for SQLite and `C`-collation databases.

**Verified**
| Check | Result |
|---|---|
| `pytest` (SQLite) | **185 passed, 1 skipped** (B4), 5 runs in a row; coverage **98%** |
| Full suite on Postgres 16 | **186 passed**, 5 runs in a row (after the timestamp fix below) |
| Mutations (wildcard escaping [Postgres], stats incl. deleted, content not searched, total=0, no space absorption, autojunk on, whitespace flag off, context ignored, title sort case-sensitive [SQLite]) | **all caught** (2 only after strengthening the tests, above) |
| SQL statements per `GET /documents` (SQLAlchemy event counter) | **3** with 1 document and with 25 (no N+1); versions list: 4 |
| USER_GUIDE run against a live server | compare shows insert segment `"2 years"`; search `q=contract` finds the document by its text |
| `ruff check` / `ruff format --check` | clean |

**Flaky failure — investigated, original not reproduced, two latent defects fixed**
- A final Postgres run reported `1 failed, 185 passed`. The rerun was green; 6 more full runs and
  40 runs of the timing-sensitive tests were green too. I didn't capture which test failed (no `-rf`),
  so **the root cause is not proven**. From here on, suite runs use `-rf`.
- Found while investigating:
  1. `documents.updated_at` came from two clocks: the database `now()` on insert, Python's clock on edit
     and delete. Measured skew host↔container: about −0.6 ms.
  2. `test_new_version_bumps_document_updated_at` compared ISO strings. Pydantic drops the fraction when
     microseconds are 0, and `"…59Z"` sorts after `"…59.5Z"`. Now compares parsed datetimes.
- First fix: use the database `now()` everywhere. Checked my Phase 2 assumption first: SQLAlchemy
  **does** expire an attribute set to a SQL expression after commit and reloads a real datetime, so my
  Phase 2 note ("leaves a SQL expression on the object") was wrong. This fix then failed
  `test_default_sort_is_most_recently_updated_first` on SQLite, because `CURRENT_TIMESTAMP` has
  one-second resolution and the three writes tied.
- Final fix: the app is the single clock. `models.utcnow()` is the Python `default` / `onupdate` for all 5
  timestamp columns and is used for edits and soft deletes. `server_default=now()` stays for raw-SQL
  inserts. No schema change (`alembic check` clean on SQLite and Postgres).

## 008 — 2026-11-22 — Phase 5: file upload (PDF, DOCX, TXT)

**CI for Phase 4 push** (`11353b9`, run `44995869184`): `backend` success, `backend-postgres` success.

**Checked before writing code** (the code under test is the parsing of untrusted files)
- python-docx 1.2.0: `docx/oxml/parser.py:19` builds `etree.XMLParser(remove_blank_text=True, resolve_entities=False)` → no XXE.
- pypdf 7.1.1: has `is_encrypted`, decompression limits (`ZLIB_MAX_OUTPUT_LENGTH`, …, `LimitReachedError`).
- AES-encrypted test PDFs need the `cryptography` package; used RC4-128 for the fixture (the server
  refuses any encrypted PDF without decrypting, so the algorithm doesn't matter).

**Changed**
- Deps: `python-multipart==0.0.34`, `pypdf==7.1.1`, `python-docx==1.2.0`.
- `app/utils/extract.py`: type from magic bytes (`%PDF-`, `PK\x03\x04`, NUL ⇒ binary) and must match the
  extension (else 415); PDF: refuse encrypted / > 500 pages / damaged / no text; DOCX: sum of uncompressed
  sizes ≤ 50 MB checked before python-docx opens it, paragraphs and tables in body order; TXT: UTF-8 (BOM ok).
  Text normalized (CRLF → LF, trailing spaces, ≤ 1 blank line in a row). `safe_filename` keeps the base name
  (POSIX and Windows separators), drops control characters, caps at 255.
- `app/api/routes/uploads.py`: `POST /documents/upload` (title defaults to the file name),
  `POST /documents/{id}/versions/upload` (editor+, `change_note`). Plain `def` routes, so DB work and parsing
  run in FastAPI's threadpool. I first wrote them `async`, which would have blocked the event loop on the
  synchronous DB calls, and changed it before running anything.
- `app/main.py`: middleware returns 413 when `Content-Length` > limit + 64 KB, before the body is parsed;
  the route also caps the bytes it reads (no `Content-Length` case).
- `max_upload_bytes` setting (10 MB, `.env.example`); `document_versions.source_filename` (migration `0004`).
- Docs: README "File Upload" + endpoints; USER_GUIDE section 8.

**Tests** (`tests/files.py` builds real PDFs, DOCX, encrypted and blank PDFs and a zip bomb in memory)
- Written first; red with `ModuleNotFoundError: app.utils.extract`.
- Wrong assumptions in my tests, fixed:
  1. Expected message text "does not match"; the code says "do not match".
  2. A NUL in a multipart filename: httpx percent-encodes it, so the server got `Lease%00.txt`.
     Control-character stripping is now tested on `safe_filename` directly; the API test covers
     POSIX, Windows and absolute paths.
- Coverage gap found myself: the 413 test stayed under the middleware's allowance, so it only exercised the
  route check. Added a test that fails if the route runs; disabling the middleware check makes it fail.

**Verified**
| Check | Result |
|---|---|
| `pytest --cov` (SQLite) | **228 passed, 1 skipped**, coverage **98%** (`extract.py` 97%) |
| Full suite on Postgres 16 | **229 passed** |
| Mutations (mismatch allowed, encrypted accepted, zip-bomb check off, page cap off, binary as txt, paths kept, text cap off, route size check off, blank-line collapse off, middleware off) | **10/10 caught** |
| Migration 0004 up → down → up → `alembic check`, SQLite and Postgres | clean, no drift |
| Live server + curl `-F` with generated files | PDF → doc 201; DOCX with table → v2 201 (`source_filename` kept); scan → 422; disguised `.pdf` → 415; 11 MB → 413 in 0.5 ms |
| Whole USER_GUIDE run against a live server | upload step → version 4 as documented |
| `ruff check` / `ruff format --check` | clean (S108 on a test filename marked as a false positive) |

## 009 — 2026-11-22 — Review of the backend (Phases 1–5) before Phase 6

Reviewed ref `f617336` (clean tree, equals `origin/main`; CI run `44997621191` green on both jobs).
Scope `76c18e1..f617336`: 46 files under `app/` and `migrations/`, +2385 / −672. Every source file read in full.
Each finding below was confirmed by an experiment, not only by reading.

| # | Severity | Finding | Evidence |
|---|---|---|---|
| R1 | **Critical** (also in the original code) | Request bodies have no size limit before parsing. FastAPI reads the body before auth dependencies run, and the upload guard only checks a declared `Content-Length`. Unauthenticated chunked requests are read in full. | 300 MB chunked JSON to `/api/auth/login`, no auth: server RSS 149 → **1094 MB**, then 422. 60 MB chunked multipart to `/api/documents/upload`, no auth: fully read, then 401. |
| R2 | Required | Deleting a document loads every version (full `content`) and deletes them one row at a time (ORM cascade, no `ON DELETE CASCADE`). | SQL trace for a 30-version document (100 KB each): `SELECT document_versions.id, …, content, …` then per-row `DELETE … WHERE id =`. |
| R3 | Required (test gap) | CSRF check is only tested on POST. | Mutations exempting DELETE or PATCH from the check: **228 passed** (survived). |
| R4 | Consider → Phase 7 | Behind a proxy that isn't on localhost, `request.client.host` is the proxy's IP. All users then share one login rate-limit bucket, and 10 bad passwords lock an email out for everyone for 15 min. | uvicorn `--forwarded-allow-ips` defaults to `$FORWARDED_ALLOW_IPS` / 127.0.0.1; Dockerfile sets neither. |
| R5 | Consider → Phase 7 | PDF/DOCX parsing has no CPU time limit; a crafted file can occupy a worker thread. pypdf only caps decompression. | Code reading (`app/utils/extract.py`); not reproduced. |
| R6 | Nit | `DocumentDetailResponse = DocumentResponse` alias has no users (dead code). | `grep -rn DocumentDetailResponse app tests` → only its definition. |
| R7 | Nit | `uploads.py` imports `respond_to_version_result` from another route module. | `app/api/routes/uploads.py:9`. |
| R8 | FYI → Phase 7 | No security headers (`X-Content-Type-Options`, `Referrer-Policy`, …). | Already planned. |

**Checked and fine:** authorization on every document route (outsider → 404; 17 tests fail if it becomes 403);
last-owner guards; password check; token expiry; `alg=none`; LIKE escaping; N+1 (3 statements per list);
no secrets in code; `pip-audit -r requirements.txt` → **No known vulnerabilities found**; `ruff` S-rules clean.
Mutations run in this review: 7 (5 caught, 2 survived → R3).

**Status:** findings only; nothing changed in code yet.

## 010 — 2026-11-22 — Review fixes R1, R2, R3, R6, R7

Owner said "Fix them now". Regression tests written first (`tests/test_review_fixes.py`): R1 and R2 tests
**failed** on the old code. The R3 tests passed, because the CSRF code was correct; they exist to catch the
two mutations that survived the review, and now do.

**R1 — request body cap (Critical)**
- First approach: FastAPI 0.165's built-in `max_body_size`, which I found in its source (`fastapi/_body_limit.py`).
  Rejected after testing: its middleware sits outside all user middleware (`build_middleware_stack`) and
  answers a *declared* oversized body with Starlette's plain-text `Content Too Large`, breaking the API's
  error format (test failed with `JSONDecodeError`).
- Also checked: FastAPI turns any exception raised while it parses the body into `400 "There was an error
  parsing the body"` but re-raises `HTTPException` (`fastapi/routing.py`). So the custom middleware raises
  Starlette's `HTTPException(413)`.
- Final: `app/core/limits.py` `BodySizeLimitMiddleware` (pure ASGI). It refuses a declared `Content-Length`
  over the limit without reading anything, and counts streamed bytes (chunked) and stops at the limit.
  Limits: uploads `MAX_UPLOAD_BYTES` + 64 KB multipart room; everything else `MAX_JSON_BYTES` = 9 MB
  (≥ 2,000,000 × 4-byte UTF-8 + framing; test sends 2,000,000 emoji → 201).
  It runs inside CORS, so a 413 carries CORS headers (tested). It replaces the Phase 5 Content-Length-only middleware.
- My test mistake: a "9.5 MB upload" of `"word "` extracts to 9.5 M characters, over the 2 M content limit,
  so 422 was correct. Replaced with a file that's mostly blank lines (normalized away).

**R2 — cascade delete:** `document_versions.document_id` → `ON DELETE CASCADE`; `passive_deletes=True` on
`Document.versions` / `.members`. Migration `0005` replaces the FK (Postgres name `document_versions_document_id_fkey`,
read from `pg_constraint`; SQLite via a batch naming convention).
**R3:** CSRF test for POST version, PATCH title, DELETE version, DELETE document, POST restore (refused
without the header, allowed with it).
**R6:** removed unused `DocumentDetailResponse`. **R7:** `respond_to_version_result` → `app/api/version_responses.py`.
**R4, R5, R8** → added to Phase 7 in PLAN.md.

**Verified**
| Check | Result |
|---|---|
| `pytest --cov` (SQLite) | **240 passed, 1 skipped**, coverage **98%** (`limits.py` 98%), before the last no-read test (+1) |
| Full suite on Postgres 16 | **241 passed** |
| Mutations: DELETE/PATCH exempt from CSRF (survived in the review), streaming count off, declared check off, uploads get JSON limit, `passive_deletes` off, limiter removed | **7/7 caught**. The declared-check mutation survived at first (the streaming count still produced a 413); added an ASGI-level test that fails if the body is read. |
| Live uvicorn, no auth: 60 MB chunked multipart, 300 MB chunked JSON | both **413 immediately**; server RSS **146 → 155 MB** (review: 149 → 1094 MB) |
| Live: declared 50 MB JSON | 413; normal register still 201 |
| Migration 0005, SQLite and Postgres, with rows | after upgrade a raw `DELETE FROM documents` cascades (2 → 0 versions); after downgrade it's refused again (FK error); `alembic check` clean |
| `ruff check` / `ruff format --check` | clean |
| Final runs after all edits | SQLite **241 passed, 1 skipped**; Postgres **242 passed** |

## 011 — 2026-11-22 — End of session: where to resume

**State:** Phases 0–5 and the review fixes are done, committed and pushed. `main` = `origin/main` = `71e1ff4`
(15 commits since the original `76c18e1`). CI run `44998908950` green on both jobs. Working tree clean.
Tests: SQLite 241 passed + 1 skipped (Postgres-only concurrency test); Postgres 242 passed.

**Start here next session → Phase 6: notifications + audit log** (PLAN.md §7)
1. `notifications` table (user_id, document_id, kind, message, read_at, created_at); a meaningful new
   version notifies every member except the editor. Also notify on "shared with you" and "role changed".
   Replace the log-only `app/notifications/notification_service.py` (still uses naive local time).
2. `activity_events` table, append-only (document_id, actor_id, action, details JSON, created_at), written
   in the **same transaction** as the action: create, version, restore, upload, rename, delete version,
   member add/change/remove.
3. Endpoints: `GET /notifications`, `GET /notifications/unread-count`, `POST /notifications/{id}/read`,
   `POST /notifications/read-all`, `GET /documents/{id}/activity` (viewer+). Paginate both lists.
4. Migration `0006`; tests written first; mutation checks; run on SQLite and Postgres; update README,
   USER_GUIDE, PLAN, LOG; commit and push (owner wants a push at the end of every phase).

**Then:** Phase 7 (now includes review items R4 proxy IPs for the rate limit, R5 parse time limit,
R8 security headers), Phase 8 design direction with impeccable + 21st MCP (owner reviews the look),
Phase 9 React + Vite + TS frontend, Phase 10 verification and launch.

**How to pick up the environment**
- Python 3.12 venv in `.venv` (the Mac's default Python 3.15 isn't used): `source .venv/bin/activate`.
- Postgres: `docker compose up -d db` (host port **5434**). The test DB `sldm_test` already exists inside
  that container; if the volume was removed, recreate it with
  `docker exec smart-legal-document-manager-db psql -U postgres -c "CREATE DATABASE sldm_test"`.
- Checks before every commit: `ruff check . && ruff format --check .`, `pytest --cov` (SQLite), and
  `TEST_DATABASE_URL=postgresql+psycopg://postgres:postgres@localhost:5434/sldm_test pytest` (Postgres).
- Commit rules: authored by the owner only; no co-author trailers and no mention of AI tools in
  commit messages or files. Check unpushed messages and tracked files for both before every push.

**Open decisions for the owner:** none pending. Known limits are listed in ADR 0001 and PLAN.md §7.

## 012 — 2026-11-23 — Phase 6: notification inbox and activity log

**Resumed from LOG 011.** Checked first: `main` = `origin/main` = `8842701`, CI green, Docker 29.2.0 up,
Postgres container running, `sldm_test` exists, `.venv` Python 3.12.16, baseline 241 passed + 1 skipped.

**Changed**
- Models: `ActivityEvent` (document_id ON DELETE CASCADE, actor_id, action, `details` JSON/JSONB, created_at;
  index `(document_id, created_at)`; `before_update` / `before_delete` listeners raise `PermissionError`,
  so it's append-only) and `Notification` (user_id CASCADE, document_id **SET NULL**, actor_id, kind CHECK,
  message, version_number, read_at; indexes `(user_id, created_at)`, `(user_id, read_at)`).
- `app/services/activity.py` (`record`, `list_activity`) and `app/services/notifications.py` (`notify`,
  `other_member_ids`, list / unread count / mark read / mark all). Both only *add* rows; the action's own
  commit saves them, so failed actions leave nothing behind.
- Recorded in: create (incl. upload source and file name), new version / restore (`meaningful`, note,
  source, restored_from), soft delete, rename (from → to; no-op renames aren't recorded), member
  added / role changed (no-op changes aren't recorded) / removed (`left` when self).
- Notifications: meaningful version → other members; shared / role changed / removed (not on leaving) →
  that member; document deleted → other members (survives via SET NULL).
- Removed `app/notifications/notification_service.py` (log-only) and the `BackgroundTasks` plumbing;
  `respond_to_version_result` is now just the 200/201 decision.
- Endpoints: `GET /documents/{id}/activity` (viewer+, paginated), `GET /notifications` (`unread_only`,
  paginated, with `unread`), `GET /notifications/unread-count`, `POST /notifications/{id}/read` (idempotent;
  someone else's → 404), `POST /notifications/read-all`.
- Migration `0006`: both tables + backfill of `document.created`, `version.created` / `version.restored`
  and `version.deleted` from existing rows (`"backfilled": true`). Membership history before this phase
  wasn't recorded and can't be reconstructed.
- **Bug found by a new test:** SQLite returned naive timestamps (`…798459`, no `Z`) while freshly written
  values serialized as `…798459Z`. Browsers read naive ISO times as local time. New `UTCDateTime` column
  type (all 9 timestamp columns) always returns aware UTC and refuses naive input; test checks every
  timestamp the API returns carries a zone. No schema change (`alembic check` clean).
- Docs: README "Notifications and Activity Log", schema rows, endpoint rows; USER_GUIDE section 9.

**Tests:** written first and run red (`ImportError: cannot import name 'ActivityEvent'`). The two original
tests that read the server log (`test_trivial_change_…`, `test_meaningful_change_…`) now check another
member's inbox instead; same intent (trivial edits are quiet, real ones notify). New file
`tests/test_activity_and_notifications.py` (25 tests).

**Mutation testing (13)** — all caught in the end:
- "leaving notifies" survived at first: my test looked at the owner's inbox, but a leave notification would
  go to the person leaving. Fixed the test to check the leaver's inbox.
- "no flush before delete" survived on SQLite **and** Postgres: the flush I added was unnecessary (the unit
  of work already inserts notifications before deleting the document). Removed the line.
- Caught: editor notifies themselves, whitespace edits notify, restore logged as create, append-only guard
  off, marking others' notifications, unread filter ignored, re-read overwrites `read_at`, naive timestamps
  returned, version delete not logged, document delete notifies nobody.

**Verified**
| Check | Result |
|---|---|
| `pytest --cov` (SQLite) | **265 passed, 1 skipped**, coverage **98%** |
| Full suite on Postgres 16 | **266 passed** |
| Migration 0006 with a seeded legacy document (v2 by another user and soft-deleted, v3 restored), SQLite and Postgres | 4 backfilled events with the right actors: `document.created` Ann, `version.created` Ben, `version.deleted` Ann, `version.restored` Ann (restored_from 1); downgrade → upgrade → `alembic check` clean. (My first Postgres seed failed on an untyped `NULL` in a `UNION`; re-seeded with separate inserts.) |
| Whole USER_GUIDE on a live server | Alice: 3 unread ("Bob saved version 2/3/4 of “Service Agreement”."), read-all → `{"updated": 3}`, activity 5 events. Running it showed my guide text named the wrong person for the restore; corrected. |
| `ruff check` / `ruff format --check` | clean |

**Next: Phase 7 — hardening & ops** (PLAN.md §7): R4 proxy IPs for the login rate limit, R5 CPU time limit
for file parsing, R8 security headers, request IDs + JSON logs, `/health` checks the DB, seed script with
demo data, docker-compose with the frontend later, CI additions, code review pass.

## 013 — 2026-11-23 — Agent skills studied; record corrected; Phase 7 spec drafted

**Owner asked:** go through the agent skills carefully, use the correct ones for this project, then
start Phase 7.

**Read in full:**
- All 26 `SKILL.md` files of the agent-skills plugin (v0.6.17).
- The reference checklists `definition-of-done`, `orchestration-patterns`, `security-checklist` and
  `observability-checklist`.
- The 5 agent definitions (`code-reviewer`, `security-auditor`, `test-engineer`,
  `accessibility-auditor`, `web-performance-auditor`).

**Correction to the record:** `PLAN.md` §8 listed skills as used in Phases 0–6 that were never
loaded. Only five were loaded and followed: `using-agent-skills`, `git-workflow-and-versioning`,
`security-and-hardening`, `test-driven-development` and `code-review-and-quality`. §8 now has the
accurate table and a forward map of which skill governs which remaining work. Specific gaps it names:
- `interview-me`: Phase 0 asked 4 questions in one batch.
- No spec or approval gate per phase.
- Library behavior was verified from installed source rather than cited official docs.
- The evidence of the Phase 4 flaky failure was not preserved.
- No doubt-driven fresh-context reviews were run.

**How Phase 7 starts as a result:** spec-driven-development requires a written spec approved by the
owner before any code, and says to stop after writing it. Drafted
`docs/specs/phase-7-hardening.md` (delta spec). It contains:
- Objective, current behavior, assumptions.
- 14 tasks in 5 slices, each with acceptance criteria, a verification step and files.
- Checkpoints, proposed `CONSTRAINTS.md`, an out-of-scope list and 3 open questions.

Gaps the skills exposed that are now Phase 7 tasks:
- No rules file and no written quality bar (context-engineering, constraint-driven-development).
- No external CI checks (pip-audit, gitleaks).
- JWT without `iss`/`aud` (security checklist).
- No on-call questions, request IDs or RED metrics (observability).
- API naming and retry-safety never decided (api-and-interface-design).
- No changelog (documentation-and-adrs).
- No performance baseline (performance-optimization).

**Environment facts checked:** `gemini`, `codex`, `gitleaks`, `osv-scanner`, `semgrep`, `mypy` are not
installed. So cross-model doubt reviews can only be manual, and the scanners will run in CI.

**Slip caught before it shipped:** while writing the coverage ratchet I typed "97.92%" before reading
the measurement. The measured value is **98.07%** (`coverage json`, 265 passed + 1 skipped). Corrected
in the spec before saving this entry.

**Status:** spec awaiting owner approval. No code changed. Docs changes (PLAN §8, spec, this entry) uncommitted.

**Approved:** owner approved the Phase 7 spec on 2026-11-23. The spec already holds the plan and task
list (14 tasks with acceptance criteria, verification and files, plus checkpoints), so it serves as the
planning-and-task-breakdown output. Open questions 1 (CI DB password stays) and 3 (`prometheus-client`)
follow the spec's proposals; question 2 (account deletion/export) will be asked at the Slice A+B checkpoint.

## 014 — 2026-11-24 — Phase 7 Slices A–D (T1–T11)

Spec: `docs/specs/phase-7-hardening.md` (approved 2026-11-23). This entry records what was done,
what was measured and where the work differed from the spec.

**Commits:**

| Task | Commit | What |
|---|---|---|
| T1 | `d02e183` | `AGENTS.md`, `CONSTRAINTS.md`, `.constraintsignore`, `scripts/floor_guard.py` and its tests |
| T2 | `2f459d5` | CI `security` job: pip-audit 2.10.1, gitleaks v8.28.0 (redacted), floor guard; Dependabot |
| T3, T4 | `bf1c4da` | Security headers (R8); `FORWARDED_ALLOW_IPS`, `--proxy-headers`, no `Server` header (R4) |
| T5 | `6478e67` | JWT `iss` and `aud` required and checked |
| T1 fix | `2987d0c` | Floor guard: an edited assertion is not a removed one (count-based) |
| T7 | `51320a6` | Request IDs, one JSON access line per request, named events, `request_id` in error bodies |
| T8 | `3af903c` | `/health/live`, `/health/ready` (`SELECT 1`, 503), `/metrics` (RED, bounded labels) |
| T9 | `c6cd9de` | ADR 0002 (API contract, retry safety); README endpoint table checked against OpenAPI |
| T1 fix | `2bc0823` | Floor guard: one suppression line may cite an exception row (`[W3]`) |
| T6 | `217001f` | PDF/DOCX parsing in a confined worker process (R5) |
| T10 | `7a31e86` | `scripts/seed.py` demo data, README section |
| T11 | `df64fa3` | `scripts/bench.py`, `PERF.md` baseline |

**Deviations from the spec, and why:**
- T2: the CI failure cases (a vulnerable pin, a planted secret, a removed assertion) were proven
  locally with the same commands, not on a throwaway branch, so no planted secret was ever pushed.
- T2: the official gitleaks action (v3) has no redaction setting, so CI runs the pinned CLI
  container with `--redact`.
- T4: the uvicorn docs were unreachable (DNS failure, then 503). Proxy-header behavior was read in
  the installed uvicorn 0.54 source instead.
- T5: breaking "alg=none allowed" survived. It is an equivalent mutant: PyJWT refuses `alg=none`
  whenever a key is supplied. The test stays, as documentation of the rule.
- T6: the spec says "a timeout returns 422". Added: `503 busy` when all 4 parse slots stay taken
  for 5 s (the server, not the file, is the problem). Three adversarial review cycles instead of one.
- T6: the page-limit upload test uses a real 501-page PDF; patching the limit in the test process
  can't reach the worker.
- T1: the floor guard flagged documentation and its own `noqa` lines. Pattern rules now apply to
  code files only, and a suppression line may cite an exception row; rows W3–W5 were added.
- T6 coverage: moving the parsers into a subprocess dropped measured coverage to 92%, because
  coverage can't see a process that may not write files and exits with `os._exit`. The floor was
  not lowered: `tests/test_parse_worker.py` tests the worker's functions in-process, and five more
  tests cover the new runner branches. Coverage is back to 97.92% (floor 97.5%).

**Deliberate breaks (each guard broken once; the suite must fail):**

| Task | Breaks | Result |
|---|---|---|
| T1 | skips not detected; min direction inverted; cannot-run reads as clean; any exception row accepted | 4/4 caught |
| T3, T4 | HSTS outside production; API gets the docs CSP; no `no-store`; production trusts every proxy; middleware removed | 5/5 caught |
| T5 | expiry, token type, issuer, audience unchecked | 4/4 caught; `alg=none` equivalent (above) |
| T7 | incoming ID not validated; incoming ID ignored; ID not echoed; unhandled error not answered; raw paths as routes; user id missing from access line; ID missing from error body | 7/7 caught |
| T8 | unknown methods as labels (**survived**; test added, then caught); raw status codes; scrapes counted; token ignored; readiness skips the DB; metrics never recorded | 6/6 after the new test |
| T6 | no concurrency cap; reply size uncapped (**survived**, see below); no deadline; truncated reply accepted; server env leaks; worker runs in server cwd; worker's children survive; pages unchecked; worker text reaches users; worker imports from its cwd; oversized header accepted; reply decoded outside the slot; waiting reply dropped at deadline; worker may fork; worker may write files; surrogates crash the reply | 16/16 after the fix |
| T10 | seed runs in production; seed not idempotent | 2/2 caught |

- "Reply size uncapped" survived because the test matched `"too long"`, which the deadline's
  message ("took too long") also contains. Both tests now match their exact message, and the flood
  test has a 3 s deadline: uncapped, it first ran the test process out of memory (exit 137).
- From this entry on, breaks run in a throwaway copy of the repository in the scratchpad. A script
  applies each break to the copy, runs the tests there and hashes the real files before and after.
  The reason: an in-place run interrupted on 2026-11-24 left one break (`cwd="/"` removed) in
  `extract.py`. It was found by comparing with the backup, restored, and the tests rerun.

**T6 review cycles (doubt-driven-development).** Each cycle gave a fresh-context reviewer only the
code and the contract. The owner skipped the cross-model option in cycles 1 and 2. After cycle 3
the owner asked to stop the review cycle, and I triaged cycle 3 myself.

Cycle 1 (first design used `multiprocessing`):

| # | Finding | Class |
|---|---|---|
| 1 | Unbounded reply can exhaust server memory; no memory limit on macOS | Actionable |
| 2 | A crash mid-reply raises `OSError`; start-up failures escape as 500 | Actionable |
| 3 | A failed start can leak file descriptors and a zombie | Actionable |
| 4 | multiprocessing's resource-tracker process stays | Contract misread (no *per-request* child was meant) |
| 5 | Threads reaping each other's children could kill a reused PID | Actionable |
| 6 | `exc.message` might not exist | Noise (`AppError` sets it) |
| 7 | Start-up time not counted against the timeout | Actionable |
| 8 | Server unpickles the child's reply; child inherits `SECRET_KEY` and `DATABASE_URL` | Actionable, security |
| 9 | Child imports FastAPI and the app, using its memory allowance | Actionable |
| 10 | No cap on concurrent parsers | Actionable |
| 11 | Spawn re-runs `__main__`; daemon callers fail | Actionable (removed by the redesign) |

Response: a plain subprocess (file on stdin; JSON header and text on stdout; no pickle), a scrubbed
environment, a worker module that imports nothing from the app, reason codes mapped to the server's
own messages, a byte-capped read with one deadline, `with Popen`, and a 4-slot semaphore.

Cycle 2:

| # | Finding | Class and response |
|---|---|---|
| 1 | Waiting for a slot eats the parse deadline | Actionable: separate 5 s slot wait (503); the deadline starts after it |
| 2a | No framing, so a truncated reply counts as success | Actionable: the header carries the body `length` |
| 2b | A worker that can't start looks like a bad file | Trade-off: indistinguishable from outside; start-up is proven by tests on every platform we run |
| 3 | Malformed replies cause 500s | Actionable |
| 4 | Thread, selector and subprocess failures escape as 500 | Actionable: all map to 503 |
| 5 | Cap counted in characters, not bytes | Actionable: bytes on both sides |
| 6 | Slot waiters hold Starlette's shared thread pool | Partly fixed (short wait); trade-off recorded |
| 7 | A compromised parser has the server's privileges | Actionable parts: own process group, NPROC 0, FSIZE 0, CORE 0, NOFILE 64, `cwd="/"`. Trade-off: same uid, so the parent's `/proc` entry is readable. Partly a contract misread: the container runs as non-root `appuser` |
| 8 | Package `__init__` files might load secrets | Noise: both are empty |
| 9 | Four 1 GiB workers can trigger the OOM killer | Actionable: `oom_score_adj` 1000. Trade-off: no memory limit on macOS |
| 10 | Slow interpreter exit can lose a complete reply | Actionable: stop reading once complete; the worker calls `os._exit` |
| 11 | Float `cpu_seconds`, `ValueError` in the writer, lone surrogates | Actionable (small) |

Cycle 3:

| # | Finding | Class and response |
|---|---|---|
| 1 | Server memory pressure or CPU contention shows as 422 "damaged" | Trade-off: an OOM kill and the CPU-limit kill look the same from outside. Container sizing (about 4 GiB plus the API) documented in the README |
| 2 | Reply decoded after the slot is released, so 4 slots don't bound memory | Actionable: decoded inside the slot |
| 3 | A malformed header is re-parsed on every chunk while holding the GIL | Actionable: header capped at 4 KB and rejected at once |
| 4 | `BrokenPipeError` from `Popen.__exit__` replaces the result | Actionable: the writer is joined before stdin is closed. The race did not reproduce on macOS in 5 tries, so its test passed before the fix too; kept as a guard |
| 5 | A reply already waiting at the deadline is dropped | Actionable: one last non-blocking read, capped at 1 MiB |
| 6 | `MemoryError` while decoding is a 500; bad internal arguments | `MemoryError` actionable (now 503); arguments noise (internal constants) |
| 7 | `python -m` puts `/` first on the import path; `__init__` files run first | Path actionable (`-P`); `__init__` noise (both empty) |

Cycle-3 fixes were written test-first: 5 of the 6 new tests failed before the fix (#4 above is the
exception).

**Known trade-offs carried forward:**
- The worker runs as the server's uid.
- No memory limit on macOS (development only).
- Parse waits share Starlette's thread pool.
- The slot limit is per server process (N uvicorn workers = N×4 parsers).
- Upload p95 is over budget because worker start-up plus a 1-page parse takes about 0.215 s in the
  Linux container (`PERF.md`).

**Verification (2026-11-24, final tree):**
- `ruff check . && ruff format --check .`: clean.
- `pytest --cov`: 415 passed, 1 skipped; coverage 97.92%.
- Postgres (`TEST_DATABASE_URL=… pytest`): 416 passed.
- `python scripts/floor_guard.py --base origin/main`: clean (W3–W5 reported for review).
- Linux, `python:3.12-slim` as uid 10001 (real 1 GiB address-space limit), parse, worker and
  upload tests: 104 passed.
- `seed.run()` twice: counts unchanged on the second run (`tests/test_seed.py`).

**Status:** Slices A–D done (T1–T11). Next: checkpoint (push, CI green, owner question 2), then T12
(changelog and README structure), T13 (reviews) and T14 (simplification).

## 015 — 2026-11-24 — Phase 7 T15: account deletion and data export

**Owner decisions:**
- Open question 2 answered "add now".
- Spec addendum T15 (`docs/specs/phase-7-hardening.md`) approved as written, including migration
  `0007`. Names already written into past activity details and other people's notifications are
  kept (option "also scrub old names" not chosen).

**Design found in the code, before writing the spec:**
- `documents.created_by`, `document_versions.edited_by` and `activity_events.actor_id` reference
  `users.id` with no cascade, and the activity log is append-only. So deletion anonymizes the
  account row instead of removing it.
- A document can have several owners, so the refusal is "last owner of a document other members
  still use".
- Unexpired tokens would keep working without a marker, hence `users.deleted_at`.

**Corrections made while implementing (spec updated to match):**
- The placeholder email `…@deleted.invalid` fails pydantic's `EmailStr` (special-use domain),
  which would turn any response showing it into a 500. It is `deleted-user-<id>@deleted.example`
  (RFC 2606 reserved, never delivers).
- The spec said a wrong password returns `permission_denied`; the project's 403 code is
  `forbidden`.
- Two of my test expectations were wrong (that error code, and version order, which is oldest
  first); the code was right.

**What was built:**
- `GET /api/auth/me/export`: a JSON download (`Content-Disposition: attachment`, `no-store`) with
  profile, memberships, versions authored (with content), activity and notifications. Document
  data is limited to documents the user can still access.
- `DELETE /api/auth/me` with `{"password"}`:
  - The password is checked again, with its own key on the sign-in limiter.
  - 409 with `details.documents` when the user is the last owner of a shared document.
  - Otherwise, in one transaction: sole-member documents deleted, other documents left (a
    `member.removed` event with `left: true` and the placeholder name), own notifications deleted,
    and name, email and password replaced.
  - 204 and the cookie cleared; an `account_deleted` log event with `user_id` and counts only.
- `get_current_user` refuses a deleted account's tokens (401). `authenticate` also refuses
  deleted accounts, as a second lock.
- Files: `app/services/account.py`, `app/schemas/account.py`, `app/api/routes/auth.py`,
  `app/api/deps.py`, `app/services/users.py`, `app/db/models.py`,
  `migrations/versions/20261124_0007_user_deleted_at.py`, `tests/test_account.py` (20 tests), one
  retry test, README, `USER_GUIDE.md` §11, and the ADR 0002 retry table (`DELETE /auth/me` → 401).

**Tests first:** all 19 initial tests failed before the code existed. The 20th test was added for a
surviving break (below).

**Deliberate breaks (run in the throwaway copy; real files hashed before and after):** 16 breaks:
- last owner not protected; co-owner blocked;
- sole-member documents kept; memberships kept; notifications kept;
- name, email or password kept;
- export leaks versions, activity, or other inboxes;
- deleted account tokens work;
- sign-in second lock removed;
- password not checked; no rate limit; export not a download.

15 of 16 were caught. "Sign-in second lock removed" survived: the stored password is random, so
nothing reaches that line over HTTP. A test now restores a known hash on a deleted account (as a
restored backup might) and expects 401; the break is caught.

**Verification:**
- `ruff check . && ruff format --check .`: clean.
- `pytest --cov`: 436 passed, 1 skipped; coverage 98.07%.
- Postgres: 437 passed.
- Migration on Postgres and SQLite: upgrade, downgrade base, upgrade, `alembic check` ("No new
  upgrade operations detected"), downgrade base.
- `python scripts/floor_guard.py --base origin/main`: clean.
- Live, on the rebuilt Docker stack (migration 0007 applied on start), following `USER_GUIDE.md`
  §11:
  - export: 200 with the attachment header and `no-store`, all seven sections;
  - wrong password 403, delete 204, then `/auth/me` 401 and sign-in 401;
  - the `account_deleted` log line carries only `request_id`, `user_id` and counts.

**Status:** T15 done. Next: T12 (changelog, README structure), T13 (review), T14 (simplification).

## 016 — 2026-11-24 — Phase 7 T12: changelog and README structure

**What changed:**
- `CHANGELOG.md` (new, Keep a Changelog): everything since the original 2026-03-17 submission,
  under Breaking, Added, Changed, Fixed and Security. Each entry traces to a commit body or to a
  defect ID (B1–B16 in `PLAN.md` §4) or review finding (R1–R8, LOG 009). It is "Unreleased"
  (the API reports `0.2.0`): tagging a release is a separate decision.
- `README.md` restructured:
  - Overview and Features rewritten.
  - Quick start, Architecture (with the ADR links) and Commands added.
  - Operations added: health checks, logs and events, metrics, a table of every environment
    variable, deployment notes.
  - The feature sections (data model, auth, endpoints, comparison, search, upload, notifications)
    were kept, with `users.deleted_at` added to the data model.

**Found in the old README:**
- "System Architecture" and "Project Structure" still described `app/routers/`, `app/database/`
  and `app/notifications/`, none of which exist since Phase 1.
- "Features" listed "Background processing", replaced by same-transaction notifications in Phase 6.
- The Postgres test command used `sldm_test`, but nothing created that database. On a clean clone
  the suite can't connect. The Commands table now has the `createdb` step.

Event names, metric names and environment-variable defaults were copied from the code
(`log_event` calls, `app/core/metrics.py`, `app/core/config.py`), not written from memory.

**Verification: every README command on a clean clone.**

Setup:
- `git clone` of this repository into the scratchpad, plus the two changed files.
- The folder name differs (`sldm-clean-clone`), so Docker made a separate project and a fresh
  database volume.
- The README's fixed container names meant the dev containers had to be removed first
  (`docker compose down`, without `-v`). The dev volume was untouched, and the dev database was
  restored afterwards (8 users, 637 documents, `sldm_test` present).

| Command | Result |
|---|---|
| `docker compose up --build -d` | `/api/health/ready` → `{"status":"ok","database":"ok"}` |
| `docker compose exec api python -m scripts.seed` | demo data created; `/api/docs` 200; demo sign-in 200 |
| Set up (venv, `pip install -r requirements-dev.txt`, `cp .env.example .env`) | ok, Python 3.12.16 |
| `docker compose up -d db` / `alembic upgrade head` | running / at `20261124_0007` (head) |
| `python -m scripts.seed` | "Demo data already present; nothing changed." |
| `ruff check . && ruff format --check .` | clean, 86 files |
| `pytest --cov` | 436 passed, 1 skipped, 98% |
| Postgres tests before `createdb` | connection failure (the gap above) |
| `docker compose exec db createdb -U postgres sldm_test`, then the Postgres tests | 437 passed |
| `python scripts/floor_guard.py --base origin/main` | clean |
| `uvicorn app.main:app --reload` | ready |
| `python -m scripts.bench --base http://localhost:8000` | completed and printed its table (not added to `PERF.md`: local macOS uvicorn, not the Docker baseline) |
| `docker compose down -v` | removed the clone's containers, network and volume only |

**Status:** T12 done. Next: T13 (review) and T14 (simplification); then the owner reviews the
finished backend.

## 017 — 2026-11-24 — Phase 7 T13: backend review and fixes

**How the review was done (deviation from the spec):**
- The spec named three fresh-context agents (security-auditor, code-reviewer, test-engineer).
  The owner asked to stop agent review cycles (LOG 014), and chose "Start T13 myself".
- I reviewed on `f49af7e`, with the checkout clean and matching `origin/main`. Every file in
  `app/` was read, plus CI, using the code-review-and-quality checklist and the security
  checklist (all five axes).
- Suspected defects were confirmed by experiment before they were classified: timings, and
  probes on both SQLite and PostgreSQL.
- The cross-model second opinion was offered (manual only); the owner chose to fix first.

**Findings:**

| # | Finding | Evidence | Class |
|---|---|---|---|
| H1 | Compare does unbounded quadratic work. difflib with autojunk off is O(n·m) and worse for repetitive regions; any viewer can trigger it. | One line of 61 k characters: 6.67 s. One line of 245 k: still running after 90 s. 448 k characters of repeated lines: 69 s. A realistic 2.4 M-character contract with scattered edits: 7.45 s. | Actionable, High |
| M1 | Owners could share a document with a deleted account (regression from T15). The placeholder email is predictable, so a "Deleted user" co-owner let the real owner delete their account and leave a document nobody can open. | New test: 201 in every role | Actionable, Medium |
| M2 | NUL in text inputs crashed on PostgreSQL. SQLite stored it, so no test saw it. | Probe: content, title, name, change note, search query and upload title each 500 on Postgres and 2xx on SQLite | Actionable, Medium |
| M3 | Notification text can exceed `String(500)`: name (255) + title (255) + text. Postgres refuses the row, and the action's transaction with it. | Probe: sharing 500 on Postgres; every version save on such a document would fail too | Actionable, Medium |
| M4 | The sign-in limit is per IP+email only, so one IP can spray a password at every account. | Code and ADR 0001 | Actionable, Medium |
| D1 | ADR 0001 said only signed-in owners can learn whether an email is registered; sign-up's 409 tells anyone. | Code | Actionable (doc) |
| T1 | Logout doesn't revoke tokens (12 h) | Already in ADR 0001 | Trade-off, recorded |
| T2 | No per-user quotas; the data export is built in memory, so a user who stores a lot makes a large export | Code | Trade-off, recorded here |
| T3 | No database connect or statement timeout | `app/db/session.py` | Trade-off, recorded here |
| T4 | CORS doesn't expose `X-Request-ID` or `Content-Disposition` to browser code | `app/main.py` | FYI for Phase 9 (the frontend should use a same-origin proxy) |
| T5 | GitHub Actions are pinned by tag, not commit SHA | `ci.yml` | Deferred: CI changes need the owner's approval (`AGENTS.md`) |
| N1 | `# type: ignore` comments with no type checker running | 4 places | Nit, for T14 |
| N2 | The catch-all 500 handler never runs in tests | `errors.py` 113–114 | Noise: a backstop for errors in the outermost middleware |

Checked and clean: SQL injection (parameterized, `LIKE` escaped); IDOR (every document route
resolves membership; notifications are scoped to their owner); secrets in logs; JWT validation;
upload filenames (control characters stripped, 255 maximum).

**Fixes (each test-first; every new test failed before its fix):**
- **M1:** `add_member` treats a deleted account like an unknown email (404). 3 tests, one per
  role.
- **M3:** `notify()` fits messages to the column length read from the model and ends a cut
  message with "…". The test (sharing, a version, a role change, a deletion, with a 255-character
  name and title) also passes on Postgres.
- **M2:** one `NoNul` validator in `app/schemas/common.py`, on title, content, change note, name,
  the search `q` and both upload form fields: 422 `validation_error`. 9 tests, passing on both
  databases.
- **M4:** a second limiter key per IP, `LOGIN_MAX_FAILURES_PER_IP` (default 100 in the same
  15-minute window). A successful sign-in resets only the IP+email key, otherwise an attacker
  could clear the count with their own account. 2 tests.
- **H1:** `app/utils/diff.py` aligns in three steps:
  1. Elements unique on both sides anchor the alignment (longest increasing chain, patience-diff
     style).
  2. Each gap is trimmed at both ends.
  3. The rest is matched exactly while a per-request budget lasts (`MAX_COMPARE_CELLS`, a gap of
     n×m is charged n·m); past it, the gap is one replaced block and the response says
     `approximate: true`.
  - The unified `changes` are built from the same alignment, so difflib isn't run a second time
    without bounds. A test checks the format is identical to `difflib.unified_diff` on 200
    random documents.
  - Blank-line junking was tried first and dropped: the profile showed it moved the cost into
    difflib's recursion (33 M dictionary lookups on the realistic contract).
  - Choosing the budget: a first estimate (30 ns per cell, 20 M cells) still allowed 15 s on a
    dense repetitive gap, because difflib's cost grows faster than n·m there. The budget was
    then set by the worst pattern measured: 0.30 s at 250,000 cells (edits every 2 elements, on
    lines and on words). 200 hostile gaps sharing the budget took 0.11 s.

  | Case | Before | After |
  |---|---|---|
  | Realistic 2.2 M-character contract, 10 scattered edits | 7.45 s | 0.03 s, exact |
  | 448 k characters of repeated lines, scattered edits | 69 s | 0.49 s, approximate |
  | 280 k-character line edited at both ends | over 90 s | 0.08 s, approximate |
  | 280 k-character line, one edit | over 30 s | 0.04 s, exact |
  | 2 M-character single line | — | 0.44 s, exact |

  7 new engine tests and 2 API tests. The existing 300-case reconstruction test and the
  repeated-headings and blank-lines alignment tests pass unchanged.

My own test mistakes, corrected before committing:
- one inserted a word mid-word;
- one checked the rebuild on collapsed rows;
- one required `" amended"` where `"amended "` is equally minimal;
- `# noqa: E402` imports were placed mid-file. They were moved to the top rather than kept as new
  suppressions.

**Deliberate breaks (throwaway copy, real files hashed before and after):** 21 of 21 caught.
- M1 (1): deleted account can be shared.
- M3 (2): message not fitted; off by one.
- M2 (8): the check off, then each guard removed in turn (title, content, change note, name,
  search, upload title, upload change note).
- M4 (3): per-IP failures not counted; limit not checked; a success clears the per-IP count.
- H1 (7):
  - no budget: the two tests ran 7 min 20 s and failed;
  - `approximate` never set; the API hides it;
  - anchors out of order;
  - no head trimming; no tail trimming;
  - equal runs not merged.

**Verification:**
- `ruff check . && ruff format --check .`: clean.
- `pytest --cov`: 458 passed, 1 skipped; coverage 98.21%.
- Postgres: 459 passed.
- Floor guard: clean.

**Docs:** README (comparison method and the `approximate` flag; the new environment variable) and
ADR 0001 (the per-IP limit in the threat model; the corrected enumeration trade-off).

**Status:** T13 done. Next: T14 (simplification), then the owner reviews the finished backend.

## 018 — 2026-11-24 — Phase 7 T14: simplification pass

**How the candidates were chosen:**
- One ruff run over `app/` and `scripts/` with complexity, dead-code and simplification rules
  (`C901`, `PLR09xx`, `SIM`, `RET`, `PIE`, `ERA`, `ARG`, `PERF`, `FURB`, `C4`). The project's
  configuration was not changed.
- A search for suppressions.
- The T13 review notes.

Most signals were noise and were left alone:
- "Too many arguments": keyword-only service parameters with clear names.
- The unused `dialect` argument: required by SQLAlchemy's `TypeDecorator`.
- One `list.extend` suggestion: no clearer.
- Splitting `extract.py`: it would relocate complexity, not reduce it.

**Changes (one commit each; both full suites run after each; no existing test edited):**

| Commit | Change | Why |
|---|---|---|
| `704aa51` | Five `# type: ignore[no-untyped-def]` replaced with real annotations (`Select`, `Row`, `ColumnElement`, `AliasedClass` from `sqlalchemy.orm.util`, the DB-API connection) | No type checker is installed or configured and ruff doesn't check annotations, so the comments suppressed nothing. They stood in for return types (Phases 1, 3, 4). |
| `117b587` | The floor guard's threshold comparison moved to `threshold_verdict()`, which returns early | It replaces two nested loops sharing a `verdict` flag set in one place and checked with `break` in another. `find_violations` complexity: 26 → 19. |
| `343d063` | 2 new floor guard tests: a rule's number dropped (`threshold-removed`); a number with no direction changed (`threshold-changed`) | Breaking either rule had gone unnoticed, before and after the refactor. |
| `6e7b097` | `app/core/errors.py` module docstring shows `request_id` | It showed the error shape from before T7. |

**Behavior kept:**
- The refactor's equivalence was argued first: the old loop also kept the first verdict, and
  every later iteration broke at once.
- All 29 existing floor guard tests passed unchanged.
- The 2 new tests pass against both the old and the new guard.
- Breaks of the extracted helper, in the throwaway copy: removed threshold ignored; directionless
  change ignored; min loosening read as fine; max loosening read as fine. 4 of 4 caught (the first
  two only with the new tests).

**Verification (final tree):**
- `ruff check . && ruff format --check .`: clean.
- `pytest`: 460 passed, 1 skipped.
- Postgres: 461 passed.
- Floor guard: clean.

**Status:** Phase 7 tasks T1–T15 are done. Next: the owner reviews the finished backend
(PLAN.md gate), then Phase 8 (design direction).

## 019 — 2026-11-27 — Backend signed off; Phase 8 begins

**Session start (`AGENTS.md`):**
- The resume point and entry 018 said T1–T15 were done and pushed.
- Git matched: `HEAD` `0799281`, tree clean, in sync with `origin/main`.
- Docker had no containers and no data volume. The owner had run `docker compose down -v` to
  start the demo from an empty database, and that also removed the `sldm_test` database.
- Restored with the README's own commands: `docker compose up -d db`, then
  `docker compose exec db createdb -U postgres sldm_test`.

**Checks:**
- `ruff check . && ruff format --check .`: clean.
- `pytest`: 460 passed, 1 skipped.
- Postgres: 461 passed.
- Floor guard: clean.

These match entry 018.

**Owner review of the backend:**
- After the walkthrough (features, architecture, quality enforcement, the live demo, seven
  recorded trade-offs), the owner tried the demo stack.
- The owner then wrote "Its fine so the backend is completed ?". I answered that the plan's
  sign-off gate was the only open step and asked them to confirm.
- They replied "Now start where we left", which is recorded as the sign-off.
- No trade-off was asked to change. Phase 7 is closed.

**Next:** Phase 8 (design direction). Per PLAN §8:
- interview-me for design intent (one question at a time, with a stated guess);
- then a spec for approval (spec-driven-development);
- impeccable for the direction and `DESIGN.md`; 21st.dev for component candidates;
- the owner approves the look before Phase 9 builds anything.

## 020 — 2026-11-27 — Phase 8 interview, PRODUCT.md and spec approved

**Interview** (interview-me: one question at a time, each with my guess):
- Q1, who mainly judges the frontend: portfolio reviewers.
- Q2, who the product convincingly serves: an in-house legal team.
- Q3, the name: replace it with a short one. My guess here was deliberately in the direction I
  expected pushback, to tell real agreement from politeness after two recommended picks.
- The restate (outcome, judges, story users, why now, success, constraints, out of scope) was
  confirmed with an explicit "Yes, that's right".

**`PRODUCT.md`** (impeccable init):
- Written from confirmed facts only. The product name is marked as an open decision.
- One inference was removed before saving: "without an account" in a principle implied a demo
  design the owner hadn't chosen.
- impeccable reported `ACCOUNT: not signed in`; the owner was told once about `npx impeccable login`.

**Image generation:** the only connected tool is Figma's `generate_image`, which spends the owner's
Figma AI credits on each call. It is not used without consent, so Phase 8 is code-first.

**Spec:** `docs/specs/phase-8-design-direction.md`. Owner: "Approve as written", which accepts the
three recommendations:
1. Demo entry: a private demo workspace per visitor (option 3). Its endpoint and clean-up job are
   Phase 9 work.
2. Code-first: no Figma images.
3. The visual world starts on the landing page.

Deviation recorded in the spec: `DESIGN.md` moves to Phase 9 (impeccable writes it from the built
screens).

## 021 — 2026-11-27 — Phase 8 D1: the product is named Tracemark

**Conflict check.** A basic web search per name (standard mode; the queries held only the
candidate name and the category). This is not legal trademark clearance.

| Name | Result |
|---|---|
| Clausetrail | No product. The "Clause…" prefix is crowded in legal tech (Clause, ClauseBase, ClauseGuide). |
| Draftline | No product. Close to Draftable, which sells legal comparison software. |
| Inkstep | Clear. The nearest names are InStep (a step counter) and InkSoft (print). |
| Countermark | **Conflict:** an existing "Countermark" app has its own terms of use on countermark.com. Dropped. |
| Redlet | No product, but "Redline" names are everywhere in contract tools. |
| Tracemark (replacement) | Clear. The nearest are TraceMyTrack and TraceTool, unrelated trackers. |

**Owner's choice: Tracemark.** My stated guess was Inkstep; the owner chose differently, so the
pick was not a polite acceptance. Recorded in `PRODUCT.md` (Brand Commitments) and in the spec
(D1 done). "Smart Legal Document Manager" stays as the descriptor and the repository name.

**D2** was decided at spec approval (LOG 020): a private demo workspace per visitor.

**Checkpoint (after D1 and D2):** committed and pushed; CI checked.

## 022 — 2026-11-27 — Correction: Tracemark dropped; the product is named Inkstep

**What went wrong in entry 021.** The conflict check was one standard search per name, phrased
like "Tracemark software app". It returned no exact match, and I reported the name as clear. The
owner asked to check that the name isn't too heavily used. An exact-name search (extended mode),
trademark listings and domains found:
- **TRACEMARK, US Reg. No. 4199926** (live, Section 8 & 15 accepted): software for authenticating and
  tracking digital content. This is the decisive conflict.
- **TraceMark by NGIS on tracemark.com:** an active supply-chain platform on Google Cloud.
- Vespera's Tracemark (sustainability reporting), tracemark.tech (jewelry traceability), an
  open-source leak-tracing tool, and an older TRACE MARK registration (Reg. No. 1667361).
- The name also sounds like "trademark", which confuses a legal product.

Tracemark was dropped. Entry 021 stays as written; this entry corrects it.

**The check from now on, for any name:** an exact-name search in extended mode, plus trademark
listings (Justia, Trademarkia, uspto.report) and the likely domains. It is a careful web check,
not legal clearance.

**Rechecked with this method:**

| Round | Name | Result |
|---|---|---|
| 1 | Clausetrail | Drop: clausetrail.com is an active vendor-compliance company |
| 1 | Draftline | Drop: 5+ products; draftline.dev offers version history with restore |
| 1 | Redlet | Weak: a UK letting agency; reads as derivative of "redline" |
| 1 | Inkstep | **Pass:** an inactive student tattoo app and an artist handle; no trademark, no product |
| 2 | Seriatim, Emendo, Margent, Codicil, Quire | Drop: each already used by one or more products (Quire by an established document collaboration app) |
| 3 | Amendry | Drop: an amendment-tracking tool plus near spellings |
| 3 | Folvero | Drop: folvero.com and folvero.store in use |
| 3 | Stetfold, Clauswell, Recitra | Pass: no products and no trademark records |

**Owner's choice: Inkstep** (from Stetfold, Inkstep, Clauswell and Recitra; my stated guess was
Stetfold). `PRODUCT.md` and the spec are corrected.

## 023 — 2026-11-27 — Phase 8 D3 and D4: the visual world is the Folding Sequence

**Derivation** (impeccable new-work-world, before any roll): seven worlds from the in-house legal
team's culture, not its software, ordered by resonance:
1. consolidated legislation
2. pleading paper
3. land and notarial registers
4. Bates numbering and exhibit tabs
5. the records room
6. the signing ritual (the name's one literal reading)
7. the deal tombstone

They span six material families. Rut noted: the navy SaaS page, its cream-serif-redline
opposite, and ink splashes.

**Roll service.** The first `concept-seed` run degraded (roll service unreachable). It was rerun
with network access after stating the exact contact: one GET to `https://impeccable.style/api/roll`
carrying scope, mode, an eight-hex seed key and a re-roll counter; no project data. The only file
written is `.impeccable/questions/roll.json`. Seed reference: `seed:a1d94de8f3bc5217`.

**Round 1** (assigned candidate 7, the deal tombstone):
- Six catalog challengers were fused with the product and judged on audience recognition and
  product clarity. All six declined, each donating one named raise.
- My pick: consolidated legislation, with its familiarity risk stated.
- The decision page was served. The built-in browser pane blocks its embedded sketches
  (`ERR_BLOCKED_BY_CLIENT`; the sketch files themselves returned 200 and render when opened
  directly), so the page was also opened in the default browser.
- **Owner: re-roll** (plain).

**Round 2** (every round-1 direction eliminated; two new grounded candidates added, the minute book
and seal, and the court cause list):
- Assigned candidate 5, the court cause list.
- The folding sequence was judged **competitive**: it holds product clarity (numbered folds, every
  earlier crease kept, recoverable steps) but loses audience recognition.
- The risograph was declined because its comparison marks change by colour alone, against the WCAG
  commitment. Four others declined.
- The owner asked for the choice again. The page was reopened, and the same hand was put in the
  question tool too (disclosed).
- **Owner: Folding Sequence**, chosen over the roll and my pick. The page-wait was stopped.

**Fusion decisions:**
- One uncut sheet = one contract. A numbered fold = a version. Earlier creases stay visible =
  history.
- Line form carries state (solid live, dashed withdrawn, doubled restored), with a gold dot on the
  current version.
- Kanji step names dropped as costume; steps are named by change notes.
- Small text never sits on vermilion (AA).
- The world's own hero is a split layout, which the Persuade rules call the template. My round-2
  sketch had the same split. The contract therefore makes the sheet the page itself, with the
  primary action as a turned-back corner (the "next fold").

**D4:** the direction contract is in `.impeccable/surfaces/frontend-src-pages-landing-tsx.md`. It
reads back with THESIS, OWN-WORLD, STORY, FIRST VIEWPORT, FORM (with the seed reference) and
FINISH, plus the signature interaction (fold and unfold along the margin column, with afterglow and
replay) and the motion grammar (one fold at a time, about 420 ms; reduced motion swaps states).

**Not committed:** `.impeccable/reference/` (impeccable's catalog images, third-party, 17 MB) has
its own ignore file; `.impeccable/questions/` ignores itself.

## 024 — 2026-11-27 — Phase 8 D5: component candidates

**21st.dev account state:** free tier, AI generation off, two full-code retrievals per day. Per the
21st skill, no generation tool was used.

**Searches:** ten parts, from catalog metadata (free). Four searches timed out and one connection
reset at 21st.dev's side; they were retried one at a time and succeeded.

**Retrieved and checked in code** (both of the day's retrievals):
- **Data Table (#27049):** a real `<table>` with `<thead>` and `<th scope>`, `aria-sort`, arrow,
  Home and End keys with `aria-activedescendant`, an `aria-live` status, reduced-motion support.
  Chosen for the documents index.
- **Share Dialog (#26993):** `role="dialog"`, an `aria-live` status and Escape, **but** no
  `aria-modal`, no focus trap, no `<label>`s, no email-type input, and a `role="menu"` role picker
  with no arrow keys. Its wording is kept; the dialog is rebuilt on Radix.
- Neither file carries a license header (the "mit" matches were inside "submit" and "limit").
  Confirming 21st.dev's catalog terms before shipping catalog code is an open item.

**Decisions** (`docs/design/components.md`):
- **From 21st.dev:** documents table, command palette, activity timeline, notification inbox,
  upload dropzone, toasts, and the share dialog (wording only).
- **Built our own:**
  - the comparison, because every catalog diff is a code diff and none is for prose;
  - the version margin column, which is the world's signature interaction;
  - sign-in and sign-up, because the catalog forms bring social login or TanStack Form instead
    of the planned react-hook-form + zod;
  - the landing sheet.
- Every candidate is restyled into the fold language, and sliding, tilting and springy motion is
  removed per the direction contract.

**Implied new dependencies** (`motion` or `framer-motion`, `lucide-react`, `sonner`) go to the owner
in the Phase 9 spec.

## 025 — 2026-11-27 — Phase 8 D6: the owner approved the look

The owner reviewed the D6 summary:
- the name, Inkstep;
- demo entry: a private workspace per visitor;
- the Folding Sequence world and its direction contract;
- the component list, with its open license item.

They replied **"approved"**. Phase 8 is closed in `PLAN.md`.

Per the spec's checkpoint, the next step is a Phase 9 spec (frontend build) for approval before
any frontend code.

## 026 — 2026-11-27 — Phase 9 spec approved

The owner replied **"Approve as written"** to `docs/specs/phase-9-frontend-build.md`. That approves:
- the schema change (migration `0008`: `demo_workspaces`, `users.demo_workspace_id`);
- the listed frontend dependencies;
- the CI `frontend` job;
- the three recommendations:
  - demo workspaces expire after 24 hours, with 5 per IP per hour;
  - impeccable's finish reviewer and documenter may run as subagents, one finish review per
    surface;
  - nginx serves the frontend in production.

**Order of work:** F0's code checks need 21st.dev retrievals, and today's two are used (reset
2026-11-28). So F0's license check is done now, its code checks tomorrow, and F1 (the demo
workspace, backend, test-first) proceeds meanwhile, since it doesn't depend on F0.

## 027 — 2026-11-27 — Phase 9 F0: no catalog code; 21st.dev components are references only

[21st.dev's Terms of Service](https://21st.dev/terms) were read in full through the fetch tool
(last updated July 20, 2026):
- Marketplace code is the property of its authors and 21st Labs Inc., for use "solely through the
  official 21st.dev platform".
- Redistribution "without authorization", or without a visible link back, is prohibited.
- Nothing addresses public repositories or how a component's own license (sometimes MIT) interacts
  with these terms.

**Decision** (the spec's F0 rule: unclear license means build our own): no catalog code is copied
into this public repository. The candidates in `docs/design/components.md` are design references
only. Parts are built on shadcn/Radix (open source) with `motion`, `sonner` and `lucide-react` under
their own licenses. The five pending code checks are no longer needed; their accessibility claims
become requirements our builds must meet. F0 is done without waiting for tomorrow's retrieval quota.

## 028 — 2026-11-27 — Phase 9 F1: private demo workspaces

**Built, test-first** (22 tests in `tests/test_demo_workspace.py`; the first 19 failed before any
code existed):
- `POST /api/demo/workspaces` creates three demo accounts and the four sample contracts with
  history, and signs in as the first account (cookie and token).
  - It requires `X-Requested-With` (otherwise login CSRF), and is limited to 5 per IP per hour.
  - It also purges expired workspaces.
- `POST /api/demo/workspaces/current/switch` becomes another account of the same workspace.
- Migration `0008`: the `demo_workspaces` table and `users.demo_workspace_id`. No visitor data is
  stored, not even the IP; the limiter is in memory. It round-trips on Postgres and SQLite, and
  `alembic check` reports no drift.

Isolation:
- Sharing between worlds answers 404, like an unknown email.
- Demo accounts never sign in with a password: an unusable hash, plus an explicit lock.
- An expired workspace's sessions stop at once, before any purge.
- `python -m scripts.purge_demo` deletes expired workspaces with their documents, notifications
  and accounts.

**Two refactors, committed separately with no behavior change** (each commit passed the full suite
alone at 460 tests, the pre-F1 count):
- Session helpers and `RateLimitedError` moved out of the auth routes. The limiter now takes its
  window as a setting reader.
- The sample contracts moved from `scripts/seed.py` into `app/services/sample_data.py`, moved
  mechanically rather than retyped. The seed's tests pass unchanged.

**My own test mistakes, fixed:**
- One test identified the purged workspace by id, but SQLite reuses a deleted row's id. It now
  checks that no expired workspace remains.
- A retry test built an object with `type(...)()`; replaced with `SimpleNamespace`.
- The retry tests' docstring said "two" unsafe endpoints; now three.

**Floor guard caught my edit** of the `conftest.py` import line that carries a pre-existing
`# noqa: E402`: a changed line counts as a new suppression. Fixed without an exception: that line is
untouched, and the new limiter is imported inside the reset fixture.

**Deliberate breaks** (throwaway copy; real files hashed before and after). 13 breaks:
- sharing across worlds;
- demo sign-in lock removed;
- expired sessions working;
- no CSRF header needed;
- no rate limit; creations not counted;
- real accounts may switch; switching across workspaces; switching to a deleted account;
- purge keeps documents; purge keeps notifications;
- creation doesn't purge;
- lifetime setting ignored.

12 were caught at first. Two observations:
- **The runner itself had a flaw:** two F1 files were already in its file-to-tests map, so their
  breaks would have run old tests only. Every F1 break now names its tests.
- **"Purge keeps notifications" survived.** The cascade from deleting the users plus isolation make
  the explicit delete redundant in normal operation. It is kept as defence for a stray
  cross-world notification (which would otherwise block the purge with a foreign-key error), and a
  new test plants one. After that: **13 of 13 caught.**

**Verification:**
- `ruff check . && ruff format --check .`: clean.
- `pytest --cov`: 484 passed, 1 skipped; coverage 98.34%.
- Postgres: 485 passed.
- Floor guard: clean.

**Docs:** README (endpoints, demo section, settings, events, commands), ADR 0002 (creating a
workspace is not retry-safe; switching is; now three unsafe endpoints), and `USER_GUIDE.md` §12.

## 029 — 2026-11-27 — Phase 9 F2: the frontend scaffold

**Official docs read** (source-driven development):
- [Vite guide](https://vite.dev/guide/) (v8.4): `npm create vite@latest -- --template react-ts`;
  Node 20.19+ or 22.12+.
- [Tailwind CSS with Vite](https://tailwindcss.com/docs/installation/using-vite) (v4.3).
- [shadcn with Vite](https://ui.shadcn.com/docs/installation/vite) and
  [shadcn manual installation](https://ui.shadcn.com/docs/installation/manual).
- [typescript-eslint dependency versions](https://typescript-eslint.io/users/dependency-versions)
  (v8.74): TypeScript `>=4.8.4 <6.1.0`.

**Decisions forced by evidence:**
- **TypeScript 5.9.3, not 7.0 or 6.0.** create-vite 9.4 pins TypeScript 7.0.2, which typescript-eslint
  doesn't support. The newest supported release, 6.0.3, failed `npm install` with a peer conflict:
  openapi-typescript 7.13 requires `typescript@^5.x`. Forcing it (`--legacy-peer-deps`) was refused,
  because that accepts a broken combination. 5.9.3 satisfies every approved tool.
- **ESLint, not oxlint.** The template ships oxlint, which isn't on the approved list. The spec's
  ESLint + typescript-eslint is used. Added with it, and flagged to the owner: `@eslint/js` (ESLint's
  own rules), `eslint-plugin-react-hooks` (React team; rules of hooks) and `globals`.
- **No shadcn preset.** `shadcn init` asks for a visual preset (fonts and colours, e.g. Geist). That
  would plant a look under the locked Folding Sequence world, so the documented manual installation
  was used instead: the `cn` helper and `components.json`. Style `radix-nova` (the approved Radix
  base) was validated by a CLI dry run.
- **Supply chain:** before installing, the publishers were checked. `cn` comes from shadcn
  (`shadcn-ui/cn`); `tw-animate-css` and `class-variance-authority` from their authors. Every install
  used `--ignore-scripts`. `npm audit`: 0 vulnerabilities.

**Built:**
- `frontend/` (Vite 8.4, React 19.3, Tailwind 4.3), with the approved runtime packages.
- Node 26 pinned in `.nvmrc` and `engines`.
- The dev server proxies `/api` to port 8000 (same origin for the cookie and response headers).
- Scripts: `typecheck`, `lint`, `test`, `build`, `gen:api`.
- A separate `tsconfig.test.json`, because Node-only tests must not be typechecked as browser code.
  `tsc -b` covers app, tests and config.
- A placeholder page showing API readiness. The designed landing page is F4. Vite's template
  favicon is replaced in F4.

**Typed API client, with drift guarded twice:**
- `scripts/export_openapi.py` writes `frontend/src/api/openapi.json`. `tests/test_openapi_snapshot.py`
  failed with the snapshot missing, then passed.
- `npm run gen:api` generates `src/api/schema.d.ts`. `src/api/schema.test.ts` failed with it missing,
  then passed.
- `src/api/health.ts` is typed from the generated schema.

**Verification:**
- Frontend: `npm run typecheck` clean; `npm run lint` clean; `npm test` 3 passed; `npm run build`
  219.7 KB JS (68.8 KB gzipped) and 8.7 KB CSS.
- Backend: ruff clean; `pytest` 486 passed, 1 skipped; Postgres 487 passed; floor guard clean.
- **Live:** the Docker API plus `npm run dev`. The page shows "API ready · database ok" from
  `GET localhost:5173/api/health/ready → 200` (through the proxy), with no console errors. One
  `ERR_ABORTED` is React's development double-run of effects, cancelled by its own cleanup.

## 030 — 2026-11-27 — Phase 9 F3: the app shell

**Owner approved** the three ESLint companion packages flagged in entry 029 (`@eslint/js`,
`eslint-plugin-react-hooks`, `globals`): "Keep them, start F3".

**Docs read**, with gaps settled in the installed source (source-driven development):
- [React Router installation](https://reactrouter.com/start/data/installation) and
  [routing](https://reactrouter.com/start/data/routing) (v8.5.3). The docs disagreed on where
  `RouterProvider` comes from. The installed 8.5.3 exports it from both `react-router` and
  `react-router/dom`; the browser app uses `react-router/dom`, as the installation page says. The
  router is created once outside React, as that page requires.
- [Sonner](https://sonner.emilkowal.ski/) (2.0.8). The docs don't cover accessibility, so the
  source was read: the toast region is `aria-live="polite"`, `aria-relevant="additions text"`,
  reachable by a hotkey and out of the tab order. `toast.error(message, { description })` was
  confirmed in its type definitions.

**Built:**
- `src/api/client.ts`: the one way to call the API.
  - Same origin, with the session cookie.
  - `X-Requested-With` on every write; JSON bodies; `FormData` left to the browser.
  - The API's error shape becomes `ApiError` (status, code, message, request ID, details).
  - Non-JSON failures and network outages give clear messages; aborts are rethrown unchanged.
- `src/lib/errors.ts`: one error display. The API's message, plus "Reference: <request ID>"
  (which matches the server logs). Anything else gets a generic message, never internals.
- `src/lib/queryClient.ts`: every failed query or mutation is shown once, unless marked
  `meta.silent`. Only network and server errors are retried, at most twice; never a 4xx.
- `src/auth/session.ts` and `RequireAuth.tsx`: `GET /auth/me`, where 401 means signed out.
  - The guard shows "checking", then an error with retry, or redirects to sign-in, remembering the
    full path and query as `state.from`.
- `src/routes.tsx`: public routes, the signed-in area behind the guard, and a 404. The pages are
  placeholders naming the task that builds them.
- `src/main.tsx`: the query client, router and toaster.

**My own mistake, caught by a test:** abort detection used `instanceof DOMException`. In jsdom a
`DOMException` isn't an `Error`, and class identity differs between environments. Aborts are now
recognised by the standard `name === "AbortError"`, and the test helper throws any non-`Response`.

**Deliberate breaks** (a throwaway copy of `frontend/`, with `node_modules` symlinked; the real
source hashed before and after). 14 breaks:
- writes lose the CSRF header; cookie not sent;
- aborts reported as network errors; request ID dropped;
- uploads get a JSON content type;
- reference not shown; internal messages leak;
- guard lets signed-out visitors in; return path forgotten; signed out treated as an error;
- silent queries toast; failed mutations not shown; 4xx retried;
- no 404 route.

**14 of 14 caught.** The query-client and route tests were written after their code; these breaks
show they fail without it.

**Verification:**
- `npm run typecheck`, `npm run lint`: clean.
- `npm test`: 23 passed (7 files).
- `npm run build`: 386.3 KB JS (120.1 KB gzipped), up from 219.7 KB with React Router, TanStack
  Query and Sonner. For F11's bundle budget, per-route code splitting is the expected remedy.
- **Live** (Docker API and the Vite dev server):
  - `/documents?q=lease` redirected to Sign in with `state.from = "/documents?q=lease"`, no toast;
  - `/no/such/page` shows the 404;
  - `/` shows "API ready · database ok".

**Open finding:** every signed-out visit makes the browser log "Failed to load resource: 401" for
the session check (`GET /auth/me`). That's the browser's own network log, not app code, but it
breaks the spec's "no console errors" success criterion. The likely remedy is a small additive
endpoint that answers 200 with `{ "user": null }` when signed out. It is proposed to the owner
rather than added unasked, since it changes the API.

## 031 — 2026-11-27 — `GET /auth/session`: signed out is an answer, not a 401

**Why:** LOG 030's open finding. Every signed-out visit made the browser log a failed 401 for the
session check, against the spec's "no console errors". The owner approved a small additive
endpoint.

**What changed:**
- `app/api/deps.py`: `get_optional_user` / `OptionalUser`. It calls `get_current_user` and turns
  only `AuthenticationError` into `None`, so both endpoints apply the same rules by construction:
  - token validity, a deleted account, and an expired demo workspace;
  - every other refusal still raises.
- `app/api/routes/auth.py`: `GET /auth/session` returns `SessionResponse` (`app/schemas/user.py`).
  It always answers 200, with `{"user": <user>}` or `{"user": null}`. `GET /auth/me` is unchanged
  and still answers 401 when signed out.
- `frontend/src/auth/session.ts`: the session check uses it. A 401 (say, from an older API) still
  means signed out; any other failure is still an error.
- OpenAPI snapshot and generated types regenerated (`python -m scripts.export_openapi`,
  `npm run gen:api`). Updated the README endpoint table, CHANGELOG, and the Phase 9 spec (F3 line
  amended, open finding closed).

**Tests first:**
- `tests/test_session_check.py`, 11 tests: 10 failed before the endpoint existed; the 11th, "/me
  still 401", passed and guards the unchanged behaviour. They cover:
  - signed out: 200 with null;
  - bearer and cookie both give the user, identical to `/me`;
  - four invalid tokens, a garbage cookie, a deleted account and an expired demo workspace all
    count as signed out.
- `frontend/src/auth/session.test.ts`, 4 tests: 2 failed before the change (the endpoint and the
  body shape).
- The guard and route tests now stub only `/api/auth/session` with its real 200 shape, so they
  fail if the guard asks anything else.

**Deliberate breaks** (throwaway copies, refreshed with rsync first; real files hashed before and
after):
- Backend: "session always signed out" (3 failed) and "signed out is a 401 again" (8 failed).
  2 of 2 caught.
- Frontend: all 16 breaks re-run. New: "session check back on /auth/me" (5 failed) and "whole body
  taken as the user" (5 failed). 16 of 16 caught.

**Verification:**
- `ruff check .`, `ruff format --check .`: clean.
- `pytest --cov`: 497 passed, 1 skipped; coverage 98%.
- Postgres suite: 498 passed.
- `python scripts/floor_guard.py --base origin/main`: clean.
- `npm run typecheck`, `npm run lint`: clean. `npm test`: 27 passed (8 files).
- `npm run build`: 386.3 KB JS (120.1 KB gzipped).
- **Live:**
  - Docker API rebuilt; before the rebuild, `GET /api/auth/session` answered 404 (old image), after
    it 200 `{"user":null}`.
  - In the browser pane, `/documents` signed out redirected to Sign in. `/api/auth/session`
    answered 200, and the console had no errors.
  - The two `ERR_ABORTED` network entries are React StrictMode's development double mount
    cancelling the first request. They are not console errors and don't happen in a production
    build.
  - Signed in through a throwaway demo workspace, `/documents` rendered with no console errors; then
    signed out (204).

## 032 — 2026-11-27 — Phase 9 F4: the landing page

**What was built** (`frontend/src/pages/Landing.tsx`, `frontend/src/pages/landing/`), code-led, to the
direction contract in `.impeccable/surfaces/frontend-src-pages-landing-tsx.md`:
- **The sheet:** a vermilion square, full height on wide screens and offset right. Its horizontal
  crease runs on across the ground, dividing the margin into panels. The headline is in fold-white.
  - It carries one crease per fold in that fold's line form: solid, dashed for withdrawn, doubled
    for restored.
  - It shows the clause that fold changes, with inserted words underlined and removed ones struck.
- **The margin column** is an ARIA slider over versions 01–04. It takes the keys (Up/Down,
  Home/End), a drag, or "Replay the history".
  - Each step folds one panel on its crease, about 420 ms: a lift, then a lay. Changed words get a
    short afterglow, but only once the sheet has moved.
  - With reduced motion, states swap directly.
  - On narrow screens the column is a strip directly under the sheet.
- **The action:** the lower corner is turned back. The flap shows the washi underside with "Open
  your demo workspace", which calls `POST /api/demo/workspaces`, stores the session and opens
  `/documents`. A signed-in visitor sees "Go to your documents" instead.
- **Below the sheet:** "How to read a sheet" (the line forms and marks), four claims the backend
  proves, a close with the demo explained, and a footer saying the people and contracts are fictional.
- **Proof is real:** `msa-history.json` holds the seeded Master Services Agreement history. The new
  `tests/test_landing_sample.py` checks each fold's text, marks, authors and notes against
  `app/services/sample_data.py`.
- **Assets:** Alegreya Sans (300/400/500/700, latin), self-hosted, with its OFL licence alongside.
  The washi texture is inline SVG noise. The favicon is redrawn as the folded sheet.
- **Removed:** the F2 health placeholder (`App.tsx`, `App.test.tsx`, `api/health.ts`).

**Decided while building** (recorded in the spec's F4 line):
- The approved sketch and the contract disagree (the square is on the left in the sketch). The spec
  says F4 is built to the contract, so the contract wins.
- **The sheet rests on version 04.** A first build auto-played from 01 on load, so the first
  viewport (and any capture) showed an unmarked clause or a panel mid-fold. That is against the
  contract's "the clause, with its change marked" and "the gold dot on 04".
- **The sheet shows one clause, the one its fold changes.** Two clauses don't fit on a sheet about
  600 px tall at the 24 px contrast floor (fold-white on vermilion is 4.1:1, so small text never
  sits on vermilion). The two-clause excerpt sits on the ground on narrow screens.
- **The typeface** is Alegreya Sans, within "quiet humanist sans" and off impeccable's default list.

**impeccable steps:**
- `impeccable context --target frontend/src/pages/Landing.tsx`; read `new-work.md` and `craft-floor.md`.
- **Chromium for the captures.** None was installed. The owner chose to install it:
  `npx playwright@1.65.1 install chromium` (about 101 MB into `~/Library/Caches/ms-playwright`; no
  project dependency).
- **first-viewport** (`--thesis .hero --action .corner`):
  - The first run failed one check: 99.9% had no sample mark beside it. Fixed with a washi "Sample
    text: …" label on the clause.
  - Final: every check ok. 1440x900: thesis 100%. 390x844: thesis 83%. Action inside and answers a
    click; longest gap 196 px.
- **Capture side effect:** the tool's click check opens real demo workspaces, and one run carried the
  session into the next view. Each view was then captured in its own run, after restarting the dev
  API container to reset its in-memory rate limit.
- **`impeccable detect --json`** on the changed UI files: `[]`, run once.
- **Finish review** (the shipped finish-reviewer agent, fresh context, code-led packet), three rounds:
  - Round 1, fix. Five material fixes:
    - a laptop height gate (680 px pushed 1280x720 browser windows to the phone layout);
    - phone order (sheet before intro, h1 before intro);
    - the fold column in the phone's first viewport;
    - phone hierarchy (the "04 / restored" panel outranked the headline);
    - directional fibre texture that read as scratches.
  - Round 2, fix. All five resolved; two regressions from the batch: the gold dot was missing on
    the phone, and a struck token split across lines.
  - Round 3, ship. Both resolved, no new regressions.
  - Scope of "ship": a verdict pass on the listed fixes, not a fresh full review. Motion, drag,
    hover and pending states can't be judged from stills; tests and the live checks below cover them.
- **`DESIGN.md`** is not written yet: the approved spec has the documenter run at F9, after one app
  screen.

**My own mistakes, caught before commit:**
- A CSS edit for the one-line rule moved `line-through` onto `ins` as well, striking inserted words.
  Seen in the 1280 capture and fixed before review.
- The first "inserted words marked as removed" break broke the JSX tags. The landing tests failed to
  compile, and the runner counted that crash as a catch. The break now swaps the whole element. The
  runner now counts a break only when tests run and fail.
- **Stale console errors:** errors seen early were left over from a stale Vite pre-bundle (two
  React copies). The cache was cleared, and a fresh tab showed none.

**Robustness:** animations don't advance in a page that isn't rendering, which froze a panel on its
edge in the hidden browser pane. Each half-fold now has a time limit, and a hidden page swaps
directly.

**Deliberate breaks** (throwaway copies, refreshed with rsync first; real files hashed before and
after):
- Backend: the sample shows an invented figure, the wrong author, or a misquoted note. 3 of 3 caught.
- Frontend: 15 F4 breaks plus the 16 earlier ones, **31 of 31 caught**. The F4 breaks:
  - the sheet jumps instead of folding one at a time;
  - choosing a fold doesn't stop the replay;
  - the sheet doesn't rest on 04;
  - the keys run the wrong way; End is broken;
  - only the latest crease shows;
  - inserted words are marked as removed;
  - the sheet shows every clause; the sample label is missing;
  - the demo doesn't record the session; the demo doesn't open the documents;
  - a signed-in visitor is offered a new demo;
  - the afterglow plays on load;
  - the slider hides "restored" and "current";
  - the page crashes where motion can't be read.

**Verification:**
- `ruff check .`, `ruff format --check .`: clean.
- `pytest --cov`: 499 passed, 1 skipped; coverage 98%.
- Postgres suite: 500 passed.
- `python scripts/floor_guard.py --base origin/main`: clean.
- `npm run typecheck`, `npm run lint`: clean. `npm test`: 35 passed (8 files).
- `npm run build`: 405.2 KB JS (126.1 KB gzipped), 24.8 KB CSS, four 17 KB fonts.
- **Live** (Vite and the Docker API):
  - 1440x900, 1280x720/620, 1024x768 and 390x844 checked.
  - Keyboard: the tab order is wordmark, Sign in, corner, slider, Replay. The corner's focus ring was
    hidden under its paper layers; it is now drawn above them.
  - A full replay in a fresh tab ended at 04 with every crease on and no console errors.

**Docs followed:**
- WAI-ARIA slider pattern: https://www.w3.org/WAI/ARIA/apg/patterns/slider/
- Web Animations `Element.animate`: https://developer.mozilla.org/en-US/docs/Web/API/Element/animate
- React `useSyncExternalStore`: https://react.dev/reference/react/useSyncExternalStore
- React `flushSync`: https://react.dev/reference/react-dom/flushSync
- CSS container queries: https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_queries
- SVG `feTurbulence` `stitchTiles`: https://developer.mozilla.org/en-US/docs/Web/SVG/Element/feTurbulence

## 033 — 2026-11-28 — Phase 9 F5: sign in, sign up and the demo entry

**Direction:** the owner chose "Form on the underside" over "Quiet form on cream". It is recorded as
a pinned direction contract in `.impeccable/surfaces/frontend-src-pages-signin-tsx.md` (related
target `SignUp.tsx`). The surface inherits the Folding Sequence world from the landing page:
- **Face:** a vermilion face with the title in large fold-white, and the wordmark at 24px, the floor
  for text on vermilion.
- **Underside:** the form on the washi underside. Fields are ruled sumi lines that turn thicker and
  vermilion-ink on focus.
- **Errors:** written in vermilion-ink beside a short struck rule.
- **Demo:** a strip below a crease, its top-right corner folded down to show the vermilion face.

**What was built:**
- **Pages:** `SignIn.tsx`, `SignUp.tsx`, and `account/{AccountPage, Field, serverErrors, account.css}`.
- **Helpers:** `auth/{forms, returnTo, useOpenDemo}.ts` and `api/auth.ts`.
- **Forms:** react-hook-form and Zod, with the API's own limits (name 1–255; password 8–128 on sign
  up). Client errors show before any request, and focus goes to the first invalid field.
- **API errors are placed where they belong:**
  - a 422 field detail goes on its field;
  - a 409 (taken email) goes on the email field;
  - anything else is a form-level alert with its request reference;
  - a 401 or 429 on sign-in shows the API's message as-is; the password is cleared and focused again.
- **Where the visitor lands:** a successful sign-in or sign-up returns to the guarded page they came
  from. `returnPath` accepts only our own paths: not `//host`, not the account pages. Otherwise it
  goes to `/documents`, and a signed-in visitor who opens these pages is sent on the same way.
- **One redirect:** a deliberate break showed the page's own `navigate` duplicated the account
  page's redirect, so either could fail unnoticed. The redirect is now the only mechanism.
- **The demo:** shared with the landing page through `useOpenDemo` (moved out of `CornerFold`).
- **Page titles:** every route sets its own `<title>` (React 19 hoists it), and the static title
  was removed from `index.html`. Before this, `/sign-in` kept the landing page's title.
- **Code splitting:** the account pages load on demand through React Router's `lazy`, because the
  form libraries took the bundle from 405 to 529 KB and Vite warned about a 500 KB chunk. Now the
  main chunk is 407.6 KB and the account chunk 120.8 KB, loaded only on those pages.
- **Vite config:** `vite.config.ts` uses `import.meta.dirname` instead of `__dirname`, which
  clears Vite's config-loader warning (it predated F5).

**Tests first:** `src/pages/auth.test.tsx` failed before the pages existed. It now has 14 tests:
- labels, `aria-invalid`, errors tied by `aria-describedby`, and focus;
- the return path; the API messages for 401 and 429; the show/hide toggle;
- the signed-in redirect and the demo;
- sign-up validation, the 409 on email, 422 field errors, and the form-level reference;
- added during review: an API field error keeps its focus.

Also `src/auth/returnTo.test.ts` (2 tests, the redirect guard). The routes test now looks for the
real page's heading "Sign in." instead of the placeholder's.

**impeccable steps:**
- `context --target frontend/src/pages/SignIn.tsx` (no brief yet; the world comes from the landing
  page, since `DESIGN.md` is written at F9).
- **first-viewport** (`--thesis .account --action .account__submit`): every check ok at 1440x900 and
  390x844.
- **`detect --json`:** `[]`, run once.
- **Finish review**, three rounds:
  - Round 1, fix. Four material fixes:
    - the fold wasn't drawn, so it read as a split-screen login;
    - autofill would paint a blue box over the washi;
    - the demo was an 18px bullet, not a turned corner;
    - after a 422 field error, focus was pulled back to Password. That one was a real bug; its test
      failed first.
  - Round 2: three resolved. The crease stopped at the form, outlining an invisible card (partial),
    and "24 hours" broke across lines (regression).
  - Round 3, ship: both resolved. Scope: the listed fixes, not a fresh full review.

**My own slips, caught before commit:**
- I first wrote the non-breaking space as `\u00a0` in JSX text, which would have printed
  literally. It is now `&nbsp;`.
- I claimed "the full suite passes" to the reviewer before running it. I ran it straight after
  (51 of 51).

**Deliberate breaks** (throwaway copy, real files hashed before and after):
- 15 F5 breaks plus the earlier 31, **46 of 46 caught**. The F5 breaks:
  - errors not tied to fields; invalid fields not marked; the password can't be shown;
  - short passwords accepted; malformed email accepted;
  - a wrong password left in the field; the return path ignored;
  - sign-in doesn't record the session; API field errors not placed; the taken email not on its field;
  - a protocol-relative redirect allowed; a return to the sign-in page itself;
  - a signed-in visitor shown the form; no page title;
  - an API field error loses its focus.
- **The first run caught 42 of 46.**
  - "Return path ignored" survived because of the duplicate redirect, now removed.
  - Three F4 breaks no longer applied, because their code had moved to `useOpenDemo`. They were
    retargeted, and all three are caught.

**Verification:**
- `ruff check .`, `ruff format --check .`: clean.
- `pytest --cov`: 499 passed, 1 skipped; coverage 98%.
- Postgres suite: 500 passed.
- `python scripts/floor_guard.py --base origin/main`: clean.
- `npm run typecheck`, `npm run lint`: clean. `npm test`: 51 passed (10 files). `npm run build`:
  clean, no warnings.
- **Live** (Vite and the Docker API; the dev database was seeded with `scripts.seed`):
  - Empty submit shows both field errors, with focus on Email.
  - A wrong password shows "Incorrect email or password." with its reference; the password is
    cleared and focused.
  - Signing in as a seed account from a guarded `/account` or `/notifications` returned there.
  - `/sign-in` while signed in goes to the documents, and Back doesn't strand the visitor on the form.
  - Titles follow navigation, with one `<title>` in the head. Signed out afterwards.
  - The console's only error is the browser's log of that deliberate wrong-password 401: the API
    refusing bad credentials, not a page fault.

**Docs followed:**
- React Hook Form `setError` and `setFocus`: https://react-hook-form.com/docs/useform/seterror
- `@hookform/resolvers` (Zod): https://github.com/react-hook-form/resolvers#zod
- Zod 4 string formats: https://zod.dev/api#string-formats
- React `<title>`: https://react.dev/reference/react-dom/components/title
- React Router `lazy`: https://reactrouter.com/start/data/route-object#lazy
- WAI-ARIA forms (error identification): https://www.w3.org/WAI/tutorials/forms/notifications/

## 034 — 2026-11-28 — Phase 9 F6: the documents index and the app header

**Owner's answers:**
- "Register under a sheet edge", chosen over "Sheet in the margin".
- "Upload or paste", one dialog with both.
- "Yes, in the header now" for the demo switch.

The direction is recorded as a pinned contract in
`.impeccable/surfaces/frontend-src-pages-documents-tsx.md` (related target `AppHeader.tsx`).

**Backend (test-first):**
- `GET /api/demo/workspaces/current` (`app/api/routes/demo.py`,
  `demo_service.current_workspace`) returns a demo account's workspace (id, expiry) and its live
  people, in order. A real account gets 404; signed out or expired gets 401.
- 6 new tests in `tests/test_demo_workspace.py`, 5 of them red before the route existed. They cover
  its own people, no leak between workspaces, deleted accounts left out, 404 for a real account,
  401 signed out and 401 expired.
- The OpenAPI snapshot and types are regenerated, and the README endpoint table has the row.

**Frontend:**
- **`pages/Documents.tsx` and `documents/{NewDocumentDialog.tsx, documents.css}`:**
  - The band continues the header, with "Documents." large and "New document" as a washi tag; the
    band casts a soft shade onto the register.
  - The register is a captioned table with `aria-sort`, explicit table roles, and a polite count.
  - Each row: a 24px vermilion number that continues across pages, the title linking to the
    document, "by …", the role, "vN" plus the gold dot (changed in the last day, with a visible key),
    the word count, and the time as `<time>`.
  - On phones each row restacks into an entry.
  - The URL holds q, role, sort, order and page. Search is debounced (300ms) through
    `useEffectEvent`, and the field follows Back and Clear by adjusting state during render: no
    effect suppressions.
  - Empty, no-match, role-without-documents, loading and error states, the error with its reference
    and "Try again".
- **New document:** a Radix modal with tabs.
  - Upload: a washi-slip dropzone; type and 10 MB are checked first; multipart is sent with the
    CSRF header; refusals show inline.
  - Paste: a title and a lined-paper textarea.
  - Either opens the new document.
- **`app/{AppLayout, AppHeader, AccountMenu, Palette, paletteContext}.tsx`, `app.css`:**
  - The header band: wordmark, navigation as washi tags (`aria-current`), "Jump to…" (⌘K or Ctrl+K
    anywhere), and the account menu.
  - The menu has Sign out, Account, and for a demo visitor "Switch to …", which refreshes every
    query.
  - The palette is a combobox over a listbox with `aria-activedescendant`; matched letters are
    underlined.
- **`components/Field.tsx`, `fields.css`:** the ruled field, moved out of the account pages and
  shared, now with a select, a lined textarea, and no native search glyphs.
- **Small additions:** `lib/time.ts`, `lib/useDebounced.ts`, `api/documents.ts`, and the
  demo-workspace calls in `api/demo.ts`.
- **Toasts:** themed as washi slips (Sonner variables plus `toastOptions.style`, no `!important`).
- **Dependency:** `radix-ui` 1.8.1, the "Radix primitives via shadcn" approved in the Phase 9 spec,
  styled in the world's own CSS; `npm audit` reports 0 vulnerabilities.
- **Code splitting:** the signed-in layout and the index load lazily (main chunk 409.4 KB).
- **Test setup (`src/test/setup.ts`):**
  - Testing Library cleanup is registered once for every file.
  - Stand-ins for the browser APIs jsdom lacks and Radix needs (`ResizeObserver`, `scrollIntoView`,
    pointer capture), guarded for the files that run under Node.

**Tests first:** `src/pages/Documents.test.tsx` (12 tests) failed before the page existed. It
covers:
- the table and its numbering; the URL as state; going back to page 1 on any change; pages and the
  range;
- the empty and no-match states; the error with its reference and retry;
- paste and upload (client checks, multipart, server refusal);
- the palette by keyboard; the header with Sign out; the demo switch.

**impeccable steps:**
- `context` and the brief, as above. The first-viewport tool can't sign in, so captures were taken
  with Playwright's CLI and a script driving a saved demo session.
- **`detect --json`:** `[]`, run once.
- **Finish review**, four rounds:
  - Round 1, fix. Eight material fixes:
    - phone rows reflowed into entries;
    - a shorter phone band;
    - a visible key to the gold dot, plus the stale token comment;
    - the dropzone as a washi slip;
    - resting affordance for the text buttons, and a 4px misalignment;
    - control labels on one line;
    - WebKit's search glyph;
    - desktop column rhythm.
  - Round 2: six resolved. The dropzone had no capture, and a stray interpunct sat beside the gold
    dot.
  - Round 3: the dropzone partial. The reviewer found the cause: `--crease-ground` was declared on
    `.app`, but Radix portals dialogs, menus and the palette to `<body>`, so the dropzone edge, the
    tab rule and the menu separators never painted. The token now lives once on `:root`; the three
    local copies are removed.
  - Round 4, ship. Scope: the scored fixes, not a fresh full review.

**My own slips, caught before commit:**
- An `eslint-disable` I first wrote for the debounced search was replaced before it ran (AGENTS.md
  forbids untracked suppressions).
- A grep that read only the "Tests" line hid a file that failed to load (the setup file touched
  `Element` under Node). Checks now read the file summary too.
- A `palette.ts` / `Palette.tsx` case clash on macOS; renamed to `paletteContext.ts`.
- On phones, a CSS rule I added overrode the rule hiding two columns; fixed after the capture
  showed it.
- **Deliberate breaks:** the paging test only checked that a row *contained* "21", and the title
  "Contract 21" contained it too, so the break "numbering restarts each page" survived. The test now
  checks the number cell itself.

**Deliberate breaks** (throwaway copies, real files hashed before and after):
- Backend: 3 of 3 caught. The list leaks other workspaces' people; a deleted account is still
  offered; a real account gets an error, not a 404.
- Frontend: 18 F6 breaks plus the 46 before, **64 of 64 caught** after the test fix (63 of 64
  before it). The F6 breaks:
  - a new search keeps the old page; paging ignored; numbering restarts each page; Previous enabled
    on page 1;
  - Clear the search does nothing; typing never searches; sort from the address ignored;
  - the gold dot never shows;
  - an oversized file is sent; a wrong file type is sent; an untitled paste is sent;
  - the new document doesn't open;
  - palette arrows don't move; the palette opens nothing; Ctrl+K doesn't open the palette;
  - switching doesn't change who you are; sign out keeps the session; offered a switch to yourself.
  The runner's `Field.tsx` path was updated for its move.

**Verification:**
- `ruff check .`, `ruff format --check .`: clean.
- `pytest --cov`: 505 passed, 1 skipped; coverage 98%.
- Postgres suite: 506 passed.
- `python scripts/floor_guard.py --base origin/main`: clean.
- `npm run typecheck`, `npm run lint`: clean. `vitest run`: 63 passed (11 files). `npm run build`:
  clean.
- **Live** (Vite and the rebuilt Docker API):
  - Opened a demo workspace from the landing page into the register.
  - The menu shows "Demo workspace, deleted in 24 hours" and offers Ben and Chloe. Switching to Ben
    showed only his two documents, with his roles.
  - ⌘K found "Commercial Lease" with the match underlined.
  - Pasted text created document 57, which opened; the register showed it as v1, with a toast.
  - A fresh tab's console had no errors. Signed out afterwards.
  - Moving the crease token was checked on the landing and sign-in pages; their creases are intact.

**Docs followed:**
- Radix Dialog, Tabs, DropdownMenu: https://www.radix-ui.com/primitives/docs/components/dialog
- WAI-ARIA combobox (list autocomplete): https://www.w3.org/WAI/ARIA/apg/patterns/combobox/
- WAI-ARIA sortable table: https://www.w3.org/WAI/ARIA/apg/patterns/table/examples/sortable-table/
- React `useEffectEvent`: https://react.dev/reference/react/useEffectEvent
- React Router `useSearchParams`: https://reactrouter.com/api/hooks/useSearchParams
- Tables restyled with CSS keep their semantics with explicit roles:
  https://adrianroselli.com/2018/02/tables-css-display-properties-and-aria.html

## 035 — 2026-11-28 — Phase 9 F9: `DESIGN.md` from the built world

**Why now:** the Phase 9 spec runs the documenter after F4 and one app screen. F6 was that screen.

**What ran:** impeccable's shipped documenter, in a fresh context, in Scan mode. No `DESIGN.md`
existed, so there was no refresh, overwrite or merge choice to make.
- **Write boundary:** exactly `DESIGN.md` and `.impeccable/design.json`.
- **Input:** the three direction contracts, `PRODUCT.md`, and the shipped code as the source of
  truth.

**What it wrote:**
- **`DESIGN.md`** (292 lines): frontmatter tokens, then the eight canonical sections (overview,
  colors, typography, layout, elevation, shapes, components, do's and don'ts). The tokens:
  - 10 colours: fold, washi, vermilion, vermilion-ink, vermilion-ink-deep, sumi, sumi-soft, gold,
    gold-edge, crease-ground;
  - 9 type roles, all Alegreya Sans: 300 for large type, 500 for controls;
  - 2 corner values (none, and the dot's 50%);
  - 7 spacing values;
  - 11 components.

  Named rules:
  - Colours: The Large-Type-Only Rule, The Ink Red Rule, The One Gold Dot Rule.
  - Type: The Light Display Rule, The Lining Figures Rule.
  - Depth: The Washi Slip Rule, The Crease Rule.
- **`.impeccable/design.json`** (schema version 2): colour ramps, 8 shadows, 9 motion tokens, 5
  breakpoints, 8 component snippets, and the narrative.

**Verified:**
- `git status` showed only the two new files.
- Each colour in the frontmatter matches `@theme` in `frontend/src/index.css`, except
  `vermilion-ink-deep` (#96251b). That one is hard-coded in three stylesheets, which the documenter
  flagged itself.
- The sidecar is valid JSON.
- I read the prose against the code; it describes what ships.
- The repository's attribution checks are clean (below).

**Disagreements the documenter found in the code** (reported, not fixed; open for a separate pass):
1. Sonner's own enter and exit animation still slides toasts in, against "nothing slides".
2. The gold dot means one thing (current) but appears on every row changed today. It is recorded
   as one meaning, not one instance.
3. The primary button's hover red `#96251b` is hard-coded in three stylesheets, not a token.
4. Duplicated code:
   - three identical primary-button classes (`.button-fold`, `.account__submit`, `.button-primary`);
   - `.account__alert` repeats `.form-alert`;
   - `.gold-dot` is defined twice.
5. Shadow tints vary across four close values, and the fold-white crease opacity across three.
6. `::selection` puts selected small text in fold-white on vermilion, which is below the
   small-text rule.
7. The Alegreya Sans 700 face is declared and self-hosted but unused.
8. `#d9ccb4` on the landing close's corner is a one-off colour.
9. Two error forms: field errors have a struck rule, form-level alerts a top rule.
10. The landing corner's arrow nudges 0.15em on hover, a small slide.
11. `shadcn/tailwind.css` and `tw-animate-css` are imported but unused.

## 036 — 2026-11-28 — Consistency pass: the 11 places the code disagreed with itself

The owner chose to settle LOG 035's list before F7. Each item, and what was done:

1. **Toasts slid in.** Sonner moves a toast through `--y`. Overrides in `index.css`, scoped under the
   toaster so they win without `!important`, hold it in place while it enters and while it is
   removed, so it fades.
   - Measured with Playwright: the toast's top edge stayed at y=820 in all 14 samples over 560ms.
   - Reduced motion turns the transition off.
   - A swipe by the visitor still moves it, because that is their gesture.
2. **The gold dot on every row changed today.** No code change. `DESIGN.md` records the rule as one
   meaning (what is current), not one instance; the index has a visible key.
3. **Hover red hard-coded.** `--color-vermilion-ink-deep: #96251b` is now in `@theme`, and the
   three stylesheets use it.
4. **Duplicated code.** One `src/components/controls.css`, loaded with the app, now holds
   `.button-primary`, `.text-button`, `.form-alert` and `.gold-dot`. It replaces:
   - `.button-fold` (landing) and `.account__submit` (account pages);
   - `.account__alert` and `.account__reference`;
   - the two `.gold-dot` copies.
5. **Shadow and crease values varied.**
   - Every shadow is now `rgb(var(--paper-shadow) / α)`, with `--paper-shadow: 70 20 12`,
     replacing four close tints. That includes the clause's text shadow and the toast's, which now
     uses the menu's shorter fall, as `DESIGN.md` says.
   - The fold-white lines on vermilion are two named tokens: `--crease-sheet` at 40% for a crease
     and `--fold-edge` at 60% where the sheet turns over. They were 0.35, 0.4 and 0.6 before.
6. **Selected text broke the small-text rule.** `::selection` is now vermilion-ink under fold white
   (5.4:1).
7. **The 700 face was unused.** In fact `<strong>` in the account menu used it, which is heavier
   than the design allows. `strong` and `b` are now set at 500, and the 700 `@font-face` and its
   file are removed; three faces ship.
8. **The one-off `#d9ccb4`.** It is now `--color-washi-fold` ("Folded Washi"), the back of a turned
   corner on washi, and is in `DESIGN.md` and the sidecar.
9. **Two error forms.** `.form-alert` is now written like a field error, beside a short struck
   rule, with its reference beneath.
10. **The arrow nudge.** The landing corner's arrow no longer moves on hover; the flap's lift is the
    motion.
11. **Unused imports.** `tw-animate-css` and `shadcn/tailwind.css` are no longer imported, and the
    `tw-animate-css` package is uninstalled. `shadcn` stays, because `components.json` and the
    spec's shadcn setup use it. CSS went from 30.5 KB to 26.0 KB.

**`DESIGN.md` and `.impeccable/design.json`** were updated by hand to match. These were small,
factual edits, so I didn't regenerate the files:
- the Folded Washi token;
- selection in Ink Vermilion;
- the two sheet-crease tokens and `--paper-shadow`;
- nothing heavier than 500, `<strong>` included;
- form-level errors written like field errors;
- toasts that fade and never slide;
- shadow values unified.

The sidecar's diff is only those values plus the new colour entry; the JSON is valid.

**Looked at** (Playwright, with the saved demo session and signed out):
- The toast's position while it appears (above).
- The sign-in error in its new form, with its reference.
- The landing close's button and folded corner.
- Selected text on the landing intro.
- The index after a switch to Ben Carter.

All as intended.

**Verification:**
- `ruff check .`, `ruff format --check .`: clean.
- `pytest`: 505 passed, 1 skipped. Postgres: 506 passed.
- `python scripts/floor_guard.py --base origin/main`: clean.
- `npm run typecheck`, `npm run lint`: clean. `vitest run`: 63 passed (11 files). `npm run build`:
  clean, three font files. `npm audit --omit=dev`: 0 vulnerabilities.
- `impeccable detect --json` on the changed stylesheets: `[]`.
- No deliberate breaks this time: the changes are CSS and class names, which jsdom doesn't render;
  they were checked in the browser instead, as above.

## 037 — 2026-11-28 — Phase 9 F7: the document workspace

**Owner's answers:**
- "Text with the margin column", chosen over three columns.
- "In place" editing, chosen over a dialog.
- "From the margin column" comparing, plus labelled selects.

The direction is recorded as a pinned contract in
`.impeccable/surfaces/frontend-src-pages-documentpage-tsx.md`.

**What was built** (`pages/DocumentPage.tsx` and `pages/document/`):
- **The band:** the document's title in fold-white. The role is a washi label (no lift, crease
  edge). Share, Rename, Upload version and New version are washi tags, shown as the role allows.
- **The margin column** (`VersionColumn`): every version, withdrawn ones included, newest first.
  - Each version: a vermilion numeral and a line form (solid live, dashed withdrawn, doubled
    restored), with the state named in words.
  - The gold dot marks the current version; the version being read sits on a vermilion square
    (`aria-current`).
  - Under it are "Restore as version N" (editors) and "Withdraw version N" (owners, through a Radix
    AlertDialog).
  - On phones it is a strip of numerals, with the words kept for screen readers.
- **Read:** the version's facts, its note, then its text. A withdrawn version shows its record and
  says its text can no longer be read, compared or restored (the API returns 410).
- **New version:** written in place on lined paper, from the current text, with an optional note.
  Saving identical text says "Nothing changed, so no version was saved."
- **Compare:** From and To come from the margin column or labelled selects.
  - It opens on the current version against the nearest earlier live version *whose text differs*
    (by `content_hash`). A restore repeats an older text, so the sample opens on 01 against 04,
    not on the identical 02 and 04.
  - A captioned table with explicit roles: struck and underlined words, and "N unchanged lines"
    to expand.
  - "Show every line"; "The two texts are identical."; the approximate notice as `role="note"`.
  - On phones each change stacks the earlier version over the later.
- **Activity:** each event as a sentence (`sentences.ts`), with "Show earlier activity".
- **Dialogs:**
  - Share (Radix): owners add people by email and role, with API errors on the email field, change
    roles and remove people; others see who has access and can leave.
  - Rename.
  - Upload version: the dropzone is now one shared `components/FileDrop.tsx`, also used by New
    document.
- **URL state:** tab, version read, the compared pair and every-line mode. The page loads lazily
  (31 KB).
- **`.page-band` moved** into `app/app.css`. Opened directly by URL, the workspace had no band:
  the index's stylesheet, where the band lived, hadn't loaded. Found by looking at fresh-load
  captures.

**Backend, from the review (test-first):** `_collapse` in `app/utils/diff.py` never turns a single
line into a `skip` row; a marker for one line takes as much room as the line. The new test
`test_context_never_hides_a_single_line` failed first. The README notes the rule.

**Tests first:** `src/pages/DocumentPage.test.tsx` (17 tests) failed before the page existed. Its
fake API holds the sample's real history: 04 restores 02 and carries 02's hash. The tests cover:
- reading, the column's states, choosing a version, and the withdrawn record;
- writing, identical text, what a viewer can't do, restoring and withdrawing;
- uploading;
- the default comparison, collapsing and expanding, the margin and select pickers, identical
  texts, and approximate results;
- activity sentences, sharing as owner and as viewer, renaming, and an unavailable document.

**impeccable steps:**
- The brief and the owner's answers.
- Captures with Playwright and a saved demo session, every view loaded fresh by URL; no console
  errors at 1440 or 390.
- **`detect --json`:** `[]`, run once.
- **Finish review:**
  - Round 1, fix. Eight items:
    - the brief's FORM line must quote the world pin;
    - the phone strip hid each state from screen readers (`display: none`);
    - withdrawn numerals at 2.77:1;
    - blank rows drawing doubled rules on phones;
    - "1 unchanged line" markers;
    - inconsistent number voice;
    - the role tag looking like a button;
    - the activity's measure.
  - Round 2, ship. Scope: the eight scored fixes. The reviewer's ceiling notes (creases on the
    reading sheet, a changed-word afterglow, folding motion between versions) stay open as craft
    headroom.
- **`DESIGN.md`:** two sections added by hand, "The Workspace Margin" and "Reading, Writing and
  Comparing", covering the number voice and labels against actions on the band.

**My own slips, caught before commit:**
- My brief's story said Compare would show changes between 02 and 04, but 04 restores 02, so they
  are identical. That led to the hash-aware default; the brief is corrected.
- A `cd ../..` put me in the repository root, where `npx tsc` fetched npm's placeholder `tsc`
  package into the npx cache. That package only prints a notice; nothing changed in the project
  (checked with `git status`).
- A cleanup command with an unguarded `rm -f $R/*.png` was refused by the safety check before
  running; it reran with `"${R:?}"`. The images I first looked at after it were the old captures,
  so I judged nothing from them.
- Two test assertions of mine were wrong (an unchanged line correctly appears on both sides; the
  share test read the first POST, not the last); both were fixed in the tests.

**Deliberate breaks** (throwaway copies, real files hashed before and after):
- Backend: "a skip stands for a single line", **1 of 1 caught**.
- Frontend: 18 F7 breaks plus the 64 before, **82 of 82 caught**. The F7 breaks:
  - the restored version not drawn doubled; the version read not marked current;
  - a withdrawn version offered for comparing; a withdrawn version read as text;
  - an identical save passing silently; the saved version not opened;
  - version numbers reused; editors able to withdraw;
  - compare opening on an identical pair; a missing document showing a raw error;
  - the comparison never collapsing; an approximate result not said; identical texts counted as
    nothing;
  - inserted words drawn as removed;
  - a role change naming the old role; a share error not on the email field; viewers able to change
    roles;
  - the tab ignored in the address.

  The first run showed 80 of 82 only because two F6 breaks no longer applied after the dropzone
  moved into `FileDrop.tsx`; retargeted, both are caught.

**Verification:**
- `ruff check .`, `ruff format --check .`: clean.
- `pytest --cov`: 506 passed, 1 skipped; coverage 98%.
- Postgres suite: 507 passed.
- `python scripts/floor_guard.py --base origin/main`: clean.
- `npm run typecheck`, `npm run lint`: clean. `vitest run`: 80 passed (12 files). `npm run build`:
  clean. `npm audit --omit=dev`: 0 vulnerabilities.
- **Live**, on the sample agreement in a demo workspace (dev API rebuilt for the diff change):
  read, compare, activity, the withdrawn record, the editor, share, the withdraw confirmation and
  the upload dialog at 1440 and 390, with no console errors.

**Docs followed:**
- Radix AlertDialog: https://www.radix-ui.com/primitives/docs/components/alert-dialog
- TanStack Query infinite queries: https://tanstack.com/query/v5/docs/framework/react/guides/infinite-queries
- Visually hidden content: https://www.a11yproject.com/posts/how-to-hide-content/


## 038 — 2026-11-30 — Phase 9 F8: notifications, the account page and the 404

**Owner's answers:**
- "Popover and page": the header's Notifications tag opens the latest notices, and "See all" leads
  to `/notifications`.
- "Rename it": the export downloads as `inkstep-export-<user id>-<date>.json`.

The direction is recorded as a pinned contract in
`.impeccable/surfaces/frontend-src-pages-account-tsx.md`.

**Backend (test-first):** `GET /auth/me/export` names its file `inkstep-export-<id>-<date>.json`.
`tests/test_account.py::test_export_downloads_as_a_named_inkstep_file` failed first. README and
CHANGELOG say so.

**What was built:**
- **The inbox** (`app/Inbox.tsx`, `app/NoticeItem.tsx`, `app/useNotices.ts`):
  - a Radix Popover from the header's Notifications tag, which replaced the Notifications link;
  - the unread count, refreshed every 60 s, in a vermilion-ink square; the tag's accessible name
    says the count, and a polite live region announces changes;
  - the four latest notices; opening one marks it read, closes the slip and goes to the version it
    is about (`/documents/9?v=5`);
  - a notice about a document you were removed from, or one that was deleted, leads nowhere;
  - "Mark all read" (disabled at zero) and a ruled "See all notifications" foot. Only the list
    scrolls.
- **`/notifications`** (`pages/Notifications.tsx`): every notice, newest first, through
  `useInfiniteQuery` with "Show earlier notifications". All and Unread are Radix Tabs kept in the
  address (`?show=unread`); there is "Mark read" on each notice and "Mark all read" on the band.
- **`/account`** (`pages/Account.tsx`):
  - **You:** name, email and member since.
  - **Your data:** "Download your data" (`api/account.ts` saves the response under the name the API
    gives in `Content-Disposition`).
  - **Delete your account:** last, behind the dashed withdrawn rule. It states the consequences,
    then asks for the password.
    - An empty field says "Enter your password to confirm."
    - A 403 puts the API's message on the field.
    - 409 and 429 are written as a form alert; the 409 links the documents to hand over.
    - Success clears every cached query, records no session and returns to `/`.
    - A demo account reads that its workspace deletes itself, with no form.
- **The 404** (`pages/NotFound.tsx`): the band with the wordmark and "No such page.", the address
  shown in the withdrawn line form, "Go to the start", and "Your documents" when signed in.
- **Routes:** `/notifications` and `/account` load lazily (3 KB and 6 KB of JS). The `Placeholder`
  stand-in is deleted.
- **`ErrorNote`** moved from the workspace's `ReadPanel.tsx` to `components/ErrorNote.tsx`, so
  other pages don't pull workspace code into their chunks. `ReadPanel.tsx` re-exports it.

**Tests first:** `src/pages/f8.test.tsx` failed before the pages existed (10 tests; an 11th, on
where a notice leads, came from the breaks below). It covers:
- the inbox count, its list and opening a notice;
- mark all read and See all;
- the page and its Unread filter, and mark read one and all;
- where a notice leads;
- the download's file name;
- deletion's empty, 403, 409 and 429 cases and success;
- the demo account;
- the 404, signed out and signed in.

`routes.test.tsx` now expects the new 404 heading.

**impeccable steps:**
- The brief and the owner's answers.
- Captures with Playwright at 1440 and 390, from a fresh demo session and a newly registered member
  (two of the demo's notices were marked read so the read state shows). My first look fixed:
  - "See all" hidden under a scrolling slip;
  - a doubled rule over the dashed one;
  - list markers lost to the reset;
  - the 404's link without its underline.
- **`detect --json`:** `[]`, run once.
- **Finish review:**
  - Round 1, fix. Six items:
    - the account band needs the name as a state label;
    - the 404's title belongs on the band;
    - read notices in sumi-soft;
    - one primary per view ("Download your data" became a large tag);
    - whole notices in the inbox (four, with a ruled foot);
    - two-line notices on phones ("Mark read" on the time's row).

    The rule for a label on the band moved from the workspace's stylesheet to `app.css`, so both
    bands share it. The reviewer's ceiling note (a richer turned-corner mark) was answered: the
    palette uses the same mark, so they are one device.
  - Round 2, fix: one regression. The 40px "Mark read" target pushed the time away from its words on
    unread rows; a negative block margin keeps the target and the rhythm.
  - Round 3, ship.
- **`DESIGN.md`:** "Notices" and "The Account Page and the 404" added by hand. The primary-button
  rule names the new primaries and the large tag beside them.

**Deliberate breaks** (throwaway copies, real files hashed before and after):
- Backend: "the export not named as an Inkstep file", **1 of 1 caught**.
- Frontend: 19 F8 breaks plus the 82 before, **101 of 101 caught**. The F8 breaks:
  - the Unread filter not sent; the Unread tab not filtering;
  - a notice not leading to its version; a removed document's notice linking to it;
  - marking read not refreshing the count; opening a notice in the inbox not marking it read;
  - the trigger not naming the count; the inbox fetching a whole page;
  - Mark all read enabled at zero, in the inbox and on the page;
  - unread shown by style alone;
  - the export not saved under the API's name;
  - an empty password sent; a wrong password not on the field; a deleted account still signed in;
  - the 409 not listing documents; a demo account offered a password form;
  - the 404 offering documents when signed out; the 404 not showing the address.

  The first run caught 17 of 19. Two survived because my tests had gaps:
  - The fixture's link-less notice had no `document_id`, so the removed/deleted rule was never
    reached. A new test checks `noticeHref` directly.
  - Nothing checked the inbox's "Mark all read" after everything was read. An assertion was added.

  Both are caught now.

**My own slips, caught before commit:**
- The Unread tab's accessible name includes its count ("Unread 2"). My test asked for exactly
  "Unread"; it now matches the name's start, and the count stays audible.
- My first `pytest -q` read showed no summary line, because the project's `addopts` already sets
  `-q`. I reran both suites without it to read the counts below.

**Known, not new:** for a member who isn't in a demo workspace, `GET /demo/workspaces/current`
answers 404 and the browser logs it. The account menu has made this call since F6; the account page
shares its cached answer.

**Verification:**
- `ruff check .`, `ruff format --check .`: clean.
- `pytest --cov`: 507 passed, 1 skipped; coverage 98%.
- Postgres suite: 508 passed.
- `python scripts/floor_guard.py --base origin/main`: clean.
- `npm run typecheck`, `npm run lint`: clean. `vitest run`: 91 passed (13 files). `npm run build`:
  clean. `npm audit --omit=dev`: 0 vulnerabilities.
- **Live**, against the rebuilt API container: the inbox, the page, the account page (demo and
  member) and the 404 at 1440 and 390. No console errors except the known 404 above.

**Docs followed:**
- Radix Popover: https://www.radix-ui.com/primitives/docs/components/popover
- Radix Tabs: https://www.radix-ui.com/primitives/docs/components/tabs
- TanStack Query infinite queries: https://tanstack.com/query/v5/docs/framework/react/guides/infinite-queries
- React Router lazy routes: https://reactrouter.com/start/data/route-object#lazy
- `Content-Disposition`: https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Disposition
- `URL.createObjectURL`: https://developer.mozilla.org/en-US/docs/Web/API/URL/createObjectURL_static

## 039 — 2026-11-30 — Phase 9 F10: frontend tests, and a focus bug they found

**What F10 asked for** (`docs/specs/phase-9-frontend-build.md`), and what was already there:
- **The API client and its error handling:** covered by `api/client.test.ts` (8 tests). The gap was
  the export, which `api/account.ts` fetches outside `api()`. It got `api/account.test.ts` (6):
  - the file name;
  - freeing the object URL;
  - the API's message and reference;
  - a non-JSON failure;
  - a network failure;
  - the DELETE body with the CSRF header.
- **The auth guard and the CSRF header:** covered, except the guard's failed session check. A new
  test checks the alert, its reference, that it neither admits nor redirects, and Try again.
- **The comparison view:** only tested through the whole page. `ComparePanel.test.tsx` (9) covers:
  - the request's `context`;
  - the caption and headers;
  - segments inside a changed line;
  - whole inserted and removed lines;
  - the skip control and spacing-only rows;
  - the counts with singulars;
  - the approximate notice;
  - the labelled selects;
  - a failure with a retry.
- **The version margin:** `VersionColumn.test.tsx` (6) covers `lineForm`, the three line forms in
  words, `aria-current` on the version read only, the keyboard (Tab order, Enter opens), and the
  compare toggles (named, pressed, keyboard, none on a withdrawn version).
- **The share dialog:** `ShareDialog.test.tsx` (7) covers:
  - the modal's name and description, with the page hidden behind it;
  - the focus trap (Tab and Shift+Tab stay inside) and focus return on Escape and on Close;
  - every control's name;
  - the role options and the viewer default;
  - the field errors;
  - the read-only view.

**The bug the focus test found:** after Escape, focus went to `<body>` and not back to Share. I
checked it in Chromium before treating it as real: Share, Rename and New document all left focus on
`<body>`. Radix 1.3.1 returns focus through `context.triggerRef`, which only `Dialog.Trigger` fills,
and every dialog here is opened by state from a plain button, a menu or ⌘K. Keyboard and
screen-reader users lost their place (WCAG 2.4.3).
- **Fix:** `lib/useReturnFocus.ts`. `onOpenAutoFocus` runs before Radix moves focus in, so it
  records the opener; `onCloseAutoFocus` focuses it again, unless it has left the page (a withdrawn
  version's button).
- **Wired into:** the workspace's Share, Rename and Upload version (one `Sheet`), the Withdraw
  confirmation, New document and the ⌘K palette.
- **Tests:** `lib/useReturnFocus.test.tsx` (2), plus a focus-return test in each place
  (`Documents.test.tsx` for New document and the palette, `DocumentPage.test.tsx` for Withdraw).
- **Checked again in Chromium:** focus returns to Share, Rename and New document.

**Coverage** (new dev dependency `@vitest/coverage-v8` ^5.1.2, approved by the owner; `npm audit`:
0 vulnerabilities):
- `npm run test:coverage` (`vitest run --coverage`). It reports text only and writes no files.
- Configured in `vite.config.ts`: app code only, excluding tests, `schema.d.ts` and `main.tsx`.
- **Measured:** 89.19% statements, 84.36% branches, 86.78% functions, 91.44% lines (124 tests). These
  numbers are for F11's floor.
- **Largest gap left:** the landing's pointer drag (`FoldColumn.tsx`), which reads
  `getBoundingClientRect` and can't be measured in jsdom. Its keyboard and choosing paths are
  already covered by F4's tests and breaks.

**Deliberate breaks** (throwaway copy, real files hashed before and after):
- **Before the new tests:** 16 breaks of code that already existed, run with the new test files
  removed: **3 of 16 caught**. That measures what F10 added.
- **With them:** 22 of the 23 new breaks were caught. That includes the seven focus breaks:
  - the hook's `focus()`;
  - its `preventDefault()`;
  - its `isConnected` check;
  - each of the four wirings.
- **The survivor was an equivalent mutant, removed from the runner:** "removed line repeated on the
  right" also drew a `delete` row's new text. The API never sends new text on a delete row
  (`app/utils/diff.py:260`), so the mutant can't change behaviour.
- **Full run, every phase:** **123 of 123 caught** (101 before F10, plus the 22 kept).

**My own slips, caught before commit:**
- Three comparison tests rendered the panel twice without unmounting the first. They passed, but a
  query could have matched the stale copy, so each now calls `cleanup()` first.
- Spreading DOM collections failed the typecheck (no `DOM.Iterable` in this project's `lib`); they
  use `Array.from`.
- The export tests swapped `URL.createObjectURL` on the real `URL` object, which
  `unstubAllGlobals` doesn't undo. The originals are now put back after every test, and the spies
  restored.

**Verification:**
- `ruff check .`, `ruff format --check .`: clean.
- `pytest --cov`: 507 passed, 1 skipped; coverage 98%.
- Postgres suite: 508 passed.
- `python scripts/floor_guard.py --base origin/main`: clean.
- `npm run typecheck`, `npm run lint`: clean. `vitest run`: 124 passed (18 files). `npm run build`:
  clean. `npm audit --omit=dev`: 0 vulnerabilities.

**Docs followed:**
- Vitest coverage: https://vitest.dev/guide/coverage
- Radix Dialog content focus events: https://www.radix-ui.com/primitives/docs/components/dialog#content
- Testing Library user-event keyboard and tab: https://testing-library.com/docs/user-event/convenience#tab
- WCAG 2.4.3 Focus Order: https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html

## 040 — 2026-11-30 — Phase 9 F11: the frontend in CI and in CONSTRAINTS.md

**Approval:** the owner said "Start F11" after being told it changes CI. No new dependency: the
budget check is Python standard library, and the CI steps use the same `actions/*` versions as the
other jobs.

**The CI job** (`.github/workflows/ci.yml`, `frontend`):
1. `npm ci --ignore-scripts`: the lockfile only, no install scripts.
2. `npm run typecheck`, `npm run lint`.
3. `npm run test:coverage`: fails below the coverage floors.
4. `npm run build`.
5. `python scripts/bundle_budget.py`.

Node comes from `frontend/.nvmrc`, cached on the lockfile. Before writing the job I ran it from a
clean copy of the tracked files: install, typecheck, lint, 124 tests, build and budget all passed,
so nothing needs an install script.

**The numbers, in one place:** `frontend/quality.json`.
- **Coverage floors:** statements 88.5, branches 83.5, functions 86, lines 90.5. That is the measure
  of LOG 039 (89.19 / 84.36 / 86.78 / 91.44) less the backend's 0.5-point tolerance, rounded down to
  the half point. `vite.config.ts` reads them as Vitest's `coverage.thresholds`.
- **Bundle budget** (gzip level 9, kB of 1,000 bytes):
  - initial JavaScript at most 133 kB: measured 126.6, the entry script and its preloads as
    `dist/index.html` lists them;
  - all JavaScript at most 232 kB: measured 221.0, lazy routes included.

  About 5% headroom on each.

**`scripts/bundle_budget.py`:** exits 0 within budget, 1 over, 2 when it can't run (no build, no
entry script, no budget), like the floor guard. `tests/test_bundle_budget.py` (7) builds small
`dist` folders of random bytes, so the gzip sizes are predictable. It covers:
- the entry and its preload counted, a lazy chunk not;
- the total;
- that sizes are gzipped;
- each "can't run" case.

It calls `main()` directly, not as a subprocess, so it needs no `noqa` and no exception row.

**Keeping the stated and the enforced numbers equal:** the floor guard watches `CONSTRAINTS.md`.
The numbers that actually gate CI live elsewhere: `--cov-fail-under=97.5` in `ci.yml` (already
true for the backend) and now `quality.json`. Lowering one of those wouldn't have been seen.
`tests/test_constraints_sync.py` reads each row's numbers with the guard's own parser
(`rule_key`, `thresholds`). It fails unless:
- the backend floor in CI equals the "Coverage" row;
- `quality.json`'s floors and budgets equal the "Coverage (frontend)" and "Bundle (frontend)" rows;
- Vitest takes its thresholds from that file;
- CI runs `test:coverage` and the budget.

**`CONSTRAINTS.md`:**
- New rows: Lint (frontend), Tests (frontend), Coverage (frontend), Bundle (frontend), In step.
- The two floor lines name the frontend's suppressions and focused tests.
- "Last reviewed" is now 2026-11-30.
- Each new number has "at least" or "at most" right before it, so the guard can judge a change by
  its direction.

**The floor guard, test-first** (`tests/test_floor_guard.py`, 13 new cases failed before the change):
- Frontend test files count as tests (`*.test.*` and `*.spec.*`, `ts`, `tsx`, `js`, `mjs`, `cjs`),
  so deleting one or removing its `expect(` lines is flagged.
- New skips: `.only(` (it silently drops every other test), `.skipIf(`, `.todo(`, `xtest(`,
  `xdescribe(`.
- New suppressions: `@ts-expect-error`, `@ts-nocheck`, and `v8`, `istanbul` or `c8 ignore`.
- A test whose name merely contains "only" is not flagged.

**`AGENTS.md`:** the commands table lists the frontend checks and the budget, and "Always" includes
them.

**Deliberate breaks** (throwaway repository copy, real files hashed before and after): **13 of 13
caught.**
- **Guard:** misses `.only`, `skipIf` and `todo`; misses TS and coverage suppressions; frontend tests
  not treated as tests.
- **Budget:** preloads left out; never failing; a page with no entry script passing; sizes not
  gzipped.
- **Sync:** a floor lowered in `quality.json`; a budget raised there; Vitest's thresholds removed;
  the backend floor lowered in CI only; CI no longer running the budget; CI running plain tests
  without the floors.

The first run applied 11 of 13. Two break patterns of mine were escaped wrong and never applied;
rebuilt from the guard's real lines, both are caught.

**End-to-end** (copies and a clone; the real `quality.json` hash checked unchanged):
- Vitest with a 95% statements floor exits 1: "Coverage for statements (89.19%) does not meet
  global threshold (95%)".
- The real build against a 120 kB initial budget exits 1.
- Lowering "statements at least 88.5%" to 80% in a clone's `CONSTRAINTS.md` gives exactly one
  `[threshold-loosened]`; raising it to 89% is clean.

  My first try at this also copied `floor_guard.py` into the clone's root by mistake, and the guard
  rightly flagged that stray file. The clean rerun is the one recorded.

**Verification:**
- `ruff check .`, `ruff format --check .`: clean.
- `pytest --cov --cov-fail-under=97.5`: 532 passed, 1 skipped; coverage 98.36%.
- Postgres suite: 533 passed.
- `python scripts/floor_guard.py --base origin/main`: clean.
- `npm run typecheck`, `npm run lint`: clean. `npm run test:coverage`: 124 passed, every floor met.
  `npm run build`: clean. `npm audit --omit=dev`: 0 vulnerabilities.
- `python scripts/bundle_budget.py`: 126.6 of 133 kB, and 221.0 of 232 kB.

**Docs followed:**
- Vitest coverage thresholds: https://vitest.dev/config/coverage#coverage-thresholds
- actions/setup-node (`node-version-file`, npm cache): https://github.com/actions/setup-node#readme
- `npm ci`: https://docs.npmjs.com/cli/commands/npm-ci
- Vite `modulepreload` for the initial load: https://vite.dev/guide/features#preload-directives-generation

## 041 — 2026-11-30 — Phase 9 F12: the whole product on one URL

**What was built:**
- **`frontend/Dockerfile`:** two stages.
  - `node:26-alpine` (Node 26.13.1, matching `.nvmrc`) builds from the lockfile with
    `npm ci --ignore-scripts`, as CI does.
  - `nginxinc/nginx-unprivileged:1.30-alpine` (nginx 1.30.6, NGINX's own image) serves the build as
    a non-root user on 8080. `docker exec … id` gave uid 101 (nginx).
- **`frontend/nginx/default.conf`:**
  - `/api/` goes to `api:8000`, with `X-Forwarded-For` set to the client's address (not extended),
    and `client_max_body_size 11m`.
  - `/assets/` is cached for a year (`immutable`, hashed names) and gives 404 when missing.
  - Every other path falls back to `index.html`, revalidated (`no-cache`); the router shows its own
    404.
  - `server_tokens off`; gzip for CSS, JS, SVG and JSON.
- **`frontend/nginx/security-headers.conf`:** the API's set of OWASP headers, plus a CSP for the
  app:
  - `script-src 'self'`, `img-src 'self' data:` (the paper grain), `object-src 'none'`,
    `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`;
  - included per location, because nginx drops server-level `add_header` in any location that adds
    its own;
  - `/api` adds none, so API responses carry exactly one CSP (checked: one).
- **`docker-compose.yml`:**
  - the `frontend` service on 8080;
  - a fixed network (`10.212.84.0/24`) so nginx can have a fixed address (`.10`);
  - the API's `FORWARDED_ALLOW_IPS` set to that address alone. Not the whole network: the host
    reaches port 8000 through the network's gateway, which is inside it.
- **README:**
  - the Quick start is one command, and the app is at <http://localhost:8080>;
  - the intro, the architecture sketch, the layout, the commands (frontend dev server, checks,
    budget) and the four CI jobs are updated;
  - deploy notes for the frontend container, the fixed address and HTTPS.

**Checked against the running stack** (through port 8080 unless said):
- `/` and `/documents/9` give 200 `text/html` with the CSP and headers, and `Server: nginx` with no
  version.
- An asset gives `immutable` and gzip; a missing asset gives 404.
- `/api/health/ready` gives the API's own headers and `no-store`.
- `/metrics` is not reachable: that path is the app's page.
- A demo workspace through 8080 sets the session cookie; `/api/auth/session` returns the user; a
  write without the CSRF header gets 403.
- **Client addresses**, proved with the demo limit (5 per address per hour), since the access log
  doesn't record addresses:
  - from the host through nginx, each request forging a different `X-Forwarded-For`: 201 four
    times, then 429;
  - a forged header sent straight to 8000: 429 too;
  - another container through nginx: 201, so the API counts each visitor's own address, not
    nginx's.

  The check used curl's official image, `curlimages/curl:8.17.0`. The API was restarted after, to
  clear the limiter.
- **Body size:** a 10.5 MB upload gets the API's own `413 payload_too_large` JSON.
- **Found and fixed:** a 12.5 MB upload got nginx's HTML 413 page, which the app could only show as
  "HTTP 413". An `error_page 413` now answers in the API's error shape with the same words.
- **The CSP in Chromium** (`walk.mjs`):
  - the path: landing → demo from the corner → documents → a document → Compare → notifications →
    account (download and toast) → the 404;
  - no console errors and no CSP violations; the toast is styled (`position: fixed`), and the
    download is named `inkstep-export-…`.
- **Why styles need `'unsafe-inline'`:** the same walk with it removed was blocked twice.
  - Sonner's runtime `<style>`: toasts fell back to `position: static`.
  - An initially empty `<style>` from Radix's scroll lock (`react-style-singleton`), whose rules are
    computed, so no fixed hash could allow it.

  Scripts stay `'self'` only. The config's comment names both.

**A warning found by the walk, fixed test-first:** opening a lazily loaded page directly
(`/sign-in`, `/account`, …) logged React Router's "No `HydrateFallback` element provided" and
rendered nothing. A pathless root route now has one `hydrateFallbackElement`: a screen-reader-only
"Loading…" status.
- `src/routes.fallback.test.tsx` failed first. It is in its own file, because React Router warns
  once per module and an earlier test could hide the warning.
- Direct loads of five pages in Chromium: no console errors or warnings.

**Clean clone:** the change was laid on a fresh clone, with no `node_modules` and no `dist`.
- Compose named it as its own project, with a new database volume. My stack was stopped first
  (volume kept).
- `docker compose up --build -d`: up in 9 s (Docker's layer cache).
- The app gave 200, `/api/health/ready` was ok, and the seed ran.
- The browser walk had no console errors, warnings or CSP violations.
- `asha@demo.example` signed in to "Documents." with 4 documents. The one 404 there is
  `/api/demo/workspaces/current`, the known check for non-demo accounts (LOG 038).
- After: `docker compose down -v` removed only `sldm-clean_postgres_data`; my stack came back with
  its own volume.

**Deliberate breaks:**
- **Frontend copy:** "lazy pages opened directly have no fallback", **1 of 1 caught**.
- **nginx, live:** a variant took nginx's fixed address with a broken config, and the same check
  ran. **3 of 3 caught.**
  - no `X-Forwarded-For`: after the host used its 5, another container got 429, because every
    visitor was nginx;
  - no `error_page 413`: 12.5 MB got the HTML page back;
  - no header include on pages: `/` still served 200 but with no CSP.

  My first try at the third used a BSD `sed` expression that failed, so the variant ran with an
  empty config. "No CSP" then proved nothing, and I didn't count it. Redone with an exact edit
  (diff shown), with a check that the variant still served the page.

**Verification:**
- `ruff check .`, `ruff format --check .`: clean.
- `pytest --cov --cov-fail-under=97.5`: 532 passed, 1 skipped; coverage 98.36%.
- Postgres suite: 533 passed.
- `python scripts/floor_guard.py --base origin/main`: clean.
- `npm run typecheck`, `npm run lint`: clean. `npm run test:coverage`: 125 passed, every floor met.
  `npm run build`: clean. `npm audit --omit=dev`: 0 vulnerabilities.
- `python scripts/bundle_budget.py`: 126.6 of 133 kB, and 221.0 of 232 kB.
- `docker compose config -q`: valid.

**Docs followed:**
- nginx proxy module: https://nginx.org/en/docs/http/ngx_http_proxy_module.html
- nginx `add_header` inheritance: https://nginx.org/en/docs/http/ngx_http_headers_module.html#add_header
- NGINX unprivileged image: https://github.com/nginx/docker-nginx-unprivileged
- Compose fixed addresses: https://docs.docker.com/reference/compose-file/services/#ipv4_address-ipv6_address
- uvicorn proxy headers: https://www.uvicorn.org/settings/#http
- React Router `hydrateFallbackElement`: https://reactrouter.com/start/data/route-object#hydratefallback
- OWASP HTTP Headers Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html

## 042 — 2026-12-01 — Checkpoint review: the landing fold column

**What the owner saw:** clicking 01, 02 or 03 in the landing page's fold column changed the text too
fast and looked like a glitch. In their screenshot, 01 was selected but the sheet showed no text.

**What I measured** (headless Chromium, 1440×900, the Compose app on :8080, sampled every frame):
- **The blank sheet, a bug:**
  - the text panel was left turned edge-on (90°, invisible) and stayed that way until reload;
  - one click from 04 to 03 left it blank in 13 of 15 runs, 04 to 01 in 0 of 15, and 01 then 03
    after 500 ms in 15 of 15.
- **Cause:** `settled()` in `useFoldSequence.ts` has a deadline that forces a fold's animations to
  end when a hidden tab doesn't run them. It was never cleared.
  - About 460 ms after a lift started, it called `finish()` on that lift, which the fold had already
    cancelled.
  - `finish()` brings a cancelled animation back, and the lift's `fill: 'forwards'` then held the
    panel edge-on.
  - Only the step's cleanup cancelling it again afterwards undid that, so the result depended on
    timing.
- **The speed:** a click folded through every version between. 04 to 01 was three folds in 1.35 s:
  - each version in between lay flat for about 0.2 s;
  - the paragraph changed partway through (clause 4, then clause 3);
  - the highlight on changed words restarted at each step.

**What changed:**
- **Folding to a chosen version:** the sheet now folds once, straight to the version chosen. Replay
  still asks for one version at a time and pauses 1.5 s on each.
- **`settled()`:** clears its deadline as soon as the animations finish or are cancelled, so it can
  only finish animations that are still running.
  - I had also added a second guard: finishing only animations still playing. Either fix alone
    clears the bug, so no test could fail on the second, and I dropped it rather than keep an
    untestable guard.
- **DESIGN.md:** the motion rule now says that a chosen version is reached in a single fold.

**Tests first:**
- **A stand-in for `element.animate`:** `Landing.test.tsx` now has one. jsdom has none, so every
  earlier test took the swap-directly path, and the real fold never ran in a test.
  - The stand-in follows the browser's rules: `finish()` brings back a cancelled animation, and
    `fill: 'forwards'` holds its end.
- **New and changed tests, all failing before the fix:**
  - **New:** with motion, a chosen fold lifts each panel once and leaves none held;
  - **New:** choosing again mid-lift ends flat, on the last choice;
  - **Changed:** "the sheet folds one fold at a time" (04, 03, 02, 01) became "reached in one fold"
    (04, 01). The owner approved that change in behavior, and the clause checks are kept.
  - Fixing the jump first left the two "held" checks failing on the timer bug alone.

**Deliberate breaks** (in `scratchpad/fe-breaks/frontend`; the real file's hash was the same before
and after): 2 of 2 caught.
- Deadline never cleared: 2 tests failed.
- Stepping through the versions between again: 2 tests failed.

**Real browser, after rebuilding the frontend container:**
- 04 to 01 is one fold of about 0.4 s.
- 0 of 90 runs left the sheet blank, across six click patterns, including the two that were 13/15
  and 15/15.
- Replay went 04, 01 (at 0.35 s), 02 (1.7 s), 03 (3.6 s), 04 (5.6 s), and ended flat.
- A drag down the column and back ended flat on 02 with its text.
- No console errors.

**Verification:**
- `ruff check .`, `ruff format --check .`: clean.
- `pytest --cov`: 532 passed, 1 skipped; coverage 98%.
- Postgres suite: 533 passed.
- `python scripts/floor_guard.py --base origin/main`: clean.
- `npm run typecheck`, `npm run lint`: clean. `npm run test:coverage`: 127 passed; coverage
  91.66 / 85.01 / 89.8 / 93.54, up from 89.19 / 84.36 / 86.78 / 91.44, because the real fold path
  is now tested. The floors are unchanged.
- `npm run build`: clean.
- `python scripts/bundle_budget.py`: 126.6 of 133 kB, and 221.0 of 232 kB.

**Docs followed:**
- Web Animations, finishing an animation: https://www.w3.org/TR/web-animations-1/#finishing-an-animation-section
- MDN `Animation.finish()`: https://developer.mozilla.org/en-US/docs/Web/API/Animation/finish
- TypeScript `erasableSyntaxOnly` (no parameter properties): https://www.typescriptlang.org/tsconfig/#erasableSyntaxOnly

## 043 — 2026-12-01 — Phase 10 spec approved

**What happened:**
- The owner asked to start Phase 10.
- No Phase 10 spec existed, so I wrote `docs/specs/phase-10-verification-and-launch.md` from
  `PLAN.md`, the items Phases 7 and 9 deferred, and the review in LOG 042.
- **Approved** on 2026-12-01, with the recommended answer to each open question:
  1. A Playwright suite with axe checks in a new CI job. This adds the dev dependencies
     `@playwright/test` and `@axe-core/playwright`, and the CI change, both approved by this answer.
  2. One pass by each of the four audit agents, with no review loops.
  3. Deploy notes and a production Compose file with Caddy for HTTPS, tested locally, without a live
     deploy.
  4. A `v1.0.0` tag, pushed only after the owner's final review.
- **Found while writing the spec:**
  - `PLAN.md` suggested hosting the frontend on Vercel or Netlify. That no longer fits: since F12
    the app and API share one origin, and the session cookie and CSRF header depend on it. The spec
    records this, and splitting the sites is out of scope.
  - `GET /auth/session` doesn't say whether an account is a demo account. That is why the frontend
    asks `/api/demo/workspaces/current` for everyone, and members log a 404 (V1).

**V0, records:**
- `PLAN.md`: Phase 9 ticked as done (LOG 026–042), with its frontend CI job and Compose setup.
  Phase 10 is now in progress, with its spec.
- The resume point is updated.

## 044 — 2026-12-01 — Phase 10 Slice A: the end-to-end suite, and what it found

**V1, the demo check for members** (commit 842e071):
- **Backend:** `UserResponse` gains `is_demo`, read from `demo_workspace_id` (pydantic
  `validation_alias` and a before-validator). So `/auth/session`, `/auth/me` and every auth
  response say whether an account is a demo account.
- **Demo route:** it rebuilt its response from `session.model_dump()`, which dropped the field. It
  now passes the session's models as they are.
- **Frontend:** the account menu and the account page ask `/api/demo/workspaces/current` only when
  `is_demo` is true.
- **Tests first:**
  - a backend test checks the session, `/me` and the demo response;
  - a frontend test opens a member's account page and menu, and expects no request to `/api/demo/`.
  - Both failed before the fix. The demo-switch unit test's fake session gained `is_demo: true`,
    as the API now sends it.
- **Breaks:** 3 of 3 caught (the menu asking every account, the page asking every account,
  `is_demo` always false).

**Dependency found on the way** (commit ba1b491):
- `npm audit` began reporting GHSA-ghv9-86vm-4v8m (critical: command injection on Windows) for
  `cross-spawn` 7.0.6, pulled in by eslint and the shadcn CLI. It wasn't in the bundle.
- `npm audit fix` moved it to 7.1.2, within every dependent's range; only the lockfile changed.
- **Caution, recorded:** every fixed release is only 2–3 days old (7.1.0 came on 2026-11-28).
  - They were published by the package's long-time maintainer.
  - `npm audit signatures`: 525 packages with verified registry signatures, 225 with attestations.

**V2, the end-to-end suite** (`frontend/e2e/`, `frontend/playwright.config.ts`):
- **Dev dependencies, approved with the spec:** `@playwright/test` 1.65.1 (2026-11-13; the same
  Chromium build as the local cache) and `@axe-core/playwright` 4.14.0 (2026-10-15). I chose
  4.14.0 over 4.14.1, which was a week old.
- **What runs:** Chromium at 1440×900 and at 390×844 (touch), against Docker Compose on :8080.
  - A fixture fails any test on a console error or an uncaught exception. A test allows only the
    status lines it causes on purpose: a wrong password (401/403), a refused deletion (409), and a
    non-member's 404.
  - `expectAccessible` runs axe-core with the tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and
    `wcag22aa`.
- **19 flows at 2 sizes, 38 runs:**
  - landing: folding to a chosen version, which ends flat (LOG 042), and Replay;
  - sign in, sign up, and the 404;
  - sign-up errors; sign out; a wrong password; the return path;
  - a new document by paste, PDF and DOCX; search, and pages of 20;
  - write, withdraw, restore, compare and activity;
  - share with roles; a viewer leaves; a non-member gets "not found"; a share notification;
  - the notifications inbox and page;
  - the account export, and deletion (refused, then done);
  - the demo workspace with account switching.
- **Tooling:** `tsconfig.e2e.json` brings the suite into `npm run typecheck`, and ESLint already
  covers it. Vitest only collects `src/`. The files are named `*.spec.ts`, so the floor guard treats
  them as tests.

**What the suite found, all fixed** (commit 74053f8):
1. **Sign out landed on `/sign-in`**, not the start. It cleared the session while still on a
   signed-in page, and that page's guard redirected before `navigate('/')` finished. The unit
   test passed because of jsdom's timing. It now awaits `navigate` (a promise in data mode), then
   clears the session.
2. **Deleting an account:** the same bug and the same fix.
3. **Accessibility, `label-content-name-mismatch`, WCAG 2.5.3**, three controls named in ways
   that left out visible text:
   - the account menu (`aria-label` over an initial and the name);
   - the notifications button with unread notices (`aria-label` over the word and the count);
   - the sign-in and sign-up page's demo button (named by its first line only).

   Each is now named by its content. The demo button's two lines are separated by a space, because
   the name was "insteadPrivate". The notifications name is one phrase hidden visually, because a
   separate comma came out as "Notifications , 1".
   - The demo-button unit test now expects the full name, in place of its old `aria-describedby`
     check.

**Deliberate breaks** (each built in `scratchpad/fe-breaks/frontend`, served with `vite preview`
on :5199, against the same API; a baseline run of the unbroken copy passed first): 3 of 3 caught.
- Sign out clears the session before leaving: "sign out…" failed at both sizes (`/sign-in`).
- The inbox button named by `aria-label` again: axe failed at both sizes.
- Members ask for a demo workspace again: the console guard failed the account flow at both sizes.

**CI:** a new `e2e` job.
- It installs from the lockfile, then installs Chromium with `npx playwright install --with-deps`.
- It runs `docker compose up --build -d` and waits for `/api/health/ready` through nginx, then runs
  `npm run e2e`.
- On failure, it uploads the report and traces and prints the services' logs.
- `CONSTRAINTS.md` gains an "End to end" row, and `AGENTS.md` the command and the "Always" line.

**Verification:**
- `ruff check .`, `ruff format --check .`: clean.
- `pytest --cov`: 533 passed, 1 skipped; coverage 98%.
- Postgres suite: 534 passed.
- `npm run typecheck`, `npm run lint`: clean. `npm run test:coverage`: 128 passed; coverage
  91.65 / 85.01 / 89.8 / 93.53.
- `npm run build`: clean. `python scripts/bundle_budget.py`: 126.6 of 133 kB, and 221.0 of
  232 kB. `npm audit`: 0.
- `npm run e2e`: 38 passed, 0 flaky.

**Docs followed:**
- Playwright test configuration and CI: https://playwright.dev/docs/test-configuration, https://playwright.dev/docs/ci
- axe-core with Playwright: https://playwright.dev/docs/accessibility-testing
- WCAG 2.2, Label in Name: https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html
- React Router `useNavigate` (a promise in data mode): https://reactrouter.com/api/hooks/useNavigate
- Pydantic validation aliases: https://docs.pydantic.dev/latest/concepts/alias/#validation-alias

**The floor guard, before the push:**
- It flagged `[assertion-removed]` in `auth.test.tsx`: the old `aria-describedby` check had become
  the name in the query, which is not an assertion line.
- Instead of recording an exception, I added `expect(demo.getAttribute('aria-labelledby')).toBeNull()`,
  which states the rule the fix depends on.
- Re-adding `aria-labelledby` in the throwaway copy failed that test (1 of 1 caught), and the floor
  guard is clean.

**First CI run of the `e2e` job: failed** (the other four jobs passed). Two problems, both fixed:
1. **The frontend image didn't build.** I had left `tsconfig.e2e.json` out of the image through
   `.dockerignore`, but `tsconfig.json` references it, and the image's `tsc -b` follows references.
   - My local image had been built before that exclusion, so I didn't see it.
   - Now only `e2e/` and the reports are left out. `docker compose build --no-cache frontend` builds.
2. **Rerunning the suite locally hit the demo limit.** The API allows 5 workspaces per address per
   hour, and each run opens 2, so the phone flow got 429 on today's sixth workspace.
   - `docker-compose.e2e.yml` raises `DEMO_WORKSPACES_PER_IP` for the end-to-end stack only. CI,
     `AGENTS.md` and `CONSTRAINTS.md` use it.
   - The limit itself stays covered by the backend tests.
   - The default stack is unchanged.
- After both fixes: 38 passed against the override stack.

**Second CI run: 37 of 38.** The Chromium install step first failed twice: the runner's Ubuntu
mirrors timed out (18 kB/s, then "Could not wait for server fd"). The third attempt installed.
- **Then the phone sign-out flow landed on `/sign-in`.** Awaiting `navigate` wasn't enough on a
  slower machine: the router applies the navigation in a React transition, so the signed-in page
  and its guard were still mounted when the session was cleared.
- **Reproduced locally** with Chromium's CPU slowed 6×: 12 of 12 sign-outs landed on `/sign-in`.
  Deletion: 5 of 5 at 6× and at 20×, 0 of 5 at 1×.
- **The fix:** `navigate('/', { replace: true, flushSync: true })` in both places. React Router's
  option commits the navigation with `ReactDOM.flushSync` instead of `startTransition`.
  - After it, sign out at 6× landed on the start in 12 of 12.
- **The suite now slows the CPU** around both steps (`slowCpu`, Chromium's
  `Emulation.setCPUThrottlingRate`). It also checks that the visitor stays on the start page
  (`expectSettledOnStart`).
  - A URL check alone passed on the moment the address was `/`, before the guard redirected. That
    is why my first break of the deletion fix survived.
- **Breaks, behind nginx:** the broken copy was built as the frontend image and run at nginx's
  fixed address in place of the real one, which was restored afterwards. 2 of 2 caught.
  - Without `flushSync` in sign out, the flow failed (phone).
  - Without it in deletion, the flow failed at both sizes.
- **The `vite preview` copy didn't reproduce the race**, so breaks that depend on timing now run
  behind nginx, as CI does.
- After the fix: unit tests 128 passed; e2e 38 passed; build and bundle budget unchanged.
- **Pushed with a floor violation, my error.** My command chain ran `git push` after the floor
  guard with `;` instead of `&&`, so 8179f69 went out although the guard had flagged
  `[assertion-removed]` in `account.spec.ts`: `toHaveURL('/')` had become a helper call.
  - **The fix, as a new commit:** the assertion is back, in front of `expectSettledOnStart`. The
    guard is clean against 78607b9.
  - From now on, the push runs only if every check before it passed (one `&&` chain).

## 045 — 2026-12-01 — Phase 10 Slice B: audits, and what they found

**Lighthouse 13.6.0** (mobile, median of 3, from the Compose app):

| Page | Perf | LCP | CLS | TBT |
|---|---|---|---|---|
| Landing | 98 | 2.41 s | 0.004 | 0 ms |
| Sign in | 95 | 2.91 s | 0 | 0 ms |
| /documents | 92 | 3.32 s | 0 | 18 ms |
| /documents/47 | 92 | 3.30 s | 0.034 | 0 ms |

It also found two things on its own:
- **A CSP issue on sign-in.** Zod 4 probes `new Function`, and the CSP blocks it. The browser
  records a `securitypolicyviolation`, but nothing reaches the console.
  - **Fixed** with Zod's `jitless` (4b56445).
  - The e2e console guard now reports every CSP violation. It failed the 6 flows that open sign-in or
    sign-up before the fix, and none after.
- **No `<main>` on the landing page.** Fixed (155588d). A unit test failed first; screenshots are
  identical at both sizes.

**Four audit agents, one pass each** (approved in LOG 043). Each finding below was checked by me
before fixing: I reran the reviewer's repros against the current code, and every fix was
test-first.

- **Code review**, 1 Critical and 2 Required, all reproduced:
  - **Critical, a draft followed the visitor to another document and was saved there** (db9f49e).
    Going from document 10 to document 20 kept the same workspace, and Save sent
    `POST /documents/20/versions` with document 10's text.
    - The workspace is now keyed by document.
    - `/documents/abc` no longer asks the API for document `NaN`.
  - **Required, one failed session re-check replaced the signed-in app with an error**, losing a
    draft. **Required, no handling of a lapsed session**, and the next person on the tab saw the
    previous person's cached documents. Fixed together (15711fb):
    - the guard errors only without data;
    - a 401 while signed in ends the session (signed out, it belongs to the form);
    - `startSession` and `endSession` clear every non-session query on sign-in, sign-up, opening
      the demo, switching accounts, signing out and deleting an account.
  - **Test gaps it proved** (removing the cache clearing passed the tests): the sign-out, deletion
    and switch tests now assert what stays cached.
  - **Optional items done:**
    - past the last page: move to the last page, replacing the address (1065a9e);
    - a sharing failure was said twice; leaving re-asked for 404s (c4b8040);
    - unused dependencies (d51bb87).
- **Security**, 2 High, 1 Medium in scope, 1 Low (8bed4ba, e8e0436):
  - **High, Compose signed sessions with the published development key.** Confirmed: a token
    forged with it was accepted for Asha's account.
    - The API container now creates a 64-character key per install in a volume (mode 600).
    - After the fix, the forged token gets 401, and a session survives an API restart.
  - **High, Postgres (superuser, default password), the API and the app were on every
    interface.** All three are now bound to 127.0.0.1, checked with `docker ps`.
  - **Medium, the docs page loaded Swagger UI from a CDN at `@5`, without integrity.**
    - It now loads 5.35.0 with SRI hashes, checked byte for byte against the npm tarball.
    - Production serves no docs page.
    - Swagger rendered all 35 operations with no console errors.
  - **Low, credentialed CORS for :5173 in Compose.** The list is now empty; a preflight gets no grant.
  - **Info:** nginx no longer caches a missing asset for a year (e581330), and `.env.*` stays out of
    the API image.
  - **Medium, deferred to V8 (deploy):** behind a TLS terminator, nginx would see one address for
    everyone. The production setup needs `real_ip`.
  - **Low, deferred, needs approval (a CI change):** an `npm audit` step in CI, beside pip-audit.
- **Performance:**
  - **All LCP was render delay on a request chain.** The LCP element is a data-URI background, so it
    has no load time of its own.
  - **gzip** was at nginx's default level 1, so the entry went out at 149,919 B. It is now level 6,
    and the entry goes out at 126,992 B (e581330).
  - **Requests in series** (aeea104):
    - the session check now starts at startup;
    - a document's three requests start in its route loader once the session is known;
    - they share query definitions with a 10 s `staleTime`, because the first version fetched
      versions and members twice (a test caught that).
  - **Results with real throttling** (4× CPU, slow 4G, the agent's script): `/documents` 4.58 s to
    3.84 s, a document 5.64 s to 4.59 s.
    - Lighthouse's simulated LCP stayed about 3.1–3.2 s (observed: 245 ms to 155 ms), because over
      HTTP/1.1 the 15 lazy files queue for 6 connections.
  - **Deferred to V8 and measured there behind HTTP/2:** grouping chunks, and `zod/mini` for sign-in.
- **Accessibility:** the first pass was stopped at the usage limit. The second pass reported
  3 High, 5 Medium and 5 Low. They are being fixed now, and I'll record them in LOG 046.

**My mistakes in this slice, both caught before pushing:**
- **I overwrote an existing test file.** I wrote the new docs-page tests to
  `tests/test_api_docs.py`, which already held the two README endpoint tests. The tool said
  "updated", and I missed it.
  - The file is restored unchanged, and the new tests are in `tests/test_docs_page.py` (e8e0436).
  - From now on, I check whether a file exists before writing it.
- **My first break of the deletion fix survived**, because the URL check passed on a moment. That
  is now covered by `expectSettledOnStart` (LOG 044).

**Deliberate breaks this slice: 29 of 29 caught.**
- Session: 7.
- Draft and `NaN`: 2.
- Key script and docs: 4.
- nginx gzip and caching, behind nginx: 2.
- Prefetch: 4.
- List and dialog: 4.
- CSP guard (test-first run): 6.

**Verification** (at c4b8040):
- `ruff check .`, `ruff format --check .`: clean.
- `pytest --cov`: 539 passed, 1 skipped; coverage 98%.
- Postgres suite: 540 passed.
- `npm run typecheck`, `npm run lint`: clean. `npm run test:coverage`: 141 passed; coverage
  92.58 / 86.01 / 90.55 / 94.36.
- `npm run build`: clean. Bundle budget: 127.3 of 133 kB, and 221.4 of 232 kB.
- `npm audit`: 0.
- `npm run e2e`: 42 passed.
- Floor guard: clean. gitleaks: no leaks.

**Docs followed:**
- MDN Subresource Integrity: https://developer.mozilla.org/en-US/docs/Web/Security/Subresource_Integrity
- React Router route loaders: https://reactrouter.com/start/data/route-object#loader
- TanStack Query prefetching: https://tanstack.com/query/v5/docs/framework/react/guides/prefetching
- nginx gzip: https://nginx.org/en/docs/http/ngx_http_gzip_module.html
- Compose ports: https://docs.docker.com/reference/compose-file/services/#ports

## 046 — 2026-12-02 — Phase 10 Slice B: the accessibility audit's findings

The accessibility agent's pass reported 3 High, 5 Medium and 5 Low findings (WCAG 2.2 AA). Each was
reproduced by a test before the fix.

**High**
- **H1, a cream focus ring on the cream ground (1:1).**
- **H3, text areas with no focus mark.**
- **H2, the sticky version column put focus below the window.** Fixed in d0a09b9:
  - a sumi ring by default (cream only on vermilion);
  - a vermilion-ink outline on text areas;
  - the column scrolls within the window on wide screens, with version links drawing their ring
    inside it, because the scroll area clipped it (a screenshot showed only one edge).
  - **New e2e sweep** (`e2e/focus.spec.ts`): Tab through the list, account and document with the
    editor open, and check that each reached element changes on focus, with an outline of at least
    3:1 against what's behind it. It found exactly H1 and H3, and the long-history check found H2.
- **H3, focus fell to `<body>` after actions** (44a5a58). The remedy for each:
  - save or restore: the version's heading;
  - withdraw: waits for the refreshed versions, then falls back to the reading heading
    (`useReturnFocus(fallback)`), because its opener is gone;
  - Cancel: back to New version;
  - "N unchanged lines": the table;
  - Mark read: the notice;
  - Clear: the search box;
  - Next/Previous, Mark all read and Share's Add: `aria-disabled` instead of `disabled`.

**Medium**
- **M1, a refused form left focus on its button.** Five forms now focus the field the error is about,
  for the API's answers too. `FileDrop` takes a `ref`.
- **M2, the palette's results were silent.** An sr-only status now says "N documents" or the no-match
  sentence.
- **M3, focus on text areas** (with H1, above).
- **M4, opening a page or the editor left focus behind.**
  - The editor focuses its text box once loaded.
  - `usePageFocus` focuses the new page's `main h1` after a path change. It doesn't run on arrival, or
    when only the query changes.
- **M5, the editor's status region was hidden while empty.** It now stays in the accessibility tree.

**Low**
- One `<main>` holding the h1 on sign in, sign up and the 404. Screenshots at both sizes are
  identical before and after.
- sr-only headings for Compare and Activity.
- A skip link as the first stop.
- The toast area is named "Messages".
- `ins` and `del` say "added" and "removed" through visually hidden generated content.
- No sideways scroll at 320 px for a long unbroken word.

**Deliberate breaks: 24 of 24 caught.**
- **18 unit breaks.** The first try at "withdraw closes before the refresh" survived, because in
  jsdom the refetch beat the close. The test now delays the refreshed versions by 150 ms, as a
  network would, and catches it.
- **6 CSS and structure breaks, behind nginx:** cream ring, text-area outline, column height,
  hidden status, ins/del words, skip link.

**Flaky tests, found while breaking:**
- **Unit:** "the signed-in area is behind the guard" failed 2 of 4 full runs, at just over
  findBy's 1 s, and passed 3 of 3 alone: importing the lazy sign-in page under a parallel run. That
  one wait now allows 5 s. Then 5 of 5 full runs passed.
- **E2e:** expectations now wait up to 10 s. A PDF parse and a demo creation timed out at 5 s under
  load, and passed 12 of 12 alone.
- No assertion changed (6939df9).

**Also:**
- My screenshot script wrote two PNGs into the repository root, because I ran it from there. Both
  were deleted before committing.
- The owner asked to run the app locally. It is up at http://localhost:8080, opened in the browser
  pane, with the e2e Compose override that raises only the demo limit.

**Verification** (at 44a5a58):
- `npm run typecheck`, `npm run lint`: clean, 0 warnings. `npm run test:coverage`: 151 passed;
  coverage 93.13 / 86.43 / 91.01 / 94.79.
- `npm run build`: clean. Bundle budget: 127.3 of 133 kB, and 222.2 of 232 kB.
- `npm run e2e`: 56 passed.

## 047 — 2026-12-02 — Phase 10 Slice C: deployment, decisions, the README

**V8, deployment** (5004d55, c8d5b3b):
- **`docker-compose.prod.yml`:**
  - Caddy 2.11 (`caddy version`: v2.11.9) terminates TLS in front of nginx, the API and Postgres,
    and is the only service publishing ports;
  - the API runs in production mode with `SECRET_KEY` required;
  - the API connects as `inkstep`, a role that owns its database but isn't a superuser
    (`deploy/postgres-init/01-app-role.sh`; the migrations need no extensions);
  - fixed addresses on `10.212.86.0/24`: nginx trusts Caddy through the real_ip module
    (`deploy/nginx-edge/real-ip.conf`, mounted in production only), and the API trusts nginx. This
    closes the security audit's M2.
- **Run locally as `inkstep.localhost`** (secrets kept in the scratchpad). Each check, by command:
  - **HTTPS:** HTTP/2 200, with `alt-svc: h3` offered.
  - **Headers:** HSTS and the CSP present.
  - **Plain HTTP:** a 308 to HTTPS.
  - **Docs page:** `/api/docs` gives 404.
  - **Session cookie:** `Secure`.
  - **Published ports:** only Caddy's.
  - **Database role:** `inkstep` has `rolsuper=f` and owns its database.
  - **Visitor address:** nginx's access log records the visitor's address (104.16.3.34, from Docker
    Desktop).
- **Break:** without the real-IP snippet (a scratch override with `volumes: !reset []`), nginx
  recorded `10.212.86.20`, Caddy. Restored, it recorded the visitor again. 1 of 1 caught.
- **Found by measuring behind Caddy: pages were uncompressed.** The landing page weighed 496 kB
  against 217 kB direct.
  - **Cause:** Caddy adds `Via`, and nginx's `gzip_proxied` defaults to off. With `Via`, even the
    dev nginx sent the entry script at 413,311 B instead of 127,536 B.
  - **Fix:** `gzip_proxied any`, test-first. An e2e check sends `Via` and expects gzip; it failed at
    both sizes before.
- **Lighthouse also found the skip link's `#page` target missing.** Fixed test-first: the page now
  sits in a focusable `#page`.
- **Lighthouse 13.6.0, mobile, median of 3, behind HTTPS and HTTP/2:**

  | Page | Perf | A11y | BP | LCP |
  |---|---|---|---|---|
  | Landing | 100 | 100 | 100 | 1.70 s |
  | Sign in | 99 | 100 | 100 | 2.02 s |
  | /documents | 99 | 100 | 100 | 2.03 s |
  | A document | 99 | 100 | 100 | 2.08 s |

  - CLS is at most 0.030, and TBT at most 25 ms.
  - Every page meets the LCP target of 2.5 s, so the deferred chunk grouping and `zod/mini` aren't
    needed.
- **The dev stack still serves with the new `include`,** which finds nothing to include there.
- `docs/deploy.md` covers first start, checks, a local trial, updates, logs, backups, demo purges,
  metrics, one process and memory. Its `/metrics` note was corrected after checking: through the
  front it returns the app's page.

**V7, decisions and the guide** (491e1e4):
- ADR 0003 records one origin through nginx, the trust chain, and Caddy in front.
- ADR 0004 records the demo workspaces, with the D2 alternatives.
- `USER_GUIDE.md` gains Part 1 on the app; the curl walkthrough becomes Part 2.
- Each claim was checked against the code: the account menu's link to /account, the list's status
  region, `sample_data.py`, and `DEMO_WORKSPACE_HOURS`.

**V6, the README** (12d6cec):
- Rewritten around the product: what it is and how to try it, three screenshots with what each idea
  does, the phone layout, a Mermaid diagram, the stack, the four ADRs, how it's checked (five CI
  jobs, the reviews, Lighthouse) and the layout.
- The reference sections are kept and updated (e2e and production commands, five CI jobs, deploying
  through `docs/deploy.md`).
- **Screenshots:** 7 JPEGs (about 200 kB each) of the seeded app on the dev stack, each looked at;
  the phone comparison was retaken at its first change.
- **The diagram** renders in Mermaid 11.12.0 and 12.3.0, as GitHub would show it.
- `tests/test_api_docs.py` and `test_constraints_sync.py` pass: the endpoint table matches the API.

**V9, the release, waits for the owner's final review (V10).** After it: 1.0.0 in CHANGELOG and
the API, then the `v1.0.0` tag, pushed.

## 048 — 2026-12-02 — Phase 10 V9 and V10: approved, released as v2.0.0

**V10:** the owner reviewed and approved the release ("Approve, release").

**V9, the number:**
- **`v1.0.0` already existed,** on GitHub too: a lightweight tag on `e7a380b` (2026-03-17), the
  original submission, which `CHANGELOG.md` called `0.1.0`.
- Releasing `v1.0.0` again would have meant moving a published tag, so I asked. The owner chose
  `v2.0.0`: a major version, which fits the breaking API changes.
- **The changelog:**
  - `[Unreleased]` became `[2.0.0] — 2026-12-02`;
  - `[0.1.0]` became `[1.0.0] — 2026-03-17`, to match the existing tag, with a note;
  - the README's "(`v0.1.0`)" became `v1.0.0`, and the rebuild is `v2.0.0`.
- **The API** reports `2.0.0` (`app/core/config.py`), and the OpenAPI snapshot is regenerated.
- **New test:** `tests/test_release.py` keeps the API's version equal to the newest released version
  in `CHANGELOG.md`, in settings and in `/api/openapi.json`. Setting the version back to 0.2.0 in the
  throwaway copy failed it (1 of 1 caught).
- **Records:**
  - `PLAN.md`: Phase 10 ticked, with the plan's old split-hosting note replaced by what was built
    (ADR 0003).
  - The spec records the renumbering.

**Verification:**
- `ruff check .`, `ruff format --check .`: clean.
- `pytest --cov`: 540 passed, 1 skipped; coverage 98%.
- Postgres suite: 541 passed.
- `npm run typecheck`, `npm run lint`: clean. `npm run test:coverage`: 151 passed (93.13% statements).
- `npm run build`: clean. Bundle budget: 127.3 of 133 kB, and 222.2 of 232 kB.
- The stack was rebuilt; the running API reports 2.0.0. `npm run e2e`: 58 passed.

**After this commit:** push, CI green, then the annotated tag `v2.0.0` on it, pushed.

## 049 — 2026-12-02 — The repository laid out as backend/ and frontend/

**Asked:** polish the repository like the Hike sneaker store's. That means a backend and frontend
structure, unnecessary files removed, the README and the GitHub About updated.
- **Reference read first** (`gh api`): Hike's About has a description, a homepage and 12 topics.
  Its README has a banner, shields badges, then About, Screenshots, Features, Tech stack, Getting
  started, Project structure and License. CONTRIBUTING and CODE_OF_CONDUCT sit at its root.
- **Decided by the owner,** each option recommended: the `backend/`, `frontend/`, `tools/`, `docs/`
  layout; the design-tool briefs moved into docs; the proposed About; and both community files.

**Moves** (`git mv`, 120 renames, so history follows every file):
- `app/`, `migrations/`, `tests/`, `alembic.ini`, `pyproject.toml`, the requirements files,
  `Dockerfile`, `.dockerignore` and `.env.example` → `backend/`.
- `scripts/`:
  - the backend's scripts → `backend/scripts/`;
  - `floor_guard.py` and `bundle_budget.py`, which CI runs over the whole repository → `tools/`.
- `PLAN.md`, `LOG.md` and `PERF.md` → `docs/development/`.
- `USER_GUIDE.md` → `docs/user-guide.md`.
- `.impeccable/` and `docs/design/components.md` → `docs/development/design/`.
  - The design tool's untracked cache went back to `.impeccable/`, which `.git/info/exclude` already
    covers.
- **Removed:** `frontend/components.json`, the shadcn CLI's config; the CLI was removed in d51bb87.

**Paths updated:**
- **Build and CI:**
  - Compose builds the API from `./backend` (dev and prod);
  - CI runs the backend jobs in `backend/`, lints from the root (a root `ruff.toml` extends
    `backend/pyproject.toml`, so `tools/` gets the same rules; `--show-settings` confirmed
    line-length 100), runs pip-audit on `backend/requirements.txt`, and runs the tools from
    `tools/`.
- **Tests and the guard:**
  - tests that read root files resolve `parents[2]`;
  - the tool tests load `tools/`;
  - `.constraintsignore` and the Exceptions rows W1–W5 give the new paths;
  - `export_openapi` writes to the same snapshot.
- **Unchanged on purpose:** the parse worker's `PYTHONPATH` (`parents[2]` of `extract.py`) now
  points at `backend/`, which is where `app` lives, and `/app` in the image.
- **Living docs:**
  - AGENTS.md and CONSTRAINTS.md (commands, the layout);
  - PRODUCT.md, the changelog's opening lines, ADRs 0002 and 0004, `docs/deploy.md`;
  - the frontend's comments naming backend files.
  - Six comment lines went over 100 characters and were rewrapped.
- **Left as written:** historical records (this log, the specs, past changelog entries) keep the
  paths of their time. The changelog says so.

**Docs:**
- **README:** rewritten in the Hike style (banner, badges, About, Screenshots, Features, Tech stack,
  Getting started, Project structure, Architecture, Quality, Documentation, License).
- **`docs/api.md`:** the API reference and operations sections moved here. `test_api_docs.py` now
  reads the endpoint table there; its assertions are unchanged, and it passes.
- **New files:**
  - `CONTRIBUTING.md`: set up, the checks, the rules, where things are;
  - `CODE_OF_CONDUCT.md`: adopts the Contributor Covenant 2.1 by link, with reports through
    GitHub, since the owner's email is private;
  - a rewritten `frontend/README.md`.
- **Links:** a link check of every living Markdown file found one broken image path (the user
  guide's), now fixed. All resolve.

**Also:**
- `backend/pyproject.toml` said 0.2.0; now 2.0.0.
- The API image now holds only the backend: the security audit's "copies the whole repository"
  note is closed. `tests` and `Dockerfile` are excluded from it too.

**Verification:**
- `ruff check .`, `ruff format --check .` (from the root, with `tools/`): clean.
- In `backend/`:
  - `pytest --cov --cov-fail-under=97.5`: 540 passed, 1 skipped; 98.26%.
  - Postgres suite: 541 passed.
  - The CI migration round trip (`alembic upgrade head`, `downgrade base`, `upgrade head`, `check`,
    `downgrade base`): no drift.
- Frontend: typecheck and lint clean; 151 tests passed; build clean.
- `python tools/bundle_budget.py`: 127.3 of 133 kB, and 222.2 of 232 kB.
- `python tools/floor_guard.py --base origin/main`: clean, exit 0.
  - It reported the five moved exception rows for review, as designed.
  - The moved tests were recognised as renames, so no "assertion removed".
- **Docker:** the dev stack was rebuilt from `./backend`, is healthy, and the image holds only the
  backend. `npm run e2e`: 58 passed.
- `docker-compose.prod.yml`: `config` valid, and its API image builds from `./backend`.
