# ADR 0004: A private demo workspace for each visitor

- Status: accepted (2026-11-27)
- Phase: 8 (decision D2), built in Phase 9 (F1); extended in Phase 10 (V1)

## Context

Inkstep is a portfolio project. A reviewer arrives without an account and should be able to try
everything: write versions, withdraw and restore them, compare, share with roles, and even delete
an account.

Shared demo accounts can't allow that safely. One visitor's edits, withdrawals or a deleted demo
account would greet the next visitor, or break the demo outright.

The options weighed (Phase 8 spec, D2):
1. sign-in with shared demo accounts;
2. the same, reset on a schedule;
3. a private copy for each visitor.

## Decision

Option 3: `POST /api/demo/workspaces` creates a workspace of its own for each visitor.

- **What it holds:** three fresh demo accounts and the four sample contracts, with their history,
  sharing, activity and notifications. The sample data is defined once (`backend/app/services/sample_data.py`)
  and shared with the seed script.
- **Who you are:** the visitor is signed in as the first account. They can switch to the other two
  (`/api/demo/workspaces/current/switch`) to see each role.
- **Isolation:**
  - Demo accounts share only within their own workspace.
  - No real account can be added to a demo document, and no demo account to a real one.
  - A demo account can't be signed into with a password: its hash is unusable, and its sessions come
    only from the endpoint.
- **Lifetime:** a workspace expires after 24 hours (`DEMO_WORKSPACE_HOURS`).
  - `scripts.purge_demo` deletes expired workspaces and everything in them, and creating a workspace
    also purges expired ones.
  - Expired sessions count as signed out.
- **Limits:** creation is limited per address, 5 per hour by default (`DEMO_WORKSPACES_PER_IP`),
  against storage abuse.
- **Schema:** migration `0008` adds `demo_workspaces` and a nullable `users.demo_workspace_id`. It is
  additive, with a tested downgrade.
- **The session marks demo accounts** (Phase 10): `is_demo` on the user in every auth response. The
  app asks for the workspace only for demo accounts, so members don't get a 404.

## Alternatives considered

- **Shared demo accounts.** No backend work, but every visitor sees everyone else's changes. A
  deletion breaks the demo until someone reseeds it. Rejected.
- **Shared accounts reset nightly.** Fixes the drift a day late. Visitors still collide during the
  day, and a destructive action (deleting an account) can't be tried without breaking the demo for
  others. Rejected.
- **Client-side fake data.** Shows the interface but not the product: no real comparison, sharing,
  permissions or notifications. Rejected.

## Consequences

- **Creating a workspace is not safe to retry.** Each call makes a new one (ADR 0002).
- **The rate limit is in memory, per process,** like the sign-in limiter (ADR 0001), and needs the
  visitor's real address. Behind proxies, that comes from ADR 0003's trust chain.
- **The end-to-end suite starts more workspaces than the limit allows,** two per run, from one
  address. It runs against `docker-compose.e2e.yml`, which raises only this limit. The limit itself
  is covered by the backend tests.
- **The database grows with visitors between purges.** Each workspace is small (four contracts),
  and nothing in it outlives a day.
