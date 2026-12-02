# Constraints

Last reviewed: 2026-11-30 by the owner (the backend rows approved with the Phase 7 spec,
`docs/specs/phase-7-hardening.md`; the frontend rows with Phase 9 F11,
`docs/specs/phase-9-frontend-build.md`).

This is the project's quality bar. Every rule names the command that checks it. Do not weaken this
file to make a change pass: `tools/floor_guard.py` reports any loosened or removed rule.

## Floor (always enforced)

- Suppressions: no new suppression comments (`# noqa`, `# type: ignore`, `pragma: no cover`, `# nosec`; in the frontend `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck` and `v8`/`istanbul`/`c8 ignore`) outside a tracked exception
- Tests: no skipped, xfailed, focused (`.only`) or deleted tests, Python or frontend (`*.test.*`, `*.spec.*`), and no assertions removed from tests that remain
- Stubs: no unimplemented stubs, swallowed exceptions (`except ...: pass`) or TODO/FIXME left in code
- Secrets: no secrets in source
- This file: no rule or threshold weakened or removed

Checked by `python tools/floor_guard.py --base origin/main` (exit 0 clean, 1 violation, 2 could not run).

## Enforced with numbers

| Dimension | Rule | Checked by | Runs at |
|---|---|---|---|
| Lint | Zero ruff errors; formatted | `ruff check . && ruff format --check .` | before commit, CI |
| Tests (SQLite) | All pass | `pytest` (in `backend/`) | before commit, CI |
| Tests (Postgres) | All pass, including the row-lock concurrency test | `TEST_DATABASE_URL=… pytest` (in `backend/`) | before commit, CI |
| Coverage | must not fall below 97.5% (measured 98.07% on 2026-11-23; 0.5% ratchet tolerance) | `pytest --cov --cov-fail-under=97.5` (in `backend/`) | CI |
| Migrations | Upgrade, downgrade to base, upgrade, then no drift between models and migrations | `alembic upgrade head && alembic downgrade base && alembic upgrade head && alembic check` (in `backend/`) | CI (Postgres) |
| Dependencies (external) | No known vulnerability at any severity in pinned runtime dependencies | `pip-audit -r backend/requirements.txt` | CI |
| Secrets (external) | No secrets found | `gitleaks` (redacted output) | CI |
| Floor | No floor violation in the pushed commits | `python tools/floor_guard.py --base <previous commit>` | CI |
| Lint (frontend) | Zero ESLint errors; TypeScript compiles with no errors | `npm run lint && npm run typecheck` | before commit, CI |
| Tests (frontend) | All pass | `npm test` | before commit, CI |
| Coverage (frontend) | statements at least 88.5%, branches at least 83.5%, functions at least 86%, lines at least 90.5% (measured 89.19%, 84.36%, 86.78%, 91.44% on 2026-11-30; 0.5% ratchet tolerance) | `npm run test:coverage` (floors from `frontend/quality.json`) | CI |
| Bundle (frontend) | initial JavaScript at most 133 kB gzip, all JavaScript at most 232 kB gzip (measured 126.6 kB and 221.0 kB on 2026-11-30; about 5% headroom) | `npm run build && python tools/bundle_budget.py` | CI |
| End to end | Every flow passes in Chromium at a desktop and a phone size, with no console error and no axe-core violation of WCAG 2.2 A or AA | `npm run e2e` (in `frontend/`) against `docker compose -f docker-compose.yml -f docker-compose.e2e.yml up --build` | before commit, CI |
| In step | Every number above is the one CI and `frontend/quality.json` enforce | `pytest tests/test_constraints_sync.py` (in `backend/`) | before commit, CI |

At least two checks are external (pip-audit, gitleaks): they judge the code against outside data,
not against tests written in this repo.

## Measured, not yet enforced

| Metric | Today | Direction |
|---|---|---|
| API latency p95 (seeded data) | not measured yet (Phase 7 T11) | must not grow once recorded |

## Phase rule

Every new guard (validation, permission check, limit) added in a phase is deliberately broken once,
and the suite must fail. Results are recorded in `docs/development/LOG.md`.

## Exceptions

A new row is reported by the floor guard for review. It blocks unless it names an owner and expires
within 90 days. A row covers either a whole file (its path is listed in `.constraintsignore`) or a
single suppression line that cites the row's ID, e.g. `# noqa: S603  [W3]`.

| ID | Rule | Path | Reason | Owner | Expires |
|----|------|------|--------|-------|---------|
| W1 | silenced-checker, unfinished-work | tools/floor_guard.py | The guard's source contains the patterns it searches for, plus one `noqa: S603, S607` for its fixed `git` subprocess call | SOHAIL-IQB | 2027-02-20 |
| W2 | silenced-checker, unfinished-work, test-made-easier | backend/tests/test_floor_guard.py | Its tests write those patterns into throwaway repositories to prove they are caught | SOHAIL-IQB | 2027-02-20 |
| W3 | silenced-checker | backend/app/utils/extract.py (the `subprocess.Popen` line in `_run_worker`) | ruff S603 flags every subprocess call; the argv is fixed to this interpreter and the parse worker module, with no user input | SOHAIL-IQB | 2027-02-20 |
| W4 | silenced-checker | backend/scripts/seed.py (the `DEMO_PASSWORD` line) | ruff S105 flags a hard-coded password; this is the published demo password for seeded sample accounts, and the seed refuses to run in production | SOHAIL-IQB | 2027-02-20 |
| W5 | silenced-checker | backend/scripts/bench.py (the two `random.Random` lines) | ruff S311 flags non-cryptographic randomness; it only generates repeatable benchmark text and picks | SOHAIL-IQB | 2027-02-20 |
