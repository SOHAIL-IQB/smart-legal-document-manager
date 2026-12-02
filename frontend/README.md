# Inkstep frontend

The React app: React 19, TypeScript, Vite, Tailwind CSS 4, TanStack Query, React Router and Radix
primitives. It follows the "Folding Sequence" design described in [`../DESIGN.md`](../DESIGN.md).
Node 26 (`.nvmrc`).

| Purpose | Command |
|---|---|
| Install (no install scripts) | `npm ci --ignore-scripts` |
| Dev server (proxies `/api` to the API on port 8000) | `npm run dev` → <http://localhost:5173> |
| Typecheck, lint, test, build | `npm run typecheck`, `npm run lint`, `npm run test:coverage`, `npm run build` |
| End-to-end flows (the whole product running in Docker) | `npm run e2e` |
| Refresh the typed API client after an API change | in `../backend`: `python -m scripts.export_openapi`, then `npm run gen:api` here |

| Folder | What's in it |
|---|---|
| `src/pages/` | one folder of parts per screen: landing, sign in and up, documents, a document, notifications, account, 404 |
| `src/app/` | the signed-in shell: header, inbox, account menu, ⌘K palette |
| `src/api/` | the typed API client; `schema.d.ts` is generated from the API's OpenAPI snapshot |
| `src/auth/` | the session, the sign-in guard, the forms' rules |
| `e2e/` | Playwright flows at a desktop and a phone size, with axe-core checks |
| `nginx/` | how the built app is served: caching, compression, security headers and the CSP |

Coverage floors and bundle budgets are in `quality.json`, which CI enforces
([`../CONSTRAINTS.md`](../CONSTRAINTS.md)).
