# Keep the site warm Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the roughly 5-second pause on the first click after the site has been quiet, during campaign hours.

**Architecture:**
- A scheduled Netlify function pings a new `/warm` route every 5 minutes, from 6 am to midnight Eastern.
- `/warm` answers 204 without touching the database by default. It loads the booking and Sheets modules, so the function instance is warm with the code a booking runs.
- A Netlify environment setting, `KEEP_DB_WARM=1`, also makes `/warm` run `select 1`, which keeps the Neon compute awake. It is off unless Dom turns it on (Task 1's decision).

**Tech Stack:** SvelteKit `+server.ts` route, Netlify scheduled functions (`.mts`, `config.schedule`), `@neondatabase/serverless` through `getDb()`, Vitest.

**Spec:** None. This plan argues from the timing report of 2026-12-13 (Dom's Backups folder, outside the repo):
- The first page load after idle took 4.9 s twice (08:44Z and 14:06Z on the audit site).
- Warm page loads took 0.6 s.
- Idle gaps of 3 to 90 s stayed warm.
- The audit and live Neon computes scale to zero by default; live's compute was found suspended at 05:46Z.

It also reverses part of `docs/decisions.md` (2026-12-02, the 15-minute read): a read every 5 minutes "kept it awake all day and night, past the free plan's compute". That is why the database half sits behind a switch and a decision.

## Global Constraints

- Never log a cell value. The ping logs its HTTP status, and nothing else.
- Pages render on the server and forms work without JavaScript (unaffected).
- No model identifier in any commit, pull request or file. No co-author trailer in commits.
- Work on a `claude/*` branch. Never commit to `main`. A merge to `main` deploys to live, so it waits for Dom's go-ahead.
- `npm test`, `npm run check` and `npm run build` pass before every commit.
- Secrets live in Netlify environment settings and the macOS login Keychain, never in a file. `KEEP_DB_WARM` is a switch, not a secret, but it goes in `.env.example` by name only.
- The schedule's hours match the read's: `0-4,11-23` UTC (6 am to midnight Eastern).

## Review Focus

- **The function has no site address at run time** (`URL` unset). The ping does nothing and logs one line, and never throws. Owned by Task 3: `no URL means no ping`.
- **The site is down or slow when the ping runs.** The ping gives up after 5 seconds and the scheduled run ends cleanly, with no retry storm. Owned by Task 3: `a slow site is given up on after 5 seconds`.
- **Someone opens `/warm` in a browser, or a crawler finds it.** It answers 204 with nothing in the body, is never cached, and shows no data. Owned by Task 2: `warm answers 204 with no body and no-store`.
- **`KEEP_DB_WARM` is unset, or set to anything but `1`.** The database is never opened, so Neon can sleep as decided on 2026-12-02. Owned by Task 2: `warm never opens the database unless KEEP_DB_WARM is 1`.
- **Neon is asleep or erroring when `/warm` runs with the switch on.** It still answers 204, and the error kind is logged with no address. Owned by Task 2: `a database error still answers 204`.

---

### Task 1: Measure where the 5 seconds go, then Dom decides (this session, not a worker)

The report could not split the cold pause between the Netlify function starting and the Neon compute waking. This decides whether the database half (Task 2's switch) is worth its cost.

- [ ] **Step 1:** Ask the orchestrator for a window on the audit site. Page loads only; nothing is booked and the copy is not touched.
- [ ] **Step 2:** With the audit site idle for 20 minutes or more, read the audit compute's state:
  `neonctl api /projects/cold-recipe-58213455/endpoints`, using the Neon key from Keychain. Record `current_state`.
- [ ] **Step 3:** Time `GET /no-such-page` (a 404 the server renders with no database, since no sign-in cookie is sent), then the test volunteer's page right after. The first shows the function's cold start alone; the gap between the second and a warm load shows Neon waking. Run three idle rounds.
- [ ] **Step 4:** Read Neon's compute used this month for the whole project, audit branch included. On 2026-12-13 it was 149,122 compute-seconds, about 41 CU-hours since 1 December. Check the free plan's current monthly limit on Neon's pricing page; do not assume it. Record the split and both figures in a short note in the shared notes folder. Then ask Dom:
  - **Function only (`KEEP_DB_WARM` off):** costs about 6,500 function runs a month (216 a day) and removes the function's share.
  - **Function and database (`KEEP_DB_WARM=1` on live):** also removes Neon's share. It keeps the live compute awake about 18 hours a day, which is past the free plan's compute (decisions, 2026-12-02), so it needs a paid Neon plan.
  - Give the measured seconds for each.

### Task 2: The `/warm` route

**Files:**
- Create: `src/routes/warm/+server.ts`
- Test: create `tests/routes/warm.test.ts`
- Docs: `docs/architecture.md` (a module row), `.env.example` (`KEEP_DB_WARM=` with a one-line comment)

**Interfaces:**
- Produces: `GET: RequestHandler` at `/warm`. It answers `204`, with headers `cache-control: no-store` and `x-robots-tag: noindex`, and no body.
- Consumes: `getDb()` from `src/lib/server/db/client.ts`, only when `process.env.KEEP_DB_WARM === '1'`.

- [ ] **Step 1: Write the failing tests** in `tests/routes/warm.test.ts`. Mock `../../src/lib/server/db/client` so that `getDb` returns `{ execute: vi.fn() }` (or whatever the route calls), and import `GET` from the route.
  - `warm answers 204 with no body and no-store`: status 204, `cache-control` is `no-store`, `x-robots-tag` is `noindex`, and the body is empty.
  - `warm never opens the database unless KEEP_DB_WARM is 1`: run it with the variable unset, with `'0'` and with `'true'`. Assert `getDb` was not called in any of them.
  - `warm runs one select when KEEP_DB_WARM is 1`: assert one query whose text is `select 1`.
  - `a database error still answers 204`: the query rejects with an error whose `code` is `'57P01'`. Assert status 204, and one `console.error` line that contains `57P01` and not `postgres://`.
- [ ] **Step 2: Run the tests and confirm they fail.**
  Run: `npx vitest run tests/routes/warm.test.ts`
  Expected: FAIL; the route does not exist.
- [ ] **Step 3: Implement `src/routes/warm/+server.ts`.**
  - Statically import `src/lib/server/app/book.ts` and `src/lib/server/sync/sheets.ts` (an import with no use, and a comment saying it warms the booking code), so their chunks load when this route first runs.
  - With the switch on, run `select 1` through `getDb()`, the same way `src/lib/server/db/client.ts`'s callers do.
  - On an error, log only `warm: database ` followed by the error's `code` or `name`.
- [ ] **Step 4: Run the tests and confirm they pass.**
  Run: `npx vitest run tests/routes/warm.test.ts`
  Expected: PASS.
- [ ] **Step 5: Docs.**
  - Add a module row to `docs/architecture.md`: "`src/routes/warm/+server.ts`: a 204 the keep-warm ping calls; loads the booking code; runs `select 1` only when `KEEP_DB_WARM` is `1`."
  - Add `KEEP_DB_WARM=` to `.env.example`, with the comment "1 keeps Neon awake through campaign hours; costs compute (decisions, 2026-12-13)".
- [ ] **Step 6: Run the full gate, then commit.**

  ```bash
  git add src/routes/warm/+server.ts tests/routes/warm.test.ts docs/architecture.md .env.example
  git commit -m "A /warm route for the keep-warm ping"
  ```

### Task 3: The scheduled ping

**Files:**
- Create: `src/lib/server/warm.ts`
- Create: `netlify/functions/keep-warm.mts`
- Test: create `tests/sync/keepWarm.test.ts` (the `tests/sync/read-workbooks.test.ts` pattern)
- Docs: `docs/decisions.md` (a new section), `docs/architecture.md` (the function's row)

**Interfaces:**
- Produces: `pingWarm(env: Record<string, string | undefined>, fetchFn?: typeof fetch): Promise<'pinged' | 'no-url' | 'failed'>` in `src/lib/server/warm.ts`.
- Produces: the default `handler()` in `netlify/functions/keep-warm.mts`, which calls `pingWarm(process.env)`, with `export const config = { schedule: '*/5 0-4,11-23 * * *' }`.

- [ ] **Step 1: Write the failing tests** in `tests/sync/keepWarm.test.ts`.
  - `pings the site's warm route`: `pingWarm({ URL: 'https://example.test' }, fakeFetch)` returns `'pinged'`. The one call is `GET https://example.test/warm`.
  - `no URL means no ping`: `pingWarm({})` returns `'no-url'`, with no fetch and one log line that contains `keep-warm: no URL`.
  - `a slow site is given up on after 5 seconds`: a fetch that never settles. Under fake timers, advance 5000 ms; the result is `'failed'` and the call's `signal` is aborted.
  - `a failed ping does not throw`: a fetch that rejects returns `'failed'`. The log line holds the status or error name, never the URL's path or query.
  - `the schedule matches the read's hours`: import `config` from `netlify/functions/keep-warm.mts`. Assert `config.schedule === '*/5 0-4,11-23 * * *'`.
- [ ] **Step 2: Run the tests and confirm they fail.**
  Run: `npx vitest run tests/sync/keepWarm.test.ts`
  Expected: FAIL; the module does not exist.
- [ ] **Step 3: Implement it.**
  - `pingWarm` reads `env.URL`, trims a trailing `/`, and fetches `/warm` with `AbortSignal.timeout(5000)`. It logs `keep-warm: <status>` once and never throws.
  - The function file stays thin, like `netlify/functions/check-workbooks.mts`.
- [ ] **Step 4: Run the tests and confirm they pass.**
  Run: `npx vitest run tests/sync/keepWarm.test.ts`
  Expected: PASS.
- [ ] **Step 5: Docs.**
  - In `docs/decisions.md`, add `## 2026-12-13 keep the site warm` with this row:
    - Decision: A scheduled function pings `/warm` every 5 minutes, 6 am to midnight Eastern. Neon stays asleep unless `KEEP_DB_WARM` is `1`.
    - Why: The first click after a quiet spell took about 5 s (timing report, 2026-12-13). The 2026-12-02 cost decision on Neon stands unless Dom turns the switch on.
    - Cost if wrong: About 6,500 function runs a month; with the switch on, Neon compute through those hours.
  - Add the function's row to `docs/architecture.md`, next to `check-workbooks.mts`.
- [ ] **Step 6: Run the full gate, then commit.**

  ```bash
  git add src/lib/server/warm.ts netlify/functions/keep-warm.mts tests/sync/keepWarm.test.ts docs/decisions.md docs/architecture.md
  git commit -m "Ping the site every 5 minutes through campaign hours"
  ```

### Task 4: Prove it on the audit site, then live (this session, not the worker)

- [ ] **Step 1:** Deploy the branch to the audit site as `docs/runbooks/audit-copy.md` says, with `KEEP_DB_WARM` set as Dom chose in Task 1.
- [ ] **Step 2:** In the audit site's function logs, check that `keep-warm: 204` lines appear every 5 minutes during the hours, and none outside them. A `no URL` line means `URL` is not set at run time. If so, stop and ask before adding a variable.
- [ ] **Step 3:** After 20 minutes with no visits, time the test volunteer's page 3 times, 20 minutes apart. Expect warm times, about 0.6 s; with the switch off, expect what Task 1 measured as Neon's share.
- [ ] **Step 4:** Merge only on Dom's go-ahead. If Dom chose the database half, set `KEEP_DB_WARM=1` in live's Netlify production settings only after his yes, and check the Neon plan first.
