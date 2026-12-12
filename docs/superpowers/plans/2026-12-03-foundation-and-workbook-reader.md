# Foundation and Workbook Reader Implementation Plan

_Historical record (2026-12-03): the workbook `Problems` tab in `NOT_READ` was renamed `Needs Attention` on 2026-12-11 (see `docs/decisions.md`)._

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A deployed, signed-in web app that reads a Volunteer HQ workbook every 5 minutes into its own database and shows, per tab, how many rows it placed and which rows need fixing.

**Architecture:** A SvelteKit app on Netlify with Postgres on Neon. The workbook reader is a pure function from cell grids to typed rows and problems, so every rule is tested on made-up grids with no Google call. A thin fetcher gets the grids through a service account, and a store step replaces a group's mirrored rows in one transaction.

**Tech Stack:** SvelteKit 2 with Svelte 5 and TypeScript, `@sveltejs/adapter-netlify`, Drizzle ORM with `drizzle-kit` migrations, `@neondatabase/serverless` in production and `@electric-sql/pglite` in tests, `arctic` for Google sign-in, `google-auth-library` for the service account, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-03-volunteer-scheduling-design.md`. This plan covers stages 1 and 2 of its section 17. Stages 3 to 9 get their own plans.

## Global Constraints

- Real volunteer data never enters this repo: no rows in code, specs, tests, fixtures, logs or commit messages. Fixtures use made-up rows under the real tab names and column headers.
- The workbook is only read. The Google scope is `https://www.googleapis.com/auth/spreadsheets.readonly`. No code path writes to a sheet.
- Never log a cell value. Logs carry tab names, row numbers, counts and error kinds only.
- Every group table carries `org_id`. The two system tables, `org` and `operator_session` (Task 3, ruling R12), do not. Every query on a group table goes through the scoped helper from Task 2.
- Secrets live in Netlify environment settings and the macOS login Keychain, never in a file. The repo holds `.env.example` with names only.
- Pages render on the server and forms work without JavaScript.
- Interface text: body 18px or larger, Atkinson Hyperlegible, one primary action per screen, no gendered pronouns, no em dashes. Palette: ground `#F4F5F7`, ink `#16181D`, secondary `#4A4F5A`, accent `#1D4ED8`, attention `#FFF4E5` with `#7A3E00` text.
- The app sends no email and no text.
- No model identifier in any commit, pull request or file.
- Work on branch `claude/hopeful-hamilton-l0ic2q`. Never commit to `main`.

## Review Focus

1. A column the organizer added, moved or left blank in the header row. Expected: columns are found by header text, never by position; an extra column is kept in the original row and breaks nothing. Pinned in Task 4.
2. Names that differ only by case or spacing between Shifts and People, and two people with the same name. Expected: case and spacing are ignored; a name that matches two people is a problem row, never a guess. Pinned in Task 6.
3. Blank rows, rows with only a formula result, and a tab with headers and no rows. Expected: skipped silently and not counted as rows in. Pinned in Task 5.
4. Google answers with an error, a timeout, or "not shared" in the middle of a read. Expected: the last good read stays, the screen says when it last matched and why this read failed, and the next read tries again. Pinned in Task 8.
5. Two reads running at once (the schedule and "Check the workbook now"). Expected: the second one waits or does nothing; rows are never doubled or half replaced. Pinned in Task 7.

---

## File Structure

| Path | Responsibility |
|---|---|
| `README.md`, `CLAUDE.md`, `AGENTS.md`, `docs/README.md`, `docs/decisions.md`, `docs/architecture.md`, `docs/changing-things.md`, `PROJECT_CHARTER.md` | The docs floor, the two Medium files, and the charter. `DESIGN.md`, the handbook and `docs/handoffs/` (the rest of the Large tier with handbook) come with the screens in the next plan. |
| `scripts/docs_check.py`, `tests/docs.test.ts` | The vendored docs check, run by the test run. |
| `src/lib/server/db/schema.ts` | Every table. |
| `src/lib/server/db/client.ts` | `getDb()`, and `forOrg(db, orgId)`. |
| `src/lib/server/auth/` | Google sign-in, sessions, `requireMember`. |
| `src/lib/workbook/shape.ts` | Tab names and headers, as constants. |
| `src/lib/workbook/cells.ts` | Cell parsers: date, time range, phone, yes/no, status. |
| `src/lib/workbook/tabs/*.ts` | One parser per tab. |
| `src/lib/workbook/read.ts` | `readWorkbook`: all tabs, cross-tab rules, counts. |
| `src/lib/server/mirror/store.ts` | `applyRead`: replace a group's mirrored rows. |
| `src/lib/server/mirror/fetch.ts` | `fetchWorkbook`: Google to grids. |
| `src/lib/server/mirror/run.ts` | `runRead`: fetch, read, store, record the run. |
| `netlify/functions/read-workbooks.mts` | The 5-minute schedule. |
| `src/routes/` | Sign-in, admin, connect, problems. |
| `tests/fixtures/workbook.ts` | A builder for made-up workbooks. |

---

### Task 1: Scaffold and the docs floor

**Files:**
- Create: the SvelteKit app at the repo root (`package.json`, `svelte.config.js`, `vite.config.ts`, `tsconfig.json`, `src/app.html`, `src/routes/+page.svelte`, `netlify.toml`, `.env.example`, `.gitignore`)
- Create: `README.md`, `CLAUDE.md`, `AGENTS.md`, `docs/README.md`, `docs/decisions.md`, `docs/architecture.md`, `docs/changing-things.md`
- Modify: `PROJECT_CHARTER.md` (exists; keep it, and quote it from `CLAUDE.md` and `docs/README.md`)
- Create: `scripts/docs_check.py` (copy of Plateworks OS `00-09 System/01 Docs/scripts/docs_check.py`, unchanged)
- Test: `tests/docs.test.ts`, `tests/smoke.test.ts`

**Interfaces:**
- Produces: `npm test` (Vitest, run once), `npm run check` (svelte-check), `npm run build`.

- [ ] **Step 1: Scaffold.** `npx sv create . --template minimal --types ts --no-add-ons`, then add `@sveltejs/adapter-netlify` and `vitest`. Node 22 in `netlify.toml` and `.nvmrc`. `.env.example` names: `DATABASE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_SERVICE_ACCOUNT_JSON`, `OPERATOR_EMAILS`, `ORIGIN`.
- [ ] **Step 2: Write the failing docs test.** `tests/docs.test.ts` spawns `python3 scripts/docs_check.py --require docs/architecture.md --require docs/changing-things.md --require docs/decisions.md --require PROJECT_CHARTER.md` and asserts exit code 0.
- [ ] **Step 3: Run `npm test`.** Expected: FAIL, missing files.
- [ ] **Step 4: Write the floor files** to Plateworks OS `00-09 System/00 Resources/documentation-standard.md`. `CLAUDE.md` is a router under the standard's budget and carries the Global Constraints above as rules. `docs/decisions.md` records, dated 2026-12-03: the stack; mirror first; no sending service; service account as viewer; Google sign-in. `README.md` says what the app is, who it is for, and that no real data may enter the repo.
- [ ] **Step 5: Home page.** `src/routes/+page.svelte` shows "Volunteer HQ" and a "Sign in with Google" link to `/sign-in`. `tests/smoke.test.ts` asserts the build output exists after `npm run build`.
- [ ] **Step 6: Run `npm test && npm run check && npm run build`.** Expected: all pass.
- [ ] **Step 7: Commit** as `Scaffold the app and the docs floor`.

### Task 2: Database and group scoping

**Files:**
- Create: `src/lib/server/db/schema.ts`, `src/lib/server/db/client.ts`, `drizzle.config.ts`, `drizzle/` (generated migration)
- Create: `tests/helpers/db.ts`
- Test: `tests/db/scoping.test.ts`

**Interfaces:**
- Produces:
  - `getDb(): Db` (Neon HTTP driver from `DATABASE_URL`).
  - `testDb(): Promise<Db>` in `tests/helpers/db.ts`: a fresh PGlite database with migrations applied.
  - `forOrg(db: Db, orgId: string): OrgDb`, where `OrgDb` has `select(table)`, `insert(table, values)`, `update(table, set, where?)`, `delete(table, where?)`. Each adds `org_id = orgId` to the filter or the values. Only `src/lib/server/db/`, `src/lib/server/mirror/`, the connect route and the admin route import a table and query it without `forOrg`, each on a statement that carries the group (or, for admin, on purpose across groups). `src/lib/server/auth/` also queries `session`, `member`, `org` and `operator_session` directly, because a session is found by its token hash before the group is known. `src/app.d.ts` imports table types only.
  - Tables, all with `id uuid` primary key and `org_id uuid` except `org`: `org` (name, time_zone default `America/New_York`, mode `'mirror' | 'moved'` default `'mirror'`, workbook_id nullable, last_matched_at nullable, last_read_error nullable, petition_on boolean); `member` (email lowercased, role `'organizer' | 'viewer'`, sees_private boolean); `session` (member_id, token_hash, expires_at); `person`; `place`; `event`; `shift`; `booking`; `availability`; `priority`; `sheet_request`; `handoff`; `signup_answer`; `import_run` (started_at, finished_at, ok, error_kind, counts jsonb); `import_row` (run_id, tab, row_number, cells jsonb, target_table nullable, target_key nullable); `problem` (tab, row_number, kind, column nullable).
  - Mirrored tables (`person` through `signup_answer`) each carry `source_key text` (the natural key from Task 6) with a unique index on `(org_id, source_key)`, and `source_row integer`.
  - Column lists for the mirrored tables are the field lists in Task 5's row types, one column per field, snake case.

- [ ] **Step 1: Write the failing test** `tests/db/scoping.test.ts`:

```ts
test('one group cannot read, change or delete another group\'s rows', async () => {
  const db = await testDb();
  const a = await makeOrg(db, 'A'); const b = await makeOrg(db, 'B');
  await forOrg(db, a).insert(person, { name: 'Made Up', source_key: 'k1', source_row: 2 });
  expect(await forOrg(db, b).select(person)).toEqual([]);
  await forOrg(db, b).update(person, { name: 'Changed' });
  await forOrg(db, b).delete(person);
  expect((await forOrg(db, a).select(person))[0].name).toBe('Made Up');
});
test('the same source_key twice in one group is refused', ...);   // unique index
test('the same source_key in two groups is allowed', ...);
```

- [ ] **Step 2: Run it.** Expected: FAIL, modules missing.
- [ ] **Step 3: Write the schema, `forOrg`, `testDb`, and generate the migration** with `npx drizzle-kit generate`.
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** as `Add the database and group scoping`.

### Task 3: Google sign-in, sessions, and the operator form

**Files:**
- Create: `src/lib/server/auth/google.ts`, `src/lib/server/auth/session.ts`, `src/hooks.server.ts`
- Create: `src/routes/sign-in/+server.ts`, `src/routes/sign-in/callback/+server.ts`, `src/routes/sign-out/+server.ts`, `src/routes/admin/+page.server.ts`, `src/routes/admin/+page.svelte`, `src/routes/home/+page.server.ts`, `src/routes/home/+page.svelte`
- Test: `tests/auth/session.test.ts`, `tests/auth/access.test.ts`

**Interfaces:**
- Consumes: `forOrg`, `member`, `session`, `org`.
- Produces:
  - `createSession(db, memberId): Promise<{ token: string; expiresAt: Date }>`. 30 days. Only the SHA-256 of the token is stored. Cookie `vhq_session`: HttpOnly, Secure, SameSite=Lax.
  - `readSession(db, token): Promise<{ member: Member; org: Org } | null>`.
  - `event.locals.member`, `event.locals.org`, set in `hooks.server.ts`.
  - `requireMember(event, role?: 'organizer'): { member; org }`. Redirects to `/` when signed out. Throws 403 when a viewer asks for an organizer page.
  - `isOperator(email): boolean`, from `OPERATOR_EMAILS` (comma separated, lowercased).
- Google sign-in asks for scopes `openid email` only, with state and PKCE through `arctic`. The callback looks up `member` by lowercased verified email. No member row and not an operator: a page that says "This Google address has not been added yet. Ask the person who runs your group." and no session.
- `/admin` is for operators only (404 for anyone else). It has two forms: "Create a group" (name, time zone) and "Add someone" (group, Google address, role).

- [ ] **Step 1: Write the failing tests.** `session.test.ts`: a created session reads back; a wrong token reads null; an expired session reads null; the stored value is not the token. `access.test.ts`, calling the load functions with a stub event: signed out is redirected to `/`; a viewer gets 403 on an organizer page; a non-operator gets 404 on `/admin`; an unverified Google email gets no session.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `npm test && npm run check`.** Expected: PASS.
- [ ] **Step 5: Commit** as `Add Google sign-in, sessions and the operator form`.

### Task 4: Workbook shape

**Files:**
- Create: `src/lib/workbook/shape.ts`, `tests/fixtures/workbook.ts`
- Test: `tests/workbook/shape.test.ts`

**Interfaces:**
- Produces:
  - `type Cell = string | number | boolean | null`, `type Grid = Cell[][]`, `type Workbook = Record<string, Grid>`.
  - `TABS`: for each tab that is read, its `name`, its `headerRow` (1-based) and its `headers`, exactly as below.
  - `NOT_READ = ['How to use', 'Calendar', 'Tally', 'Problems', 'Form slots', 'Calendar data']`.
  - `locate(workbook): { ok: true; columns: Record<TabKey, Record<string, number>> } | { ok: false; missingTab?: string; missingHeader?: { tab: string; header: string } }`. Finds each header by trimmed, case-insensitive text anywhere in the header row.
  - `makeWorkbook(overrides?): Workbook` in the fixtures file: every tab with its real headers and a few made-up rows that agree with each other (the Shifts rows name people and places that exist).

Tabs and headers (row 1 unless noted):

| Tab | Headers |
|---|---|
| People | Name, Best phone, Email, Status, Last contact, Next step, Ankit's category, Volunteer prospect, Wants to petition near, Home quadrant, Home address, ZIP, DC resident, Notes, Ward, List year, VAN ID, Unit, Drop-off instructions, Usual days, Usual times |
| Shifts | Date, Time, Location, Spots, Volunteer, Status, Wants to petition near, Confirmed, Signatures, Notes, Campaign contact, Retriever, Deliverer, With circulator, In field hands, Validated |
| Locations | Location, Area, Quadrant, Days, People wanted per shift |
| Events | Date, Event, Address, Hours, Est. crowd, Est. DC residents, Who's going (lead), Status, Notes, Shifts placed, Confidential |
| Availability | Name, Week of (Monday), Mon, Tue, Wed, Thu, Fri, Sat, Sun, Times they can do, Areas they'd go to, Asked on, Placed that week, Notes |
| Priorities (header row 4) | Week of (Monday), Place or event 1, Place or event 2, Place or event 3, Place or event 4, Notes |
| Petition sheets | Date asked, Volunteer, Home address, Home quadrant, ZIP, Sheets needed, Who delivers, Delivered, Notes, Who picks up, Next pickup, Signatures on hand (their estimate), Estimate as of |
| Sheet Handoffs | Date, What happened, Volunteer (sheet holder), Handed by or to, Sheets, Signatures, Where, Notes |
| Signups, Phone & text signups, Form responses (raw) | Full Name, Email, Phone Number -- Only digits please. Every other column is kept as a question and its answer. |

Columns the workbook computes are not read: Spots on Shifts when blank (it falls back to the place's number), Shifts placed, Placed that week, Shifts booked that week, Still needs a shift, and the "(from ...)" columns on Petition sheets. The Locations columns after "People wanted per shift" are form settings and are not read.

- [ ] **Step 1: Write the failing tests:**

```ts
test('finds every header in the made-up workbook', ...);              // ok: true
test('a missing tab is named', ...);                                   // missingTab: 'Shifts'
test('a renamed header is named with its tab', ...);                   // { tab: 'People', header: 'Best phone' }
test('a moved column is found by its text', ...);                      // swap two People columns
test('an added column breaks nothing', ...);                           // insert 'My extra' into People
test('header text is matched without case or outer spaces', ...);      // '  best PHONE '
test('Priorities headers are read from row 4', ...);
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement `shape.ts` and the fixture builder.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** as `Add the workbook shape and made-up fixtures`.

### Task 5: Cell and tab parsers

**Files:**
- Create: `src/lib/workbook/cells.ts`, `src/lib/workbook/tabs/{people,shifts,locations,events,availability,priorities,petitionSheets,handoffs,signups}.ts`
- Test: `tests/workbook/cells.test.ts`, `tests/workbook/tabs.test.ts`

**Interfaces:**
- Consumes: `Grid`, `locate` columns.
- Produces:
  - `parseDate(cell): { ok: true; iso: string } | { ok: false; kind: 'date-as-text' | 'blank' }`. The fetcher (Task 8) asks Google for unformatted values with serial-number dates, so a true date arrives as a number (days since 1899-12-30) and a typed-in date arrives as a string. A string is always `date-as-text`.
  - `parseTimeRange(cell): { ok: true; start: string; end: string } | { ok: false; kind: 'time-unreadable' | 'blank' }`. `start` and `end` are `HH:MM`. Accepts `8–10am`, `10am–12pm`, `2-4pm`, `4:30-6pm`, `10 am - 12 pm`, with a hyphen or an en dash. When only the end has am or pm, the start takes the same half of the day unless that would put it after the end.
  - `parsePhone(cell): { digits: string; short: boolean }`. Digits only; a leading 1 on an 11-digit number is dropped; `short` when fewer than 10 remain. A phone that arrives as a number is read as its digits.
  - `parseYes(cell): boolean | null`. `Y`, `Yes`, `TRUE`, `true`, `✓`, `x` are true; `N`, `No`, `FALSE` are false; `?` and blank are null.
  - `parseStatus(cell): 'pencilled' | 'booked' | 'confirmed' | 'moved' | 'cancelled' | null`. Asked, Tentative, Confirmed, Moved, Cancelled, in that order, case-insensitive.
  - Each tab file exports `parseX(grid, columns): { rows: XRow[]; problems: Problem[]; rowsIn: number }`.
  - `type Problem = { tab: string; row: number; kind: ProblemKind; column?: string }`, with `ProblemKind = 'date-as-text' | 'time-unreadable' | 'short-phone' | 'no-name' | 'unknown-person' | 'unknown-place' | 'same-name-twice' | 'double-booked' | 'over-spots' | 'unknown-status'`. A problem never holds a cell value.
  - Every row type has `sourceRow: number` (1-based sheet row) and `original: Cell[]` (the whole row, extra columns included).
  - Row types carry one field per header in Task 4's table, camel case. `PersonRow.doNotImport` does not exist: this workbook has no contributions column.
- A row whose cells are all blank, null or empty strings is skipped and not counted in `rowsIn`.
- A row with a problem that still has a name and enough to place is placed and also listed (a short phone). A row that cannot be placed (a shift with a text date) is listed and not placed.

- [ ] **Step 1: Write the failing cell tests** as a table of input and expected output for each parser, including: `45995` to `2025-12-04`; `'12/4'` to `date-as-text`; `'2-4pm'` to `14:00`/`16:00`; `'10am–12pm'` to `10:00`/`12:00`; `'8–10am'` to `08:00`/`10:00`; `'whenever'` to `time-unreadable`; `2025550123` (number) to digits `2025550123`; `'555-0123'` to short; `'tentative'` to `booked`; `'Maybe'` to null.
- [ ] **Step 2: Write the failing tab tests** on `makeWorkbook()`: each parser returns the fixture's row count; a blank row in the middle is skipped and not counted; a tab with headers only returns zero rows and zero problems; an extra column's value is present in `original`; a shift with a text date yields one `date-as-text` problem with the right row number and is not in `rows`; a shift status of `Maybe` yields `unknown-status`; a person with no name yields `no-name`.
- [ ] **Step 3: Run.** Expected: FAIL.
- [ ] **Step 4: Implement.**
- [ ] **Step 5: Run.** Expected: PASS.
- [ ] **Step 6: Commit** as `Parse the workbook's cells and tabs`.

### Task 6: `readWorkbook` and the cross-tab rules

**Files:**
- Create: `src/lib/workbook/read.ts`, `src/lib/workbook/keys.ts`
- Test: `tests/workbook/read.test.ts`

**Interfaces:**
- Consumes: Task 4 and Task 5.
- Produces:
  - `norm(name: string): string`: trimmed, lowercased, inner runs of spaces made one.
  - `personKey(p): string`: `email:<lowercased email>`, else `phone:<digits>`, else `name:<norm(name)>`.
  - `placeKey(name)`, `eventKey(date, name)`, `shiftKey(placeOrEventKey, date, start, end)`, `bookingKey(personKey, shiftKey)`.
  - `readWorkbook(wb: Workbook): ReadResult`, where
    `ReadResult = { ok: true; people; places; events; shifts; bookings; availability; priorities; sheetRequests; handoffs; signupAnswers; originals: OriginalRow[]; problems: Problem[]; counts: Record<string, { rowsIn: number; placed: number; problems: number }> } | { ok: false; missingTab?: string; missingHeader?: { tab; header } }`.
- Rules:
  - A Shifts row's Location is matched to a Locations row, then to an Events row with the same date, by `norm`. No match: `unknown-place`, not placed.
  - A Shifts row's Volunteer is matched to People by `norm(name)`. No match: `unknown-person`, not placed. Two people with that name: `same-name-twice`, not placed.
  - Shifts rows with the same place, date and time are one shift. Its spots are the Spots cell when it is a number, else the place's "People wanted per shift", else 2.
  - `double-booked`: one person on two shifts whose times overlap on one date, counting only pencilled, booked and confirmed. Both rows are placed and both are listed.
  - `over-spots`: a shift whose pencilled, booked and confirmed bookings exceed its spots. All are placed; the shift's first row is listed.
  - Events: Status `Going` makes it bookable; Confidential true makes it private.
  - Signup tabs: each row is matched to a person by email, then phone. No match adds a person with `isNew: true`. The answers are stored as `{ question, answer }` pairs for every non-blank column.
  - For every tab, `rowsIn === placed + (rows listed and not placed)`. Rows listed and also placed count as placed.

- [ ] **Step 1: Write the failing tests:**

```ts
test('the made-up workbook reads with no problems and balanced counts', ...);
test('Shifts names match People without case or spacing', ...);        // ' maria  LOPEZ '
test('a volunteer name that matches two people is listed, not guessed', ...);
test('an unknown volunteer and an unknown location are listed with tab and row', ...);
test('three rows for one place, date and time make one shift with three bookings', ...);
test('spots fall back from the Spots cell to the place, then to 2', ...);
test('a person on overlapping shifts is double-booked; Moved and Cancelled do not count', ...);
test('a shift over its spots is listed once', ...);
test('Asked, Tentative, Confirmed map to pencilled, booked, confirmed', ...);
test('a Confidential event is private; a Going event is bookable', ...);
test('a signup row for a known email adds answers and no person', ...);
test('a signup row for an unknown email adds a person marked new', ...);
test('every row is in originals with its tab and row number', ...);
test('counts balance when rows have problems', ...);
test('a missing tab returns ok: false and names it', ...);
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** as `Read a whole workbook with cross-tab rules and counts`.

### Task 7: Store a read

**Files:**
- Create: `src/lib/server/mirror/store.ts`
- Test: `tests/mirror/store.test.ts`

**Interfaces:**
- Consumes: `ReadResult` (ok), `forOrg`, the mirrored tables.
- Produces: `applyRead(db, orgId, result, now: Date): Promise<{ runId: string }>`.
  - One transaction. It takes `pg_advisory_xact_lock(hashtext(orgId))` first, so two reads for one group never overlap.
  - For each mirrored table: upsert by `(org_id, source_key)`, then delete that group's rows whose key is not in this read. Row ids therefore stay the same from read to read.
  - `import_row` and `problem` for the group are replaced whole. One `import_run` row is added with `ok: true` and the counts. Runs older than 7 days are deleted.
  - Sets `org.last_matched_at = now` and clears `org.last_read_error`.
  - Refuses with an error when `org.mode` is `'moved'`.

- [ ] **Step 1: Write the failing tests** (PGlite):

```ts
test('storing the made-up workbook puts every placed row in its table', ...);
test('storing the same read twice makes no duplicates and keeps row ids', ...);
test('a row changed in the workbook is changed after the next read', ...);
test('a row deleted from the workbook is gone after the next read', ...);
test('a problem fixed in the workbook leaves the problem list', ...);
test('one group\'s read never touches another group\'s rows', ...);
test('two reads at once for one group leave exactly one copy of the rows', ...); // Promise.all
test('a group that has moved over is refused', ...);
test('a failure halfway leaves the previous read whole', ...);         // make one insert throw
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** as `Store a workbook read as the group's mirror`.

### Task 8: Fetch from Google, and run on a schedule

**Files:**
- Create: `src/lib/server/mirror/fetch.ts`, `src/lib/server/mirror/run.ts`, `netlify/functions/read-workbooks.mts`
- Test: `tests/mirror/fetch.test.ts`, `tests/mirror/run.test.ts`

**Interfaces:**
- Consumes: `readWorkbook`, `applyRead`, `TABS`.
- Produces:
  - `sheetIdFromLink(text: string): string | null`. Accepts a full Google Sheets link or a bare id.
  - `serviceAccountEmail(): string`, from `GOOGLE_SERVICE_ACCOUNT_JSON`.
  - `fetchWorkbook(sheetId, fetchFn = fetch): Promise<{ ok: true; workbook: Workbook } | { ok: false; kind: 'not-shared' | 'not-found' | 'google-error' | 'timeout' }>`. One call to `spreadsheets.values:batchGet` with a range per tab in `TABS`, `valueRenderOption=UNFORMATTED_VALUE`, `dateTimeRenderOption=SERIAL_NUMBER`. 403 is `not-shared`, 404 is `not-found`, a range error for an absent tab returns that tab as absent so `readWorkbook` can name it. 20-second timeout.
  - `runRead(db, orgId, now, fetchFn?): Promise<{ ok: boolean; kind?: string; detail?: string }>`. On any failure it writes `org.last_read_error` (a kind, and a tab or header name where there is one), adds an `import_run` with `ok: false`, and leaves the mirrored rows and `last_matched_at` as they were.
  - The scheduled function runs on `*/5 * * * *` and calls `runRead` for every org with a `workbook_id` and mode `'mirror'`, one after another. One group's failure does not stop the next.

- [ ] **Step 1: Write the failing tests,** with a fake `fetchFn`:

```ts
test('sheetIdFromLink reads an edit link, a link with a gid, and a bare id', ...);
test('the request asks for unformatted values, serial dates, and the read-only scope', ...);
test('403 is not-shared; 404 is not-found; 500 is google-error; a hang is timeout', ...);
test('a good run stores the read and sets last matched', ...);
test('a failed run keeps the last good rows and last matched, and records why', ...);
test('a renamed tab is recorded by name and the last good rows stay', ...);
test('one failing group does not stop the next group', ...);
test('no log line holds a cell value', ...);                            // spy on console, read the made-up workbook
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** as `Fetch the workbook from Google and read it every 5 minutes`.

### Task 9: Connect screen and Problems list

**Files:**
- Create: `src/routes/home/connect/+page.server.ts`, `src/routes/home/connect/+page.svelte`, `src/routes/home/problems/+page.server.ts`, `src/routes/home/problems/+page.svelte`, `src/lib/words.ts`
- Modify: `src/routes/home/+page.server.ts`, `src/routes/home/+page.svelte`, `src/routes/+layout.svelte`
- Test: `tests/routes/connect.test.ts`, `tests/words.test.ts`

**Interfaces:**
- Consumes: `requireMember`, `sheetIdFromLink`, `serviceAccountEmail`, `runRead`, `forOrg`.
- Produces:
  - `problemWords(p: Problem): string` and `readErrorWords(kind, detail?): string` in `src/lib/words.ts`. Exact copy:
    - `date-as-text`: "The date is typed as words. Pick it from the calendar in that cell."
    - `time-unreadable`: "The app could not read the time. Write it like 2-4pm."
    - `short-phone`: "The phone number is too short."
    - `no-name`: "This row has no name."
    - `unknown-person`: "This name is not on the People tab."
    - `unknown-place`: "This place is not on the Locations tab or the Events tab."
    - `same-name-twice`: "Two people on the People tab have this name."
    - `double-booked`: "This person is in two places at the same time."
    - `over-spots`: "More people are booked than this shift has spots."
    - `unknown-status`: "The app does not know this status."
    - `not-shared`: "The app cannot open the workbook. Share it with the address below, as a viewer."
    - `not-found`: "The app cannot find that workbook. Check the link."
    - missing tab: "The app could not find the tab named {tab}."
    - missing header: "On the {tab} tab, the app could not find the column named {header}."
    - `google-error`, `timeout`: "Google did not answer. The app will try again in a few minutes."
- `/home/connect` (organizers only), not connected: one heading, "Connect your workbook"; step 1 shows the service account address with a Copy button and the words "Share your workbook with this address, as a viewer"; step 2 is one field, "Paste the workbook's link", and one button, "Connect". The action saves `workbook_id`, calls `runRead` at once, and shows the result.
- `/home/connect`, connected: "Last matched your workbook at {time} on {day}", in the group's time zone; a table of tab, rows in, rows placed, rows to fix; a button, "Check the workbook now"; a link, "Stop reading this workbook", that asks once and then clears `workbook_id` and the group's mirrored rows.
- `/home/problems`: problems grouped by tab, each as "Row {n}", the column name when there is one, and `problemWords`. No cell values. A link per tab opens the workbook at that tab. Empty state: "Nothing to fix. Every row was read."
- `/home`: the group's name, the last-matched line, the amber read-error line when there is one, the count of rows to fix as a link, and a link to Connect. Signed-in viewers see the name and the last-matched line only.
- The layout applies the palette and type rules from Global Constraints.

- [ ] **Step 1: Write the failing tests.** `words.test.ts`: every `ProblemKind` and every read-error kind has words, and none is empty. `connect.test.ts`, calling load and actions with a stub event and PGlite: a viewer gets 403; a bad link shows `not-found` words and saves nothing; a good link with a fake fetch saves the id and shows counts; "Check the workbook now" runs a read; the problems page returns tab, row, kind and column and no other field from the row.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `npm test && npm run check && npm run build`.** Expected: PASS.
- [ ] **Step 5: Commit** as `Add the connect screen and the Problems list`.

### Task 10: First deploy and the rehearsal

**Files:**
- Create: `docs/runbooks/first-deploy.md`, `docs/runbooks/rehearse-a-workbook.md`
- Modify: `docs/README.md`, `docs/architecture.md`

Steps 2 to 5 need Dom. They create accounts and secrets, which wait for Dom's typed yes. An agent stops after step 1 and hands over.

- [ ] **Step 1: Write both runbooks** with the standard's status line. `first-deploy.md` lists, in order: make the Neon database and run `npx drizzle-kit migrate`; make a Google Cloud project with a sign-in client (redirect `{ORIGIN}/sign-in/callback`) and a service account with the Sheets API on and no roles; set the six environment values in Netlify; link the repo; open `/admin` and make the first group. `rehearse-a-workbook.md` says: use a private copy, never the working file; share the copy with the service account as a viewer; connect; compare each tab's rows in to the copy's row count by hand; record the counts only, never a row.
- [ ] **Step 2 (Dom): Follow `first-deploy.md`.** Check: signing in with an operator address opens `/admin`.
- [ ] **Step 3 (Dom): Follow `rehearse-a-workbook.md`** on a private copy. Check: every tab's rows in matches the hand count.
- [ ] **Step 4: Fix what the rehearsal finds,** each with a made-up fixture row that shows the same shape, never the real row.
- [ ] **Step 5: Commit** the runbooks and any fixes. Record the rehearsal's counts and date in `docs/decisions.md`.
