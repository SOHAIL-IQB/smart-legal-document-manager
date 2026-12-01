# Spec: Phase 10 — Verification and launch

Status: approved by the owner, 2026-12-01, with the recommended answer to each open question:
the Playwright suite with axe in CI (new dev dependencies and a CI change); one pass by each of the
four audit agents, with no loops; deploy notes and a production Compose file with Caddy, without a
live deploy; and a `v1.0.0` tag after the final review.
Source: `PLAN.md` §7 Phase 10 · deferred items in `docs/specs/phase-7-hardening.md` and
`docs/specs/phase-9-frontend-build.md` · the owner's review of the built frontend (LOG 042)
Skills: spec-driven-development, browser-testing-with-devtools (in the built-in browser),
accessibility-engineering, performance-optimization, security-and-hardening, code-review-and-quality,
documentation-and-adrs, shipping-and-launch, test-driven-development, git-workflow-and-versioning

## Objective

Prove that the finished product works, is accessible and fast, and present it so a portfolio
reviewer understands it in minutes.

Done means:
- every flow has been run end to end in a real browser, at desktop and phone widths, with no
  console errors;
- the app has been audited for accessibility and performance, and what the audits found is fixed or
  recorded with a reason;
- the README shows the product with screenshots and a diagram;
- there are instructions to deploy it;
- the owner has signed off.

## Current state

- **Built:** phases 0–9 are done.
  - Backend: 532 tests pass on SQLite (98% coverage) and 533 on Postgres.
  - Frontend: 127 tests pass (about 92% statements), within its bundle budget.
  - CI has four jobs, all passing on `452e3a8`.
- **Known console error:** every non-demo account logs a 404 for `GET /api/demo/workspaces/current`
  (since F6). That breaks "no console errors".
- **Docs that lag the code:**
  - `PLAN.md` still has Phase 9's boxes unticked, although its spec records every task done.
  - `USER_GUIDE.md` covers the API with `curl` only, not the app.
  - The README's screenshots and diagram don't exist yet.
  - There are only two ADRs; the frontend and serving decisions aren't recorded as ADRs.
- **The plan's deploy note no longer fits.** `PLAN.md` suggests the frontend on Vercel or Netlify
  and the API elsewhere. Since F12, the app and API share one origin through nginx, and the session
  cookie and CSRF header rely on that. Splitting them across two sites would need cross-site cookies
  and CORS: a security change, not a deploy step.

## Tasks

### Slice A — End to end

**V0. Records**
- Tick Phase 9 in `PLAN.md`, and add this spec.
- Acceptance: `PLAN.md` matches `LOG.md`.

**V1. No error for non-demo accounts** (test-first)
- The app asks `/api/demo/workspaces/current` for every signed-in account, and members get 404.
- The fix: the frontend asks only when the session says the account is a demo account. The
  session doesn't say so today, so `GET /auth/session` and `GET /auth/me` gain an `is_demo` field.
  That is additive; the OpenAPI types are regenerated, with a test on each side.
- Acceptance: a test fails before the fix; signing in as `asha@demo.example` logs nothing.

**V2. Every flow, in a real browser**
- The flows:
  - landing and its fold column, then the demo entry and switching accounts;
  - sign up, sign in and sign out, with their errors;
  - the documents list: search, filters and pages; new documents by paste, PDF and DOCX;
  - a document: read, write a version, withdraw, restore, compare, share and change roles, leave,
    and activity;
  - notifications: the inbox and the page;
  - the account page: export, and deletion (refused while you are the only owner, then allowed);
  - the 404 page.
- Each flow runs at 1440×900 and at 390×844 (phone), against the Compose app on :8080.
- **If question 1 is answered yes:** these become a Playwright suite in `e2e/`, with axe checks, run
  by a new CI job against Compose. **If no:** they run once, from a script in the scratchpad,
  recorded in `LOG.md`.
- Acceptance: every flow passes at both widths with no console errors; failures are fixed
  test-first.

**Slice A done 2026-12-01 (LOG 044):**
- V0 records and V1 `is_demo` are done.
- V2: the suite is in `frontend/e2e/`, beside the app it tests and its lockfile, and runs in the
  `e2e` CI job. It has 19 flows at 2 sizes.

### Slice B — Audits

**V3. Accessibility (WCAG 2.2 AA)**
- Automated checks: axe-core on every screen and dialog, at both widths.
- Manual checks:
  - keyboard only, through every flow;
  - focus visible and never hidden, and targets at least 24×24 px;
  - text resized to 200% and the page reflowed at 320 px;
  - VoiceOver on macOS for the landing page, a document, compare and sharing;
  - reduced motion.
- **If question 2 is answered yes:** the accessibility-auditor agent does one pass.
- Acceptance: no axe violations; manual findings fixed, or recorded with a reason. Every fix comes
  with a test where a test can catch it.

**V4. Performance**
- Lighthouse, mobile profile, on the landing page, sign in, the documents list and a document, from
  the Compose app.
- Record LCP, CLS, TBT (the lab stand-in for INP) and the transfer sizes.
- Targets, at Google's "good" thresholds: LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 200 ms.
- Change only what a measurement shows. The bundle budget stays as it is.
- **If question 2 is answered yes:** the web-performance-auditor agent does one pass.
- Acceptance: the numbers are in `LOG.md`; any target missed is fixed or explained.

**V5. Security and code review of the frontend**
- Phase 7's reviews covered only the backend. This review covers the frontend, nginx and the
  Compose setup:
  - the CSP and headers;
  - the session cookie and CSRF header in the browser;
  - nothing rendered from user content as HTML;
  - upload limits;
  - dependency audit (`npm audit`).
- **If question 2 is answered yes:** the security-auditor and code-reviewer agents do one pass each.
- Acceptance: no Critical or High finding left open.

**Slice B done 2026-12-02 (LOG 045–046):**
- Four agent passes, each finding checked and fixed test-first.
- Lighthouse targets met behind HTTPS in V8 (LOG 047).

### Slice C — Launch

**V6. README**
- Rewritten around the product:
  - what it is, with screenshots of the landing page, a document, compare and sharing, at desktop
    and phone widths;
  - a Mermaid architecture diagram: browser, nginx, API, Postgres;
  - Quick start, a feature tour, and the decisions with links to ADRs;
  - quality: tests, CI and `CONSTRAINTS.md`.
- The screenshots are committed under `docs/screenshots/` and taken from the seeded app.

**V7. ADRs and user guide**
- New ADRs:
  - `0003-one-origin-through-nginx.md`: why the app and API share an origin, and what splitting
    them would cost;
  - `0004-demo-workspaces.md`: private, expiring copies, and how they're kept apart from real
    accounts.
- `USER_GUIDE.md` gains a short guide to the app; the API section stays.

**V8. Deployment**
- Depends on question 3. Either way, the deploy notes describe one Docker host behind HTTPS, keeping
  the single origin.
- Acceptance: following the notes from a clean machine gives a working app.

**V6–V8 done 2026-12-02 (LOG 047).** The production Compose with Caddy was run locally.

**V9. Release, done 2026-12-02 as `2.0.0` (LOG 048).**
- `v1.0.0` already existed on GitHub, on the original submission (`e7a380b`, which the changelog
  called 0.1.0).
- The owner chose `v2.0.0`, a major version for the breaking API changes, and the changelog's 0.1.0
  became 1.0.0 to match that tag.
- No published tag was moved.

**V9. Release (as first planned)**
- `CHANGELOG.md` moves `[Unreleased]` to `1.0.0` with the date.
- The API reports `1.0.0`.
- **If question 4 is answered yes:** the commit is tagged `v1.0.0` and pushed.

**V10. Owner's final review**
- The owner reviews the finished product and the README on GitHub.

## Checkpoints

- **After Slice A:** both suites, the frontend checks, the bundle budget and the floor guard pass;
  commit, push, CI green.
- **After Slice B:** the same, with the audit results in `LOG.md`.
- **After Slice C:** the owner's final review. The tag is pushed only after it.

## Out of scope

- Hosting the frontend and API on separate sites (see Current state).
- New features: rich text, real-time co-editing, e-signatures (`PRODUCT.md`).
- Dark mode. The Folding Sequence world is defined in light only (`DESIGN.md`).

## Open questions

1. **End-to-end tests in CI?** Either keep the browser flows as a permanent Playwright suite with axe
   checks, run in a new CI job, or run them once and log them.
   - The suite needs new dev dependencies (`@playwright/test`, `@axe-core/playwright`) and a CI
     change.
   - Recommendation: add the suite, so "no console errors and no axe violations" stays true after
     every push, instead of being checked once.
2. **Audit agents?** The plan names four review agents for Phase 10:
   - accessibility-auditor and web-performance-auditor;
   - security-auditor and code-reviewer.

   You asked earlier to avoid agent review cycles. Recommendation: one pass each, no loops, findings
   triaged here. Alternative: I run the same checks myself, in this thread.
3. **Deploy?**
   - (a) Notes only: a production Compose file with Caddy for automatic HTTPS, tested locally.
   - (b) The same, deployed for real to a small VPS or a Docker host of your choice. You create the
     account and enter any payment details; I prepare and run the deploy with you.
   - Recommendation: (a) now, and (b) if you want a live link on your portfolio.
4. **Tag `v1.0.0`** after your final review? Recommendation: yes. The tag is pushed only after
   you sign off.

## Success criteria

- Every flow in V2 passes at desktop and phone widths, with no console errors.
- No axe violations; manual accessibility findings fixed or recorded.
- Lighthouse numbers recorded, with the "good" thresholds met or explained.
- No Critical or High security finding open.
- README with screenshots and a diagram, ADRs 0003 and 0004, an updated user guide, deploy notes.
- All suites pass and CI is green; the owner has signed off.
