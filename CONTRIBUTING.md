# Contributing

Thanks for taking an interest. Issues and pull requests are welcome. The rules below keep the
project's quality where it is.

## Set up

You need Docker, Python 3.12 and Node 26 (`frontend/.nvmrc`).

```bash
git clone https://github.com/SOHAIL-IQB/smart-legal-document-manager.git
cd smart-legal-document-manager
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r backend/requirements-dev.txt
cp backend/.env.example backend/.env
(cd frontend && npm ci --ignore-scripts)
```

- **The whole product, in Docker:** `docker compose up --build -d`, then open
  <http://localhost:8080>.
- **Working on the API:** run `docker compose up -d db`, then in `backend/` run
  `alembic upgrade head` and `uvicorn app.main:app --reload`.
- **Working on the app:** with the API running, run `npm run dev` in `frontend/`.

## Before you send a change

Run every check. CI runs the same ones on every push and pull request.

```bash
ruff check . && ruff format --check .                     # lint, from the root
(cd backend && pytest --cov)                                # backend tests on SQLite
(cd frontend && npm run typecheck && npm run lint && npm run test:coverage && npm run build)
python tools/bundle_budget.py                               # JavaScript size budget
python tools/floor_guard.py --base origin/main              # no weakened tests or rules
```

- **On PostgreSQL:** after `docker compose exec db createdb -U postgres sldm_test`, run the
  backend tests with
  `TEST_DATABASE_URL=postgresql+psycopg://postgres:postgres@localhost:5434/sldm_test`.
- **The end-to-end flows:** run
  `docker compose -f docker-compose.yml -f docker-compose.e2e.yml up --build -d`, then
  `npm run e2e` in `frontend/`.

## The rules

- **New behaviour comes with a test that fails without it,** and a bug fix starts with a failing
  test.
- **Don't weaken the bar to make a change pass.** That means no skipped or deleted tests, no
  removed assertions, no new lint suppressions, and no lowered thresholds. The floor guard reports
  all of these; the bar itself is in [`CONSTRAINTS.md`](CONSTRAINTS.md).
- **API conventions:** one error shape, snake_case JSON, and paginated lists as
  `{items, total, limit, offset}` ([ADR 0002](docs/adr/0002-api-contract.md)). People who aren't
  members of a document get 404, not 403.
- **Database changes** are additive Alembic migrations, each with a downgrade that is tested.
- **Discuss first:** open an issue before a change to the database schema, a new dependency or CI.
- **Commit messages** follow [Conventional Commits](https://www.conventionalcommits.org/)
  (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`, `ci:`) and explain why.

## Where things are

The README's [project structure](README.md#project-structure) maps the folders. Decisions are
recorded in [`docs/adr/`](docs/adr/), and the user guide is
[`docs/user-guide.md`](docs/user-guide.md).

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
