# Faster Sheets calls Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cut about a second off every booking, cancel and other workbook write. The app keeps its Google sign-in for its full hour, and reads the header row and the ID column in one request when it already knows where the ID column is. What the app does stays the same.

**Architecture:**
- `tokenFor` keeps one JWT client per scope set and key. The library caches the access token and refreshes it before it expires.
- A 401 from Google drops the kept clients, so the next try signs in fresh.
- `readRowCells` remembers each tab's last ID column for each workbook. With a guess, it reads the header row and that column in one `values:batchGet`. It always checks the guess against the fresh header row, and falls back to a separate ID-column read when the guess is wrong.
- Both caches live in module memory, one per running function instance.

**Tech Stack:** SvelteKit server code in TypeScript, `google-auth-library` JWT, the Google Sheets REST API, Vitest.

**Spec:** None. This plan argues from the timing report of 2026-12-13 (Dom's Backups folder, outside the repo). Its findings are under Background below.

## Background (from the timing report)

- A booking makes two Sheets sessions: `checkRow` (via `verifyOpenRows`, before the booking is saved) and `writeRow` (via `drainWrites`, before the page answers).
- Each session today makes these requests:
  1. A new Google token: 0.10 s median in a warm process, 0.25 to 0.35 s in a fresh one.
  2. The header row: 0.34 s.
  3. The ID column: 0.31 s.
  4. The row's cells: 0.25 s median, 1.2 s slowest.
- `writeRow` also makes one POST.
- After this plan, a warm booking pays one token and four reads, down from two tokens and six reads. That saves about 0.8 to 1.1 s on a warm booking, and about 0.3 to 0.6 s on the first booking in a new function instance.

## Global Constraints

- Never log a cell value. Logs carry tab names, row numbers, counts and error kinds only.
- Real volunteer data never enters the repo. Fixtures use made-up rows under the real tab names and headers.
- No part of the service account key ever appears in a log, an error message or a cache key that is logged.
- No model identifier in any commit, pull request or file. No co-author trailer in commits.
- Work on a `claude/*` branch. Never commit to `main`.
- `npm test`, `npm run check` and `npm run build` pass before every commit.
- A new document needs a row in `docs/README.md`. Quote only paths that exist.

## Review Focus

- **The service account key changes while a function is warm** (rotation is due by 2026-12-14). The next token must come from the new key, never from a client built on the old one. Owned by Task 1: `tokenFor builds a new client when the key changes`.
- **Google answers 401 to a kept token** (revoked or expired early). The call fails as `google-error`, as today. The kept clients are dropped, so the outbox's retry signs in fresh. Owned by Task 2: `a 401 drops the kept Google clients`.
- **Someone inserts or moves a column on Shifts between two writes** (Dennis and Lea do reorder columns). The guess is wrong, the fresh header row shows it, and the write lands in the right row and column. Owned by Task 3: `a moved ID column is found again and the write lands right`.
- **Two groups' workbooks share a tab name.** One workbook's remembered column never stands in for another's. Owned by Task 3: `the remembered column is per workbook`.
- **A token request fails once** (a network blip). A failed sign-in is not kept, so the next call tries again. Owned by Task 1: `a failed sign-in is not kept`.

---

### Task 1: Keep the Google sign-in for its hour

**Files:**
- Modify: `src/lib/server/mirror/fetch.ts`
- Test: `tests/mirror/fetch.test.ts`
- Docs: `docs/architecture.md` (the `src/lib/server/mirror/fetch.ts` row), `docs/decisions.md`

**Interfaces:**
- Produces: `tokenFor(scopes: string[]): TokenProvider`, unchanged in signature, now backed by a kept client.
- Produces: `forgetGoogleTokens(): void`, exported from `src/lib/server/mirror/fetch.ts`, which drops every kept client. Task 2 and the tests use it.

- [ ] **Step 1: Write the failing tests** in `tests/mirror/fetch.test.ts`. Add `afterEach(forgetGoogleTokens)`, and let the mocked `JWT`'s `getAccessToken` read a per-test behaviour, for example a module-level `let nextToken: () => Promise<{ token: string | null }>`.
  - `tokenFor reuses one client for the same scopes`: call `tokenFor(['s1'])()` twice. Assert `jwtOptions` grew by exactly 1 and both calls returned `'minted-token'`.
  - `tokenFor keeps separate clients per scope set`: `tokenFor(['s1'])()` then `tokenFor(['s2'])()`. Assert `jwtOptions` grew by 2.
  - `tokenFor builds a new client when the key changes`: call once, then set `process.env.GOOGLE_SERVICE_ACCOUNT_JSON` to a second made-up key and call again. Assert `jwtOptions` grew by 2, and the second options' `key` is the new key.
  - `a failed sign-in is not kept`: the first `getAccessToken` rejects and the second resolves. Assert the first call rejects, the second resolves, and `jwtOptions` grew by 2.
  - `forgetGoogleTokens drops the kept clients`: call, then `forgetGoogleTokens()`, then call. Assert `jwtOptions` grew by 2.
- [ ] **Step 2: Run the tests and confirm they fail.**
  Run: `npx vitest run tests/mirror/fetch.test.ts`
  Expected: the five new tests FAIL; `forgetGoogleTokens` is not exported, or `jwtOptions` grows on every call.
- [ ] **Step 3: Implement it in `src/lib/server/mirror/fetch.ts`.**
  - Add a module-level `Map<string, JWT>`, keyed by `scopes.join(' ')`, a separator, and `client_email` plus `private_key`.
  - `tokenFor`'s provider reads `serviceAccount()` on each call (as today), takes the kept client or makes and keeps one, and awaits `getAccessToken()`.
  - On a throw, or on an empty token, delete that key from the map, then rethrow (or throw `new Error('no token')`).
  - `forgetGoogleTokens` clears the map.
  - Rely on the JWT's own token cache and early refresh. Do not set token lifetimes by hand.
  - Never log the key or the cache key.
- [ ] **Step 4: Run the tests and confirm they pass.**
  Run: `npx vitest run tests/mirror/fetch.test.ts`
  Expected: PASS, including the existing tests.
- [ ] **Step 5: Docs.**
  - In `docs/architecture.md`, add to the `src/lib/server/mirror/fetch.ts` row: "`tokenFor` keeps one JWT client per scope set and key, so a warm function signs in once an hour; `forgetGoogleTokens` drops them".
  - In `docs/decisions.md`, add a section `## 2026-12-13 faster Sheets calls` with this row:
    - Decision: The Google sign-in is kept for its hour, one client per scope set and key.
    - Why: Each Sheets session signed in from scratch, about 0.1 to 0.35 s each, twice per booking (timing report, 2026-12-13).
    - Cost if wrong: A token Google revokes early fails one call; Task 2's 401 handling drops it.
- [ ] **Step 6: Run the full gate, then commit.**
  Run: `npm test && npm run check && npm run build`. Expected: all pass.

  ```bash
  git add src/lib/server/mirror/fetch.ts tests/mirror/fetch.test.ts docs/architecture.md docs/decisions.md
  git commit -m "Keep the Google sign-in for its hour"
  ```

### Task 2: A 401 drops the kept sign-in

**Files:**
- Modify: `src/lib/server/sync/sheets.ts` (`session`) and `src/lib/server/mirror/fetch.ts` (`fetchWorkbook`)
- Test: create `tests/sync/sheetsUnauthorized.test.ts`

**Interfaces:**
- Consumes: `forgetGoogleTokens(): void` from Task 1.
- Produces: no new names. A 401 from Google still comes back as `{ ok: false, why: 'google-error' }` from `writeRow`, `checkRow` and `appendRow`, and as `{ ok: false, kind: 'google-error' }` from `fetchWorkbook`.

- [ ] **Step 1: Write the failing tests** in `tests/sync/sheetsUnauthorized.test.ts`. Mock `../../src/lib/server/mirror/fetch` with `vi.mock`, keeping the real module and replacing `forgetGoogleTokens` with `vi.fn()`.
  - `a 401 drops the kept Google clients`:
    - Call `writeRow(SHEET_ID, 'Shifts', 'b', { Status: 'x' }, { token, fetch })` with a fetch that answers 401.
    - Assert the result is `{ ok: false, why: 'google-error' }` and `forgetGoogleTokens` was called once.
  - `a 403 keeps them`: the same with 403. Assert `forgetGoogleTokens` was not called.
  - `fetchWorkbook drops them on a 401 too`: `fetchWorkbook(SHEET_ID, fetch401, { token })`. Assert `{ ok: false, kind: 'google-error' }` and one call.
- [ ] **Step 2: Run the tests and confirm they fail.**
  Run: `npx vitest run tests/sync/sheetsUnauthorized.test.ts`
  Expected: FAIL; the mock is never called.
- [ ] **Step 3: Implement it.**
  - In `session`'s `call` in `src/lib/server/sync/sheets.ts`, when `res.status === 401`, call `forgetGoogleTokens()` before throwing `Failure('google-error')`.
  - In `fetchWorkbook`, do the same when either response is 401. The `failure` mapping is unchanged: 401 is still `google-error`.
- [ ] **Step 4: Run the tests and confirm they pass.**
  Run: `npx vitest run tests/sync/sheetsUnauthorized.test.ts tests/sync/sheets.test.ts tests/mirror/fetch.test.ts`
  Expected: PASS.
- [ ] **Step 5: Run the full gate, then commit.**

  ```bash
  git add src/lib/server/sync/sheets.ts src/lib/server/mirror/fetch.ts tests/sync/sheetsUnauthorized.test.ts
  git commit -m "A 401 from Google drops the kept sign-in"
  ```

### Task 3: Header row and ID column in one read when the column is known

**Files:**
- Modify: `src/lib/server/sync/sheets.ts` (`readRowCells`; a new module-level cache)
- Test: `tests/sync/sheets.test.ts`
- Docs: `docs/architecture.md` (the `src/lib/server/sync/sheets.ts` row), `docs/decisions.md` (a second row under the Task 1 section)

**Interfaces:**
- Produces: `forgetRowLookups(): void`, exported from `src/lib/server/sync/sheets.ts`, which clears the remembered ID columns. Tests call it in `beforeEach`.
- `readRowCells` keeps its signature and return type.

- [ ] **Step 1: Write the failing tests** in `tests/sync/sheets.test.ts`. Add `beforeEach(forgetRowLookups)`, and use the existing `fake(...)` helper and `calls`.
  - `the second write on a tab reads headers and IDs in one call`:
    - Run two `writeRow(SHEET_ID, 'Shifts', 'b', { Status: 'Tentative' }, { token, fetch: g.fetch })` calls on one `fake({ Shifts: shifts() })`.
    - Count the second write's GET calls. Assert exactly 2: first a `values:batchGet` whose `ranges` are `'Shifts'!1:1` and `'Shifts'!G:G`, then the cells `batchGet`.
    - Assert the second write's POST writes `'Shifts'!I3`, the same as the first.
  - `a moved ID column is found again and the write lands right`:
    - Write once to `'b'` on `shifts()`.
    - Then write to `'b'` on a second fake whose grid has one column inserted before `ID` (so ID is column H and Status is column J).
    - Assert the result is `{ ok: true }` and the POST range is `'Shifts'!J3`.
    - A third write on the second fake makes exactly 2 GETs, its first `batchGet` asking for `'Shifts'!H:H`.
  - `the remembered column is per workbook`:
    - Write to `'b'` on workbook `SHEET_ID` (ID in column G).
    - Then write to `'b'` on a second made-up workbook id whose Shifts has ID in column H.
    - The second write makes 3 GETs: no combined read, because no guess was kept for that workbook. It writes the right cell.
  - `checkRow then writeRow share the remembered column`: `checkRow` then `writeRow` on the same fake. The `writeRow` makes 2 GETs.
- [ ] **Step 2: Run the tests and confirm they fail.**
  Run: `npx vitest run tests/sync/sheets.test.ts`
  Expected: the new tests FAIL on the GET counts; the existing tests still pass.
- [ ] **Step 3: Implement it in `src/lib/server/sync/sheets.ts`.** The order:
  1. Add a module-level `Map<string, number>` keyed by the workbook id, `|`, and the tab, holding the last 0-based ID column.
  2. In `readRowCells`, when the map has a guess, make one `g.get` of `values:batchGet` with two `ranges`: the header row (`headerRowOf(tab)`) and the guessed column. Take the headers from the first range.
  3. Compute `idCol` from the fresh headers with `columnOf`, exactly as today.
  4. If `idCol` equals the guess, use the second range as the ID column. Otherwise, read the right column with today's single `values/` GET.
  5. With no guess, run today's two reads.
  6. After any lookup, store `idCol` in the map, or delete the entry when it is `-1`.
  - Keep the 'no-column', 'no-row' and 'duplicate' results unchanged.
  - Use the same `valueRenderOption` default the separate reads use today (none), so the headers and IDs read exactly as before.
- [ ] **Step 4: Run the tests and confirm they pass.**
  Run: `npx vitest run tests/sync/sheets.test.ts tests/app/book-synced.test.ts`
  Expected: PASS.
- [ ] **Step 5: Docs.**
  - In `docs/architecture.md`, add to the `src/lib/server/sync/sheets.ts` row: "`readRowCells` remembers each tab's last ID column and reads it with the header row in one call, checked against the fresh headers; `forgetRowLookups` clears it".
  - In `docs/decisions.md`, add a row under `## 2026-12-13 faster Sheets calls`:
    - Decision: The header row and the remembered ID column are read in one call, and the guess is checked against the fresh header row every time.
    - Why: About 0.3 s per Sheets session after the first in a function instance.
    - Cost if wrong: A moved ID column costs one extra read on that call, as before this change.
- [ ] **Step 6: Run the full gate, then commit.**

  ```bash
  git add src/lib/server/sync/sheets.ts tests/sync/sheets.test.ts docs/architecture.md docs/decisions.md
  git commit -m "Read the header row and the remembered ID column together"
  ```

### Task 4: Prove it on the audit site (this session, not the worker)

- [ ] **Step 1:** Ask the orchestrator for a window on the audit copy and audit site. Antigravity and the audit session must be clear of it.
- [ ] **Step 2:** Deploy the branch to the audit Netlify site as `docs/runbooks/audit-copy.md` says. Confirm that the email modes on the copy's Email templates are all Off, and that the only test volunteer has the address domalhambra@hey.com.
- [ ] **Step 3:** Time 5 bookings (the POST and the redirect GET) on separate days' shifts, warm, plus one cancel. Then run the same 5 on main's build for a before-and-after. Expect about 0.8 to 1.1 s less per warm booking.
- [ ] **Step 4:** Part 6 reset of the copy, with `checkSafety ok`, and one dated line in the audit-builds log in Dom's Backups folder.
- [ ] **Step 5:** Merge only on Dom's go-ahead. A merge to `main` deploys to live.
