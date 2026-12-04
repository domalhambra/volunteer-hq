# Two-way sync and the self-scheduler: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A third group mode, **synced**, in which volunteers book themselves in the app and every change reaches the workbook, while changes made in the workbook keep reaching the app.

**Architecture:** Synced mode keeps the mirror's read running and adds a writer. Every row the app writes is found by a hidden **ID** column, never by position. App changes go through an outbox table, are written to the workbook at once, retried on failure, and re-applied after each read until the workbook shows them. A cheap check of the workbook's last-changed time decides when to read.

**Tech Stack:** SvelteKit 2, Svelte 5, Drizzle on Neon (PGlite in tests), Vitest, Netlify functions, Google Sheets API v4 and Drive API v3 through the service account.

**Spec:** `docs/superpowers/specs/2026-12-04-two-way-sync-and-self-scheduler-design.md` (revises sections 8 to 10 of `2026-12-03-volunteer-scheduling-design.md`).

## Global Constraints

- The app writes only to the one workbook file it is connected to. Every write is proved on the rehearsal copy `1biTBN6I4KfJ5rVFaYgtmSCZgGb7CDbzGPhLviM9pFoI` first. The real workbook is connected only on Dom's word.
- Rows are found by the hidden **ID** column. Never write by row number.
- A booking appears on Shifts with Status **Tentative** (D3). Confirmed needs the check-in answered and sheets logged (D4).
- Outcomes go to the workbook: Status, reported signatures, pickup or drop-off. Mark as sent and reply times stay in the app (D14).
- A volunteer's personal link is the main way in. The phone-or-email fallback can only add a Tentative booking: it shows nothing about anyone, cannot cancel or change a booking, and is flagged for an organizer (D13).
- No booking for a person without the Setup form on file (D12).
- Real volunteer data never goes in the repo, tests, logs or commits. Never log a cell value.
- Secrets come from Netlify env vars and the Keychain, never from files.
- Commits carry no model name and no Co-Authored-By line (repo rule).
- Words: "Tentative" in the workbook, "booked" in the app's code (`STATUS` already maps `tentative` to `booked`).

## Review Focus

1. **Dennis sorts or inserts rows between the app's read and its write.** The write must still land on the row with that ID, or fail loudly. Test in Task 2.
2. **A read arrives before the app's write has landed.** The app's booking must survive the read and be written again. Test in Task 3.
3. **Two volunteers take the last spot at the same moment.** One gets it, the other is told it is full. Test in Task 5.
4. **A fallback booking (phone or email typed) for someone else's number.** It may add one Tentative booking and nothing more, and it is flagged. Test in Task 5.
5. **A Shifts row typed by hand with no ID.** The app gives it an ID on the next read and never duplicates the booking. Test in Task 1.

## Order and the Sunday target

The workbook steps in spec section 8 belong to the "VolunteerHQ Sheet Edits" session. This plan needs only one of them before it can write: **hidden ID columns on Shifts and People in the rehearsal copy** (spec section 8 step 4). Tasks 1 to 5 can be built and tested without it; the rehearsal run in Task 6 needs it.

**Dom, 2026-12-04: today.** Tasks 1 to 5, 5b, 5c and 6. The first booking writes Tentative to a TEST row on the live workbook.
**After Sunday:** Tasks 7, 8, 8b, 8c, 9 and 10, then the real workbook on Dom's word.

Also from the Sheet Edits session, not this plan: the nightly backup copy of the workbook (spec 5.1), made by a time-driven Apps Script trigger inside the workbook.

Migration numbers: the paused plan in PR 17 also adds a `0007`. Whichever merges second renumbers its migration.

---

### Task 1: The reader keeps each row's ID

**Files:**
- Modify: `src/lib/workbook/tabs/common.ts` (RowBase), `src/lib/workbook/shape.ts` (optional `ID` header on Shifts, People, Availability, Locations, Events)
- Modify: `src/lib/workbook/tabs/shifts.ts`, `people.ts`
- Modify: `src/lib/server/db/schema.ts` (`mirrored()` gains `sheet_id`), `src/lib/server/mirror/store.ts`
- Create: `drizzle/0007_sheet_ids.sql`
- Test: `tests/workbook/ids.test.ts`, `tests/mirror/store.test.ts`

**Interfaces:**
- Produces: `RowBase.sheetId: string | null`; column `sheet_id text` on every mirrored table; for a Shifts row with an ID, the booking's `source_key` is `rowKey(id)`.
- Produces: `export const rowKey = (id: string) => \`row:${id}\`` in `src/lib/workbook/keys.ts`.
- Produces: `export function rowsMissingIds(result: ReadOk): { tab: string; sourceRow: number }[]` in `src/lib/server/mirror/store.ts` (used by Task 3 to stamp IDs).

- [ ] **Step 1: Write the failing tests**

```ts
test('a Shifts row with an ID gives its booking the key row:<ID>', ...)
  // grid with headers incl. 'ID', one row ID 'abc123', volunteer 'Pat'
  expect(bookings[0].source_key).toBe('row:abc123');
  expect(bookings[0].sheet_id).toBe('abc123');
test('a row without an ID keeps its content key and is listed as missing an ID', ...)
  expect(rowsMissingIds(result)).toEqual([{ tab: 'Shifts', sourceRow: 3 }]);
test('a workbook with no ID column reads exactly as before', ...)
  // snapshot of an existing fixture read: unchanged keys, sheet_id null
test('the same ID read twice updates one booking, never two', ...)
```

- [ ] **Step 2: Run** `npx vitest run tests/workbook/ids.test.ts tests/mirror/store.test.ts` — expect FAIL.
- [ ] **Step 3: Implement.** `ID` is optional in `shape.ts` (absent column reads as null, as other optional headers do). Migration adds nullable `sheet_id` to each mirrored table.
- [ ] **Step 4: Run** `npm test` — expect all pass.
- [ ] **Step 5: Commit** `git commit -m "Reader: keep each row's hidden ID"`

### Task 2: The workbook writer

**Files:**
- Create: `src/lib/server/sync/sheets.ts`
- Modify: `src/lib/server/mirror/fetch.ts` (scope)
- Test: `tests/sync/sheets.test.ts`

**Interfaces:**
- Consumes: `TokenProvider`, `googleToken` from `fetch.ts`.
- Produces:
  - `export const WRITE_SCOPES = ['https://www.googleapis.com/auth/spreadsheets', 'https://www.googleapis.com/auth/drive.metadata.readonly']`
  - `export type Cells = Record<string, string>` (header text to value)
  - `export type WriteResult = { ok: true } | { ok: false; why: 'no-row' | 'no-column' | 'changed' | 'google-error' | 'timeout' }`
  - `export async function writeRow(workbookId: string, tab: string, id: string, cells: Cells, opts?: FetchOptions & { expect?: Cells }): Promise<WriteResult>`. With `expect`, the named cells are read first; if any differs, nothing is written and the answer is `{ ok: false, why: 'changed' }` (spec 5.4).
  - `export async function appendRow(workbookId: string, tab: string, id: string, cells: Cells, opts?: FetchOptions): Promise<WriteResult>`
  - `export async function workbookChangedAt(workbookId: string, opts?: FetchOptions): Promise<string | null>` (Drive `modifiedTime`)
  - `export const newSheetId = () => string` (12 characters, base64url)

`writeRow` reads the header row and the ID column fresh, finds the row whose ID equals `id`, and writes only the named cells with one `values:batchUpdate` (`valueInputOption: USER_ENTERED`). Reads in mirror mode keep `spreadsheets.readonly`; only synced groups use `WRITE_SCOPES`.

- [ ] **Step 1: Write the failing tests** (fake `fetch`, no network)

```ts
test('writeRow writes only the named cells on the row with that ID', ...)
  // ID column values ['ID','a','b','c']; writeRow(..., 'b', { Volunteer: 'Pat', Status: 'Tentative' })
  // expect one batchUpdate with ranges 'Shifts'!G3 and 'Shifts'!H3
test('writeRow finds the row after rows were inserted above it', ...)   // Review Focus 1
  // ID column ['ID','new','a','b']: 'b' is now row 4
test('writeRow answers no-row when the ID is gone, and writes nothing', ...)
test('writeRow answers no-column for a header that does not exist', ...)
test('writeRow with expect writes nothing and answers changed when the sheet moved on', ...)
test('appendRow writes the ID and the cells under the right headers', ...)
test('a cell value is never logged', ...)  // spy on console, assert no value text
```

- [ ] **Step 2: Run** `npx vitest run tests/sync/sheets.test.ts` — expect FAIL.
- [ ] **Step 3: Implement** in `src/lib/server/sync/sheets.ts`.
- [ ] **Step 4: Run** — expect PASS.
- [ ] **Step 5: Commit** `git commit -m "Sync: write a row by its hidden ID"`

### Task 3: The outbox, retries and re-applying after a read

**Files:**
- Modify: `src/lib/server/db/schema.ts` (table `sheet_write`), `drizzle/0007_sheet_ids.sql`
- Create: `src/lib/server/sync/outbox.ts`
- Modify: `src/lib/server/mirror/run.ts` (after a synced group's read: stamp missing IDs, re-apply pending writes, run the parity check)
- Test: `tests/sync/outbox.test.ts`

**Interfaces:**
- Consumes: `writeRow`, `appendRow`, `newSheetId` (Task 2); `rowsMissingIds`, `rowKey` (Task 1).
- Produces:
  - table `sheet_write`: `id uuid`, `org_id`, `tab text`, `sheet_id text`, `kind 'update' | 'append'`, `cells jsonb`, `record_key text`, `tries int default 0`, `last_error text`, `created_at`, `written_at` (null until written), `given_up_at`.
  - `export async function queueWrite(t: Db, orgId: string, w: { tab: string; sheetId: string; kind: 'update' | 'append'; cells: Cells; recordKey: string }): Promise<void>`
  - `export async function drainWrites(db: Db, orgId: string, now: Date, writer?: { writeRow: typeof writeRow; appendRow: typeof appendRow }): Promise<{ written: number; failed: number }>`
  - `export async function reapplyPending(t: Db, orgId: string): Promise<number>`
  - `export async function parityProblems(db: Db, orgId: string): Promise<{ recordKey: string; column: string }[]>`
- Values: give up after **5** tries; tries back off 1, 2, 4, 8 minutes. A given-up write is listed on the app's Problems screen as "Not written to the workbook".

- [ ] **Step 1: Write the failing tests**

```ts
test('a queued write is written and marked written', ...)
test('a failed write is retried and given up after 5 tries, then listed as a problem', ...)
test('a read that does not yet show a pending booking keeps it and writes it again', ...)  // Review Focus 2
test('a row read without an ID is stamped with a new ID and the booking keeps one key', ...) // Review Focus 5
test('parityProblems lists a written cell the next read shows differently', ...)
test('a mirror-mode group never queues or drains a write', ...)
test('a booking write answered changed is held, not retried, and flagged for an organizer', ...)
```

- [ ] **Step 2: Run** `npx vitest run tests/sync/outbox.test.ts` — expect FAIL.
- [ ] **Step 3: Implement.** Drain runs right after each queue (inside the request, after the transaction commits) and again in the scheduled function.
- [ ] **Step 4: Run** `npm test` — expect all pass.
- [ ] **Step 5: Commit** `git commit -m "Sync: an outbox that retries and survives a read"`

### Task 4: Synced mode

**Files:**
- Modify: `src/lib/server/db/schema.ts` (`org.mode` enum adds `'synced'`), `drizzle/0007_sheet_ids.sql`
- Create: `src/lib/server/app/mode.ts`
- Modify every `mode === 'moved'` / `mode !== 'moved'` check listed by `grep -rn "mode [!=]== 'moved'" src` to use the helpers below; `src/lib/server/mirror/run.ts` and `store.ts` keep reading synced groups.
- Modify: `src/routes/(app)/settings/+page.server.ts` and `+page.svelte` (operator-only action "Turn on two-way sync", and back off)
- Test: `tests/app/mode.test.ts`, existing route tests

**Interfaces:**
- Produces: `export const canChange = (mode: Mode) => mode !== 'mirror'`; `export const keepsReading = (mode: Mode) => mode !== 'moved'`; `export const writesWorkbook = (mode: Mode) => mode === 'synced'`.

- [ ] **Step 1: Write the failing tests**

```ts
test('a synced group serves its volunteer pages', ...)          // /v/[token], /join/[slug] answer 200
test('a synced group keeps being read on schedule', ...)
test('a mirror group still answers 404 on volunteer pages and changes nothing', ...)
test('only an operator can turn sync on, and only with a workbook connected', ...)
```

- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement.** Turning sync on records it in history like the move over.
- [ ] **Step 4: Run** `npm test` and `npm run check` — expect pass, 0 errors.
- [ ] **Step 5: Commit** `git commit -m "Synced mode: volunteer pages on, reads continue"`

### Task 5: Booking writes Tentative to Shifts

**Files:**
- Modify: `src/lib/server/app/book.ts` (`placePerson`), `src/lib/server/app/volunteer.ts` (`openSpots`, new lookup)
- Modify: `src/lib/workbook/tabs/people.ts` (read "Setup form on file")
- Modify: `src/routes/(public)/join/[slug]/+page.server.ts` and `+page.svelte` (fallback lookup), `src/routes/(public)/v/[token]/+page.server.ts` (booking with the link)
- Modify: `src/lib/server/app/needs.ts` (flag fallback bookings)
- Test: `tests/app/book-synced.test.ts`, `tests/routes/join.test.ts`

**Interfaces:**
- Consumes: `queueWrite`, `drainWrites` (Task 3); `writesWorkbook` (Task 4); `newSheetId` (Task 2).
- Produces:
  - `placePerson` in a synced group: the booking key is `rowKey(newId)` unless it fills an open row, whose ID it takes. It queues `{ tab: 'Shifts', kind: 'update', cells: { Volunteer, Status: 'Tentative' }, expect: { Volunteer: '' } }` for an open row with no volunteer, else `{ kind: 'append', cells: { Date, Start, End, Location, Volunteer, Status: 'Tentative' } }`.
  - `export async function findByPhoneOrEmail(db: Db, orgId: string, typed: string): Promise<{ personKey: string; firstName: string } | null>`: digits-only phone match first, then lowercased email.
  - `Place.source` gains `'fallback'`; a fallback booking adds a needs item "Booked without their link: check it was them".
  - `PersonRow.setupOnFile: boolean` from People's "Setup form on file" (Yes or Staff).

- [ ] **Step 1: Write the failing tests**

```ts
test('booking an open row fills it: Volunteer and Status Tentative, same ID', ...)
test('booking a shift whose open row is taken appends a row with a new ID', ...)
test('two bookings for the last spot: one ok, one told it is full', ...)            // Review Focus 3
test('a person without the Setup form on file is not offered a booking', ...)
test('the fallback finds by phone digits or by email, either one', ...)
test('a fallback booking shows no name beyond the first, cannot cancel, and is flagged', ...) // Review Focus 4
test('someone not found by link, phone or email is sent to the Setup form', ...)
```

- [ ] **Step 2: Run** — expect FAIL.
- [ ] **Step 3: Implement.** The Setup form address is a group setting (`org.setup_form_url text`, same migration).
- [ ] **Step 4: Run** `npm test` and `npm run check` — expect pass.
- [ ] **Step 5: Commit** `git commit -m "Self-scheduler: a booking lands on Shifts as Tentative"`

### Task 5b: The reader reads Places

**Why:** the workbook is merging Locations and Events into one **Places** tab (Dom, Dec 4; built by the "Events/Locations consolidation" session). The live reader requires both old tabs, so retiring them would break every read, as the People headers did on Dec 4.

**Places columns (as built, Dec 4):** Name, Type (Location or Event), Area, Quadrant, People wanted per shift, Notes, Days (locations), Date (events), Address, Hours, Est. crowd, Est. DC residents, Who's going (lead), Status (type to override), Confidential, Status now (automatic), Shifts placed, Signatures collected, Last went, Next 7 days, Place list for Shifts (automatic). Columns marked automatic are formulas: read, never written.

**Files:** `src/lib/workbook/shape.ts`, `read.ts`, `tabs/locations.ts`, `tabs/events.ts` (or a new `tabs/places.ts`), `exportBook.ts`; test `tests/workbook/places.test.ts`.

**Mapping:** a Type Location row becomes a location (Name → Location, Days (locations) → Days, Area, Quadrant, People wanted per shift, Address). A Type Event row becomes an event (Name → Event, Date (events) → Date, Address, Hours, Est. crowd, Est. DC residents, Who's going (lead), Status: "Status now (automatic)" (it already applies any typed override; never the typed column alone), Notes, Shifts placed, Confidential). The app's place and event records and keys stay as they are.

**From the consolidation session (Dec 4):** Locations and Events are hidden frozen copies from Dec 4 and will drift; new places go on Places only. Event rows leave People wanted per shift blank (means 2). Confidential is TRUE/FALSE on event rows, blank on location rows. Shifts Location matches Places Name exactly (the dropdown reads Places U, built from A). Places headers are final; that session tells us before any change.

**Ships on its own from main**, with the Sheet log reader (branch claude/reader-sheet-log), because the live app reads the frozen tabs until it does.

**Transition:** when the workbook has Places, read it and ignore Locations and Events. When it does not, read the old tabs as today. Done means: (1) a workbook with only Places reads; (2) a workbook with only the old tabs reads; (3) the keys a place or event gets are the same both ways, so bookings and history survive the switch; (4) after deploy, a live read passes. Only then do the old tabs get renamed "OLD …" and, on Dom's yes, deleted.

Task 8b's Locations writer writes to Places instead, and never to an automatic column.

- [ ] **Steps 1 to 5:** tests for (1) to (3), FAIL, implement, PASS, commit `"Reader: the Places tab"`.

### Task 5c: One row per spot, the picker, start-only shifts (done 2026-12-04)

Built on `claude/sync-and-picker` after the fix wave, with review finding N1. Rules: `docs/decisions.md`, "2026-12-04, one row per spot, the picker, start-only shifts". Spec 5.4, 6a and 10a.

- [x] N1: "already landed" only on a retry, with Date, Location and Start still matching.
- [x] A booking fills an open row and never adds one; open copies get their own ID; the picker offers only shifts with a free row. Migration `drizzle/0013_open_rows.sql`.
- [x] The picker: a list by day with a part-of-town filter, and a strip of the days with open spots.
- [x] Start-only shifts: read, shown and timed without a migration.

### Task 6: First test on the live workbook (Dom: today, 2026-12-04)

**Dom, 2026-12-04:** the first test booking runs straight on the live workbook, not a copy. This replaces the rehearsal-copy rule for this test. Test rows are marked so they are easy to remove.

**Precondition:** the Sheet Edits session has added hidden ID columns to Shifts and People in the live workbook (the service account already has edit access, Dec 4). A backup copy of the live workbook is made just before Step 2.

- [ ] **Step 1:** Add the scheduled change check: `netlify/functions/check-workbooks.mts`, every minute. It keeps each synced group's last `modifiedTime` in Netlify Blobs and opens Neon only when the time changed or the outbox has pending writes, so the database can still sleep. On a change it runs the read and the drain.
- [ ] **Step 2:** On the production deploy, after the branch merges, turn sync on for the live group.
- [ ] **Step 2b:** Dom is the test volunteer (Dom, via Sheet Edits, Dec 4). Add one People row for Dom in the live workbook, Notes "TEST ROW, remove after", Setup form on file = Yes, and one open Shifts row for a test date with Location "TEST". Read the workbook, then get Dom's personal link from the app.
- [ ] **Step 3:** Dom books the TEST shift through his personal link. Expected: the Shifts row shows the test name and Tentative within a minute; the app shows the booking once.
- [ ] **Step 4:** Insert a row above it in the live workbook, then cancel the booking in the app. Expected: the right row changes.
- [ ] **Step 5:** Book through the phone fallback. Expected: one Tentative row, a "Booked without their link" item.
- [ ] **Step 6:** Remove the test rows from the live workbook (Dom's People row, the TEST shift rows). Log every result in the PR, with no names or numbers from real rows.
- [ ] **Step 7: Commit** `git commit -m "Sync: minute check and the rehearsal run"`
- [ ] **Step 8:** Leave sync on or turn it off, on Dom's word.

### Task 7: Check-ins and the after-event report

**Files:**
- Modify: `src/lib/server/app/outbox.ts` (message list), `src/lib/schedule/needs.ts`, `src/routes/(app)/messages/*`
- Modify: `src/routes/(public)/v/[token]/*` (check-in and report answers)
- Test: `tests/app/checkin.test.ts`

**Interfaces:**
- Produces: a check-in message for each booking **2 days** before its shift, with the volunteer's link; **Mark as sent** records `message_sent` (app only); a booking sent and unanswered for a day returns to the top of the list.
- Produces: the report on the same link asks went or not, about how many signatures, pickup or drop-off. It queues `{ Signatures, Notes: 'Pickup: …' }` on the booking's Shifts row. The column for pickup or drop-off is whatever the Sheet Edits session adds; until then it goes in Notes.

- [ ] **Step 1: Write the failing tests:** check-in due 2 days before; Mark as sent; unanswered after a day moves up; the report queues Signatures; nothing about Mark as sent is written to the workbook.
- [ ] **Step 2 to 4:** Run (FAIL), implement, run `npm test` (PASS).
- [ ] **Step 5: Commit** `git commit -m "Check-ins and reports through the volunteer's link"`

### Task 8: Confirmed needs sheets logged

**Precondition:** the Sheet Edits session has built the Sheet log tab (spec section 8 step 3).

**Files:**
- Create: `src/lib/workbook/tabs/sheetLog.ts`; modify `shape.ts`, `read.ts`, `store.ts`
- Modify: `src/lib/server/app/book.ts` (`answer('confirm')`), `src/lib/server/app/petition.ts`
- Test: `tests/workbook/sheetLog.test.ts`, `tests/app/confirm.test.ts`

**Interfaces:**
- Produces: `SheetLogRow` with the spec's columns (ID, Circulator, Sheets, Delivered on, Delivered by, Due back, Picked up on, Picked up by, Petition Keeper, Keeper received on, Signatures reported, Signatures counted, Signatures verified, Notes), stored in `handoff`.
- Produces: `export function canConfirm(b: Booking, sheetsHeld: number): boolean`. A check-in "yes" with no sheets held leaves the booking Tentative and adds "Needs sheets". With sheets held it queues `{ Status: 'Confirmed' }`.
- Produces: logging a handoff in the app queues an append to Sheet log.

- [ ] **Steps 1 to 5** as above: tests for each rule, FAIL, implement, PASS, commit `"Confirmed needs sheets in hand"`.

**Sheet log columns (as built, Dec 4):** A ID (S0001…), B Status (formula, never written), C Circulator, D Sheets, E Plan to deliver, F Delivered on, G Who delivers, H Deliver to, I Due back, J Picked up on, K Who picks up, L Pick up at, M Signatures reported, N Reported on, O Signatures counted, P Petition Keeper, Q Keeper received on, R Signatures verified, S Notes. These replace the column list above. App-appended rows take the next S#### under the group lock.

**Retiring Sheets and Sheet handoffs (agreed with the Sheet Edits session):** never write to Sheet handoffs (one formula). Done means:
1. No reference to `Sheets` or `Sheet Handoffs` as a tab remains in `src` (shape.ts TABS.sheets and TABS.handoffs, read.ts, exportBook.ts); a grep shows none.
2. The reader reads the Sheet log by its ID column.
3. A test where the workbook has neither tab passes.
4. After deploy, a live read passes. Then the Sheet Edits session renames both tabs to "OLD …", one more read passes, and Dom approves the delete.

### Task 8b: Organizer edits reach People and Locations

**Why:** spec D2 says both sides hold everything and either may edit, one editor at a time. Task 4's ruling refused organizer edits in synced mode because no writer existed for them (ledger, Task 4). This task adds those writers and lifts the refusal for each edit as its writer lands. Petition runs are covered by Task 8's Sheet log append.

**Files:**
- Create: `src/lib/server/sync/columns.ts` (app field to workbook header, per tab)
- Modify: the people and places change actions (the routes Task 4 gated with `appEdits`), `src/lib/server/app/mode.ts`
- Test: `tests/sync/organizerEdits.test.ts`

**Interfaces:**
- Consumes: `queueWrite` (Task 3), `appEdits` and `canChange` (Task 4), the ID columns (Task 1).
- Produces: `export function peopleCells(change: PersonChange): Cells` and `export function placeCells(change: PlaceChange): Cells`, mapping only the fields that changed to the People and Locations headers in `shape.ts`. A new person or place queues an append with a fresh ID; an edit queues a write to the row by ID with `expect` set to the last-read values.
- Each gated action switches from `appEdits` to `canChange` in the same commit that adds its queueWrite.

- [ ] **Step 1:** tests: editing a synced person's phone queues one write to People with only that cell; adding a place queues an append to Locations; a person edit whose row changed in the sheet is held and flagged, not written; /join stays off in synced (D13).
- [ ] **Step 2:** run, expect FAIL.
- [ ] **Step 3:** implement the mappings and switch each gate.
- [ ] **Step 4:** run, expect PASS; `npm test` and `npm run check`.
- [ ] **Step 5:** commit `"Synced: organizer edits go into the workbook"`.

### Task 8c: Organizers manage their own group's people

**Dom, 2026-12-04:** Dom owns the service and is the app's admin (operator) and an organizer. Dennis is an organizer of the Ankit group and can add other organizers, such as Lea, without asking Dom.

**Files:** a group People page under `src/routes/(app)/` (e.g. `team/`), `src/lib/server/app/team.ts`; test `tests/app/team.test.ts`.

**Rules:** an organizer can list, add (Google address + role organizer or viewer) and remove people in their own group only. An organizer cannot remove themself if they are the group's last organizer. Operator-only stays operator-only: /admin, creating groups, turning sync on or off, moving over. Every add or remove writes a history line. Copy follows the words rules (plain verbs, no em dashes).

- [ ] **Steps 1 to 5:** tests (organizer adds an organizer; viewer cannot add; organizer cannot touch another group; last organizer cannot be removed; operator pages still 404 for an organizer), FAIL, implement, PASS, commit `"Organizers add and remove people in their group"`.

### Task 9: The home view lists

**Files:** `src/lib/schedule/needs.ts`, `src/routes/home/*` (or the app's home route), tests in `tests/app/needs.test.ts`.

Lists, each with a count (spec section 7): check-ins due today, sent with no reply, answered; booked with no sheets arranged (with pickup or drop-off preference); reports due; open spots in the next 14 days starred when on Priorities; sheets past due back; parity problems, unwritten changes and fallback bookings.

- [ ] **Steps 1 to 5:** one test per list, FAIL, implement, PASS, commit `"Home: what needs doing in synced mode"`.

### Task 10: Docs and the whole-app check

- [ ] Update `docs/architecture.md` (modes, the writer, the outbox, IDs), `docs/handbook.md` (booking links, check-ins), `docs/decisions.md` (edit access replaces read-only; IDs over positions; the Blobs change check), `docs/runbooks/rehearse-a-workbook.md` (the synced rehearsal), and `docs/README.md` (this plan's row).
- [ ] Run `npm test`, `npm run check`, `npm run build`. Expected: all pass, 0 errors.
- [ ] Commit `git commit -m "Docs: synced mode"`.
