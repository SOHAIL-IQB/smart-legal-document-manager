# Working on this repository

Read this file first, then `CONSTRAINTS.md`. Do not weaken `CONSTRAINTS.md` to make a change pass.

## Start of every session

1. Read the resume line at the top of `docs/development/PLAN.md` and the newest entry in
   `docs/development/LOG.md`.
2. Run `git status`, `git log --oneline -3` and the checks below. If they don't match what the log
   says, stop and reconcile before changing anything.
3. Work only on what the current phase's approved spec in `docs/specs/` lists.

## Stack

- Python 3.12 (the machine's default Python is newer; always use `.venv`), FastAPI 0.165, SQLAlchemy 2.1,
  Alembic, PostgreSQL 16 (SQLite for the fast test run), pydantic-settings, PyJWT, pwdlib (Argon2id),
  pypdf, python-docx.
- Frontend (from Phase 9): React + Vite + TypeScript in `frontend/`.

## Commands

| Purpose | Command |
|---|---|
| Set up | `python3.12 -m venv .venv && source .venv/bin/activate && pip install -r backend/requirements-dev.txt` |
| Database | `docker compose up -d db` (Postgres on host port 5434; test DB `sldm_test`) |
| Migrate | `cd backend && alembic upgrade head` |
| Run API | `cd backend && uvicorn app.main:app --reload` → <http://localhost:8000/api/docs> |
| Lint (backend and tools) | `ruff check . && ruff format --check .` (from the root) |
| Tests (SQLite) | `cd backend && pytest --cov` |
| Tests (Postgres) | `cd backend && TEST_DATABASE_URL=postgresql+psycopg://postgres:postgres@localhost:5434/sldm_test pytest` |
| Floor guard | `python tools/floor_guard.py --base origin/main` (from the root) |
| Frontend | `cd frontend && npm run typecheck && npm run lint && npm run test:coverage && npm run build` |
| Bundle budget | `python tools/bundle_budget.py` (from the root, after the frontend build) |
| End to end | `docker compose -f docker-compose.yml -f docker-compose.e2e.yml up --build -d`, then `cd frontend && npm run e2e` (first time: `npx playwright install chromium`) |

## Layout

- `backend/`: the API.
  - `app/api/routes/`: thin routes, which parse input, resolve access (`app/api/deps.py`) and call a
    service.
  - `app/services/`: business rules and transactions. One commit per action. The activity event and
    notifications are added in the same transaction.
  - `app/core/`: config, errors (one error shape), security, limits.
  - `app/db/models.py`: models. Timestamps use `UTCDateTime` and `utcnow()`.
  - `migrations/versions/`: additive migrations, each with a tested downgrade.
  - `tests/`: pytest; fixtures `signup`, `alice` and `make_document` live in `tests/conftest.py`.
  - `scripts/`: seed, purge_demo, bench, export_openapi, ensure_secret_key.
- `frontend/`: the React app (`src/`), its end-to-end suite (`e2e/`) and its nginx config.
- `tools/`: repository-wide checks run by CI (`floor_guard.py`, `bundle_budget.py`); their tests
  are in `backend/tests/`.
- `deploy/`: the production setup's Caddy, nginx and database files.
- `docs/adr/`: decisions (`NNNN-title.md`). `docs/specs/`: per-phase specs.
  `docs/development/`: the plan, the log, performance notes and design notes.

## Conventions

- Errors: raise `NotFoundError`, `ConflictError`, `PermissionDeniedError`, `GoneError` or
  `AuthenticationError`; never `HTTPException` in services. Non-members get 404, not 403.
- JSON and query parameters are snake_case. List endpoints return `{items, total, limit, offset}`.
- Validate at the API boundary (pydantic schemas); trust data inside services.
- New behavior needs a test that fails without it. A bug fix starts with a failing test.
- Every new guard is broken once on purpose, and the suite must fail; record the result in the log.
- Framework-specific code follows the official docs for the pinned version; cite the URL in the
  commit message or the log.

## Boundaries

- Always: run lint, both test suites, the frontend checks, the bundle budget, the end-to-end suite and the floor guard
  before committing; append a numbered entry to `docs/development/LOG.md` with the commands run
  and the results seen.
- Ask first: database schema changes outside an approved spec, new dependencies, CI changes, anything
  that rewrites git history.
- Never: commit secrets or `.env`; skip, delete or weaken tests; add suppressions without a tracked
  exception; force-push.

## Commits and pushes

- Conventional messages (`feat:`, `fix:`, `docs:`, `test:`, `chore:`, `ci:`, `refactor:`), explaining why.
- Authored by the repository owner only: no co-author trailers, and no mention of AI tools in commit
  messages, pull requests or any tracked file.
- Work happens on `main`; push at the end of every phase or checkpoint, then confirm CI is green.
