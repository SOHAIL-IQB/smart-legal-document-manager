<img src="docs/screenshots/landing.jpg" alt="Inkstep's landing page: a vermilion sheet folded once for each version of a sample contract, beside the list of those versions" width="100%" />

# Inkstep: version control for contracts

[![CI](https://github.com/SOHAIL-IQB/smart-legal-document-manager/actions/workflows/ci.yml/badge.svg)](https://github.com/SOHAIL-IQB/smart-legal-document-manager/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/SOHAIL-IQB/smart-legal-document-manager?color=D83A2E)](https://github.com/SOHAIL-IQB/smart-legal-document-manager/releases/latest)
![Python](https://img.shields.io/badge/Python_3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL_16-4169E1?logo=postgresql&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS_4-0F172A?logo=tailwindcss&logoColor=38BDF8)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-2EAD33?logo=playwright&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-22252B)](LICENSE)

## About

Inkstep keeps every version of a contract, compares any two word by word, and shares each document
with owners, editors and viewers. A withdrawn draft stays on the record, and nothing is ever
overwritten.

It's a full-stack portfolio project:
- **Backend:** a FastAPI API on PostgreSQL.
- **Frontend:** a React and TypeScript app designed around one idea, a sheet that keeps every fold.
- **Delivery:** Docker, with nginx on one origin and Caddy for HTTPS in production.

It began as a backend-only assignment
([`v1.0.0`](https://github.com/SOHAIL-IQB/smart-legal-document-manager/releases/tag/v1.0.0)) and was
rebuilt in phases into
[`v2.0.0`](https://github.com/SOHAIL-IQB/smart-legal-document-manager/releases/tag/v2.0.0). Each
phase was planned, specified and recorded with its evidence in [`docs/`](docs/).

## Screenshots

| | |
|---|---|
| ![A contract's page: its versions in the margin, the current one being read](docs/screenshots/document.jpg) | **Every version, in the margin.** Each save is a new version, numbered for good. A withdrawn version stays on the record, marked by a dashed line. A restore adds the old text again as a new version, marked by a double line. Concurrent saves queue instead of colliding. |
| ![Two versions compared side by side, removed words struck through and added words underlined](docs/screenshots/compare.jpg) | **Compare any two, word by word.** Side by side, removed words struck through and added words underlined. Unchanged stretches fold away, and spacing-only changes are said as such. A 2 MB contract compares in hundredths of a second, with a fixed budget per request. |
| ![The share dialog: the owner and an editor, and a field to add someone by email as a viewer](docs/screenshots/share.jpg) | **Share with roles.** Owners manage access and can withdraw; editors write, upload and restore; viewers read and compare. Someone without access can't tell a document exists: the answer is 404, not 403. |
| ![The documents list: numbered rows with each document's title, your role, versions, words and last change](docs/screenshots/documents.jpg) | **All your documents, in one list.** Search titles and text, filter by your role, sort, and page through them. The address keeps the view, so Back and shared links work. ⌘K jumps to any document from anywhere. |

**On a phone:**

<p>
  <img src="docs/screenshots/landing-phone.jpg" alt="The landing page on a phone" width="32%">
  <img src="docs/screenshots/documents-phone.jpg" alt="The documents list on a phone: search, filters, and each document with its owner, role and latest version" width="32%">
  <img src="docs/screenshots/compare-phone.jpg" alt="A comparison on a phone: each changed line shown as version 1, then version 4" width="32%">
</p>

## Features

- **Version history that can't be rewritten.** Every save is a numbered version, and numbers are
  never reused.
  - A withdrawn version stays on the record, marked by a dashed line.
  - A restore adds an old text again as a new version, marked by a double line.
  - Concurrent saves queue instead of colliding.
- **Compare any two versions, word by word.** Side by side, removed words struck through and added
  ones underlined. Unchanged stretches fold away, and spacing-only changes are named. A 2 MB contract
  compares in hundredths of a second, within a fixed budget.
- **Sharing with roles.** Owners manage access and can withdraw; editors write, upload and restore;
  viewers read and compare. Someone without access can't tell a document exists: the answer is 404,
  not 403.
- **Uploads** of PDF, Word or text, parsed in a confined worker process with time and memory limits.
- **Search, filters and pages**, over titles and the latest text, plus **⌘K** to jump to any
  document.
- **Notifications** of meaningful changes, and an **activity log** that is never edited. Both are
  written in the same transaction as the action.
- **A private demo workspace for each visitor:** four sample contracts and three people to switch
  between, deleted after 24 hours. No account is needed.
- **Your data:** export it as JSON, or delete your account.
- **Accessible:** keyboard and screen-reader friendly (WCAG 2.2 AA), with reduced motion respected.
- **Secure by default:**
  - an `httpOnly` session cookie with a CSRF header, and Argon2id passwords;
  - rate limits that see each visitor's real address;
  - a CSP, and the same security headers on every response.

## Tech stack

| | |
|---|---|
| **Backend** | Python 3.12, FastAPI, SQLAlchemy 2, Alembic, PostgreSQL 16, pydantic-settings, PyJWT, Argon2id, pypdf, python-docx |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS 4, TanStack Query, React Router, Radix primitives, Sonner |
| **Testing** | pytest (SQLite and PostgreSQL), Vitest and Testing Library, Playwright with axe-core |
| **Delivery** | Docker Compose, nginx (unprivileged), Caddy (automatic HTTPS, HTTP/2 and HTTP/3), GitHub Actions |

## Getting started

Requires Docker.

```bash
git clone https://github.com/SOHAIL-IQB/smart-legal-document-manager.git
cd smart-legal-document-manager
docker compose up --build -d
```

Open <http://localhost:8080> and turn the red sheet's corner, "Open your demo workspace". Or
**Create an account**.

- **Seeded accounts** (optional): `docker compose exec api python -m scripts.seed` creates
  `asha@demo.example`, `ben@demo.example` and `chloe@demo.example`, all with the password
  `demo password 2026`.
- **The API:** it's at <http://localhost:8080/api>, on the same origin as the app. Its interactive
  docs are at <http://localhost:8000/api/docs>.
- **Stop it:** `docker compose down` (add `-v` to delete the database).

To work on the code, see [`CONTRIBUTING.md`](CONTRIBUTING.md). To run it on a server behind HTTPS,
see [`docs/deploy.md`](docs/deploy.md).

## Project structure

```text
smart-legal-document-manager/
├── backend/                 the API
│   ├── app/
│   │   ├── api/             routes and access checks
│   │   ├── core/            config, errors, security, limits, logging, metrics
│   │   ├── db/              SQLAlchemy models and session
│   │   ├── schemas/         request and response models
│   │   ├── services/        business rules, one transaction per action
│   │   └── utils/           the diff engine, file parsing
│   ├── migrations/          Alembic, each migration additive with a tested downgrade
│   ├── scripts/             seed, purge_demo, bench, export_openapi, ensure_secret_key
│   ├── tests/               pytest
│   └── Dockerfile
├── frontend/                the React app
│   ├── src/                 pages, app shell, API client, auth
│   ├── e2e/                 Playwright flows at desktop and phone sizes
│   ├── nginx/               serving, caching and security headers
│   └── Dockerfile
├── deploy/                  production: Caddyfile, nginx behind Caddy, the database role
├── docs/
│   ├── adr/                 architecture decision records
│   ├── api.md               the API reference
│   ├── deploy.md            running it behind HTTPS
│   ├── user-guide.md        the app, then every API call with curl
│   ├── specs/               the phase specs
│   ├── development/         the plan, the work log, performance and design notes
│   └── screenshots/
├── tools/                   CI checks: floor guard, bundle budget
├── docker-compose.yml       development (plus .prod and .e2e)
├── CONSTRAINTS.md           the quality bar CI enforces
└── DESIGN.md, PRODUCT.md    the design system and the product brief
```

## Architecture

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

- **One origin.** The app and the API share one origin, so the session cookie and the CSRF header
  work without CORS.
- **Forwarded addresses are trusted one hop at a time,** so the rate limits see each visitor.

Each decision is recorded with the alternatives weighed:

| ADR | Decision |
|---|---|
| [0001](docs/adr/0001-authentication-and-authorization.md) | Authentication and authorization: JWT in an `httpOnly` cookie or a bearer token, roles, the CSRF guard, the threat model |
| [0002](docs/adr/0002-api-contract.md) | The API contract: naming, pagination, one error shape, status codes, which writes are safe to retry |
| [0003](docs/adr/0003-one-origin-through-nginx.md) | The app and the API on one origin through nginx, and how each proxy hop is trusted |
| [0004](docs/adr/0004-demo-workspaces.md) | A private, expiring demo workspace for each visitor |

## Quality

Every push runs five CI jobs against the bar in [`CONSTRAINTS.md`](CONSTRAINTS.md):

| Job | What it runs |
|---|---|
| backend | Ruff, and about 540 tests on SQLite, failing below 97.5% coverage (98% now) |
| backend-postgres | migrations up, down and up with no drift, then the whole suite on PostgreSQL 16 |
| frontend | typecheck, ESLint, about 150 Vitest tests with coverage floors, the build, and a JavaScript budget |
| e2e | Playwright: 29 flows through the whole product in Docker, at desktop and phone sizes, failing on any console error, CSP violation or WCAG 2.2 AA violation |
| security | pip-audit, gitleaks, and a floor guard that fails a change that skips a test, removes an assertion, adds a suppression or lowers a threshold |

Before release, accessibility, security, web performance and the code were each reviewed
independently, and every finding was fixed with a test. Lighthouse, mobile, in the production setup
behind HTTPS:

| Page | Performance | Accessibility | Best practices | Largest paint |
|---|---|---|---|---|
| Landing | 100 | 100 | 100 | 1.70 s |
| Sign in | 99 | 100 | 100 | 2.02 s |
| Documents | 99 | 100 | 100 | 2.03 s |
| A document | 99 | 100 | 100 | 2.08 s |

## Documentation

- **[User guide](docs/user-guide.md):** the app, then every API call with `curl`.
- **[API reference](docs/api.md):** data model, permissions, endpoints, comparison, uploads,
  notifications, and operations (health, logs, metrics, environment variables).
- **[Deploying](docs/deploy.md):** one Docker host behind HTTPS.
- **[Decision records](docs/adr/).**
- **[Changelog](CHANGELOG.md).**
- **[Contributing](CONTRIBUTING.md)** and the **[code of conduct](CODE_OF_CONDUCT.md)**.
- **How it was built:**
  - [the plan](docs/development/PLAN.md);
  - [the work log](docs/development/LOG.md), with the commands run and their results;
  - [the phase specs](docs/specs/);
  - [`DESIGN.md`](DESIGN.md), the design system.

## License

[MIT](LICENSE) © 2026 Sohail Iqbal. The people, companies and contracts in the demo are fictional.
