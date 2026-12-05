# Sheets at Sign-up, the After-event Report, and the Pipeline: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ask a volunteer about petition sheets when they book, with a return plan filled in for them; ask them after the shift how it went, how many signatures and sheets, and how the signed sheets get back; turn every answer into one job for the organizer; for a synced group, write With circulator on the booking's own Shifts row and keep each stack's Sheet log row complete; carry custody in a moved group from volunteer to runner to Petition Keeper; give the organizer a Pipeline page and the same stop marker across the site; and let a production build apply its own migrations.

**Architecture:** Five new app-own tables (`sheet_plan` and `shift_report`, one row per booking; `sheet_stack`, one per lot of paper with one person; `sheet_log_open`; `run_suggestion`) and a few nullable columns, in one migration. Pure words and rules in new modules under `src/lib/schedule/`; saving and per-mode effects in new modules under `src/lib/server/app/`; the Sheet log writer in a new module under `src/lib/server/sync/`, built on the outbox (`src/lib/server/sync/outbox.ts`) and its `same`, expected-value and replace rules. Every Sheet log cell comes from one function that works out a stack's cells from the records (`syncStack`), so a plan change, a report, an Undo and a read all go through the same guards. The volunteer's screens are pages under `src/routes/(public)/v/[token]/`, one POST per step. A person's stop on the line is derived (`stopOf`), never stored. Job keys open in one shared `JobDialog` with shallow routing and fall back to plain pages with a `from` return.

**Tech Stack:** SvelteKit 2 / Svelte 5 (runes), Drizzle on Postgres (Neon in production through `@neondatabase/serverless`, PGlite in tests), Vitest. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-05-sheets-at-sign-up-and-after-event-report-design.md`, with the red team rulings of 2026-12-05 rolled in. Section numbers and decision IDs below are the spec's. The Pipeline mockup is `docs/superpowers/mockups/2026-12-05-pipeline/s/proposed-pipeline.html`; where it and the spec differ, the spec wins (spec 12; Task 16 brings the mockup in line).

**Builds on:** `main` with the screen review merged (#27): the `answerer` guard in `src/lib/server/app/guard.ts`, `NeedKind` and the Updates groups in `src/lib/schedule/needs.ts` and `src/routes/(app)/updates/+page.server.ts`, the own link's several-spots form, the Today bands, the Menu and tag classes, "What happens next" on `src/routes/(public)/join/[slug]/+page.svelte`, and `safeBack` in `src/lib/server/safeBack.ts`. New files are named in plain text below because they do not exist yet; existing files are quoted.

## Global Constraints

- Body text 18 px or larger; controls 36 px or taller; Atkinson Hyperlegible. Every pressable thing is raised metal; status words and tags stay flat.
- One primary action per screen. Equal choices (the sheets answers, Did you go, Do you still have the blank sheets) are row keys with no primary. On the own link exactly one key is filled, in the order of G21.
- Colors only from `src/lib/styles/tokens.css`. No hex anywhere else in `src/`.
- Pages render on the server. Every form works without JavaScript: each volunteer step is a POST that redirects to the next; each job key is a real link with `?from=` whose save returns through `safeBack`.
- No em dashes, no gendered pronouns, no emoji in interface text. A count is a field with the hint "A guess is fine."
- Modes: `canChange(mode)` (synced, moved) shows answer keys and the volunteer pages; `appEdits(mode)` (moved) shows keys that change runs, handoffs, receipts and the petition record; mirror shows "Change it in the workbook." and no keys. The volunteer pages 404 in mirror.
- A synced group's workbook gets only: With circulator on the booking's own Shifts row (W2), and the Sheet log cells of W3's table on a stack's own row, linked or claimed by its hidden ID (W4 to W8). Never ID, Status, Signatures counted, Signatures verified or Notes; never a Shifts Status for a no-show; never a new row, tab or column; never a cell Dennis typed. Every write expects the cell as the app last knew it (W7).
- Migrations: every schema change is generated with `npm run db:generate` (never hand-written) and is additive: new tables, new nullable or defaulted columns, and dropping a NOT NULL (only `sheet_run.runner`). Enum-like columns are `text` with a TypeScript enum, so a new value needs no migration. Nothing is renamed or dropped. One migration, in Task 1.
- No sending. The app writes messages; a person sends them. Never log a cell value, a URL with credentials, or `sheet_write.about`.
- Every group table query goes through `forOrg`. New tables carry `org_id`. Every save is `insertTracked` or `updateTracked` inside `inGroup`, with a history line and Undo.
- Real volunteer data never enters the repo. Tests use made-up rows and names (Rowan Example, Avery Sample, Finley Mock, Alex Sample, Dana Organizer, Casey Placeholder, Morgan Fixture).
- Work on a `claude/*` branch. Commit per task. No model identifier in any commit or file.
- `npm test && npm run check && npm run build` pass at the end of every task. A single test file runs with `npx vitest run <file>`.

## Review Focus

1. **Synced writes never go over Dennis, and never double count.** A number Dennis typed in With circulator, or any Sheet log cell he retyped, is never written; a date the app wrote and reads back as a serial is still the app's (W7); planned columns freeze at their "on" date; Signatures reported is skipped whenever W2 skips (W10). Tests in Tasks 4, 4b, 4c.
2. **A Sheet log row that stops being the stack's person's is never written.** Dennis sorts the visible columns or types Morgan into Rowan's row: the next read drops the link, Updates says "Rowan's stack on the Sheet log changed. The app stopped writing to it.", and nothing goes out until "Link again" (W5). Tests in Tasks 4b, 4c, 12h.
3. **A volunteer's word is never a handoff or a receipt (P1).** No volunteer step inserts a `handoff` row, sets `retriever`, or moves a count to In field hands; a runner's Done keeps the person at stop 6 "with Alex" (C1, C2). Tests in Tasks 9, 9a, 12.
4. **Least exposure on the volunteer's pages.** Only their own address, count and the group's drop spots; an open run shows the street and part of town, never another volunteer's name (C4); the sign-up page accepts a drop-off address only for a new person (S18); the synced fallback never asks about sheets (S1). Tests in Tasks 6, 6a, 12a.
5. **Nobody with signatures out leaves the line.** A shift 40 days old whose signatures are not back is still at stop 5 or 6; any receipt in the app or the workbook ends it (S12, S13). Tests in Tasks 2a, 13.

---

## Phase A: Records, rules and the workbook writer

### Task 1: Tables, columns, history and the migration

**Files:**
- Modify: `src/lib/server/db/schema.ts`, `src/lib/server/app/history.ts` (`TRACKED`, `DATE_COLUMNS`)
- Create: the migration under `drizzle/`, by `npm run db:generate` (0018)
- Test: `tests/db/scoping.test.ts`, `tests/app/book.test.ts` (Undo of a tracked plan)

**Interfaces:**
- Produces: `sheet_plan`, `shift_report`, `sheet_stack`, `run_suggestion` exactly as spec section 11, each with `own()` columns. Unique indexes `sheet_plan_org_booking_idx` and `shift_report_org_booking_idx` on `(org_id, booking_key)`; `sheet_stack_org_log_idx` unique on `(org_id, sheet_log_id)` where `sheet_log_id` is not null.
- Produces: `sheet_stack.unlinked_at` (timestamp, nullable): set when the link is dropped or released (W5); the stack claims nothing while it is set, until "Link again". A plan-level addition the spec implies ("nothing new is claimed for that stack until the organizer presses it").
- Produces: `sheet_log_open` (`own()`, `sheet_id` text not null, `row` integer not null, unique `(org_id, sheet_id)`).
- Produces: `org.drop_spots` (`jsonb`, `$type<DropSpot[]>()`, not null, default `[]`), `org.print_own` (boolean, not null, default false), `org.sync_since` (timestamp, nullable: when sync was last turned on, 5.7).
- Produces: `sheet_run.runner` nullable; `sheet_run.taken` (integer), `sheet_run.flag` (text: `cancelled`, `moved:<date>`, `not_come`, `replaced`).
- Produces: `handoff.runner_key` (text, nullable, C3).
- Produces: `change.sheet_log_kept` (boolean, not null, default false): set on an Undo line whose reverse Sheet log writes the guards refused (W11).
- Produces: exported types `DropSpot = { name: string; taker: string | null }` (taker is a member's email), `SheetHas = 'have' | 'print' | 'pickup' | 'dropoff' | 'unsure'`, `ReturnHow = 'pickup' | 'dropoff' | 'handover' | 'later'`, `ReportReturn = 'pickup' | 'dropoff' | 'handover' | 'keep' | 'none' | 'unsure'`, `GiverKind = 'runner' | 'spot' | 'member' | 'own'`, `RunFlag`.
- Produces: `TRACKED` gains `sheet_plan`, `shift_report`, `sheet_stack`, `run_suggestion` (each keyed by `id`); `DATE_COLUMNS` gains `assigned_at`, `opened_at`, `closed_at`, `started_at`, `finished_at`, `unlinked_at`.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/db/scoping.test.ts
test('sheet_plan, shift_report, sheet_stack, sheet_log_open and run_suggestion carry org_id', …);
// forOrg(db, a).insert(each, {...}) then forOrg(db, b).select(each) → []
test('one sheet_plan and one shift_report per booking in a group', …); // second insert, same org and booking_key, rejects; another org is fine
test('two stacks in a group cannot hold one Sheet log ID; null is fine twice', …);
test('a run can exist with no runner', …); // sheet_run with runner null inserts
test('a new group has no drop spots, printing off, and no sync_since', …);
// tests/app/book.test.ts
test('a sheet plan saved with insertTracked is undone by its history line', …); // undo → row gone
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/db/scoping.test.ts tests/app/book.test.ts` → FAIL (no such table).

- [ ] **Step 3: Implement.** Tables after `sheet_run`, org columns after `contact_email`. Run `npm run db:generate`; read the SQL; it holds only `CREATE TABLE`, `CREATE UNIQUE INDEX`, `ALTER TABLE ... ADD COLUMN` and one `ALTER COLUMN runner DROP NOT NULL`.

- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.

- [ ] **Step 5: Commit.** `git add -A && git commit -m "Sheet plans, reports, stacks, open Sheet log rows and run suggestions: tables and columns"`

### Task 2: Sheet and report words (pure)

**Files:**
- Create: src/lib/schedule/sheets.ts, tests/schedule/sheets.test.ts

**Interfaces:**
- Consumes: `shortDateWords`, weekday words from `src/lib/schedule/dates.ts`; types from Task 1.
- Produces: `type PlanLike = { has: SheetHas | null; sheets: number | null; deliver_to: string | null; want_by: string | null; pickup_at: string | null; return_how: ReturnHow | null; return_where: string | null }`.
- Produces: `sheetLine(plan: PlanLike | null, today: string): string` (5.6): "Has sheets, about 20"; "Prints their own, about 15"; "Will pick up 30 sheets, office front desk, Friday after 5"; "Needs a drop-off, 40 sheets, 12 Sample St NE, by Thursday" (the day from `want_by`); "No answer yet".
- Produces: `returnLine(how: ReturnHow | ReportReturn | null, where: string | null): string | null`: "After: pick up from 12 Sample St NE"; "After: drops them at the office front desk"; "After: hands them to the organizer at the shift"; "After: decides after the shift"; null for null.
- Produces: `returnDefault(plan: Pick<PlanLike, 'has' | 'deliver_to' | 'pickup_at'>, homeAddress: string | null): { how: ReturnHow; where: string | null }` (P3).
- Produces: `type Tone = 'ready' | 'set' | 'ask' | 'act'` (success, azurite, limonite, danger) and `sheetTag(i: { plan: PlanLike | null; assigned: boolean; delivered: boolean; setupOnFile: boolean | null; hasAddress: boolean; shiftDate: string; today: string }): { words: string; tone: Tone }`, the table in 8.1: "Prints their own" and "Sheets delivered" ready; "Says they have sheets" ask; "Will pick up", "Needs a drop-off" set; "No sheets assigned", "No return plan" ask; "Setup form not on file", "No address", "Shift soon, no sheets" act.
- Produces: `sheetsGaps(i: { sheets: number | null; deliverTo: string | null; phone: string | null; email: string | null; setupOnFile: boolean | null; synced: boolean }): string[]` (S2): "No sheet count.", "No address to deliver to.", "No phone or email.", "Setup form not on file.".
- Produces: `reportNext(r: { went: 'yes' | 'no' | null; signatures: number | null; return_how: ReportReturn | null; finished: boolean } | null, holdsSheets: boolean, petitionOn: boolean): 'went' | 'count' | 'place' | 'back' | 'blank' | 'thanks'` (6.2 order; `blank` is "Do you still have the blank sheets?").
- Produces: `wayBackWords(how: ReportReturn, first: string): string` for R5's first "What happens next" line (6.2 wording per way back).
- Produces: `whatHappensNext(has: SheetHas | null): string` (5.6, Task 12's words).

- [ ] **Step 1: Write the failing tests**

```ts
test('sheetLine words every answer', …); // five cases; 'have' with null sheets → "Has sheets"
test('a drop-off line names the day wanted', …); // want_by Thursday → "…, by Thursday"
test('the return default follows how the sheets came', …);
// dropoff at "12 Sample St NE" → { how: 'pickup', where: '12 Sample St NE' }
// pickup at "Office front desk" → { how: 'dropoff', where: 'Office front desk' }; pickup, no spot → { how: 'dropoff', where: null }
// have, home "40 Example Rd NE" → pickup there; have, home null → { how: 'later', where: null }; unsure → later
test('a tag turns red three days before the shift with no giver', …);
// plan null, shiftDate today+3 → { 'Shift soon, no sheets', 'act' }; today+4 → { 'No sheets assigned', 'ask' }
test('Setup form not on file and No address are red', …);
test('Says they have sheets is limonite until assigned', …);
test('the gaps name what Lea needs on record, in order', …); // all null, synced → four sentences; moved ignores setupOnFile
test('report steps: count and back are skipped with the petition off', …);
test('got none and holding sheets goes to the blank sheets question', …); // signatures 0, holdsSheets → 'blank'
test('what happens next is worded from the sign-up answer', …); // the five lines of 5.6
test('no word in sheets.ts carries an em dash', …); // read the source; no U+2014
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/schedule/sheets.test.ts` → FAIL.
- [ ] **Step 3: Implement** with no database import.
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Sheet and report words: the line, the way back, the tag, the gaps"`

### Task 2a: Custody rules (pure)

**Files:**
- Create: src/lib/schedule/custody.ts, tests/schedule/custody.test.ts

**Interfaces:**
- Produces: `LATE = { notCalledDays: 3, sheetsSoonDays: 3, noReportDays: 2, noTimeDays: 1, noCollectorDays: 1, returnOverdueDays: 1, reportOfferDays: 14, reportAskDays: 3, arrangeDays: 7, signupWindowDays: 30, STOP7_DAYS: 30 } as const` (Q8, Q13, Q29).
- Produces: `sheetsAssigned(i: { giverKind: GiverKind | null; assignedAt: Date | null; runPlanned: boolean; workbookGiver: string | null; sheetsOut: number }): boolean` (10.2 rule 2, S14): a run with a runner and a date, a giver named with `assigned_at`, a workbook giver, or sheets out on the record. Runner stock never counts in `sheetsOut` (C3; the caller passes the volunteer ledger only).
- Produces: `inHand(i: { sheetsOut: number; giverKind: GiverKind | null; assignedAt: Date | null; memberAtShift: boolean; shiftStarted: boolean }): boolean` (10.2 rule 2, S16).
- Produces: `returnPlanned(i: { how: ReportReturn | null; where: string | null; when: string | null; run: { runner: boolean; date: string | null } | null; spotTaker: string | null; collector: string | null; handoverToMember: boolean; workbookCollector: string | null }): { planned: boolean; gap: string | null }` (9.1, S7, S10). Gaps: "Said pickup, no time set", "Nobody to pick up yet", "No address", "Said drop-off, no time set", "Nobody to take them at <place>", "With <name>, nobody to collect yet", "Kept for <day>'s shift", "No way back yet".
- Produces: `reportIn(i: { finishedAt: Date | null; afterDone: boolean; attendance: string | null; withCirculator: number | null; receipt: boolean }): boolean` (S12).
- Produces: `signaturesBack(i: { retriever: string | null; inFieldHands: number | null; validated: number | null; pickedUpOn: string | null; keeperReceivedOn: string | null; keeperReceipt: boolean; nothingToBring: boolean }): boolean` (S13). A runner's Done is not an input.
- Produces: `reportLocked(i: same receipt inputs plus { runDone: boolean }): boolean` (R6).
- Produces: `signaturesOf(b: { signatures: number | null }, r: { signatures: number | null } | null): number | null` (R7: the booking's own cell, else the report's).

- [ ] **Step 1: Write the failing tests**

```ts
test('a workbook giver assigns the sheets in every mode that reads', …); // workbookGiver 'Alex Sample' → true
test('runner stock is not sheets out', …); // caller passes 0 from the volunteer ledger → false
test('a member at the shift puts sheets in hand only when the shift starts', …); // S16
test('a return is planned only when a named collector will take the sheets', …);
// pickup, address, when 'Sunday', no run → { planned: false, gap: 'Nobody to pick up yet' }; run with runner and date → planned
// pickup, no when → 'Said pickup, no time set'; pickup, no where → 'No address'
// dropoff 'Office front desk', when 'Thursday', spotTaker set → planned; no taker, no collector → 'Nobody to take them at Office front desk'
// handover to a member → planned (S7); a typed name 'Casey' → 'With Casey, nobody to collect yet'
// keep → not planned, gap "Kept for Tuesday's shift"; unsure or null → 'No way back yet'
// synced: workbookCollector 'Alex Sample' with a time → planned
test('a report is in from any record that shows it', …); // each of the five inputs alone → true
test('signatures are back on any receipt, never on a runner Done alone', …); // each receipt alone → true; all false → false
test('a report with nothing to bring back counts as back', …);
test('the report locks once custody moved', …); // retriever, in field hands, validated, picked up on, keeper received on, a done run
test('the Petition figures read the report when the booking cell is blank', …); // signaturesOf({null}, {34}) → 34; ({30}, {34}) → 30
test('LATE holds the spec numbers', …); // LATE.STOP7_DAYS === 30, noReportDays === 2
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/schedule/custody.test.ts` → FAIL.
- [ ] **Step 3: Implement.** Pure; dates as ISO text.
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Custody rules: assigned, in hand, a planned return, a report in, signatures back"`

### Task 3: Settings, drop spots, Petition Keepers and printing your own

**Files:**
- Modify: `src/lib/server/app/settings.ts`, `src/routes/(app)/settings/+page.server.ts`, `src/routes/(app)/settings/+page.svelte`
- Test: `tests/routes/app.test.ts`

**Interfaces:**
- Produces: `saveSheetSettings(db, orgId, by, s: { spots: DropSpot[]; printOwn: boolean }): Promise<{ ok: true; change: string } | { ok: false; why: string }>`: up to 5 spots, names trimmed, blank rows dropped, each at most 120 characters; a taker not a member is refused ("Choose a member, or Nobody set."). History "Drop spots saved." with Undo.
- Produces: `spotKeeper(spot: DropSpot, members: { email: string; name: string | null }[]): { name: string } | null`: the keeper's display name (`memberName`), null for "Nobody set" or a taker who is no longer a member (8.6).
- Produces: Settings action `sheets`, guarded by `organizer` in every mode (the app's own). Section "Petition sheets" (petition on only): "Where volunteers can drop signed sheets" (up to 5 rows of a place, a short note, and "Who takes sheets here" with the members and "Nobody set"), hint "For example: Office front desk, weekdays 9 to 5", switch "Volunteers may print their own sheets". A spot whose keeper left shows the amber tag "Nobody takes sheets here".

- [ ] **Step 1: Write the failing tests**

```ts
test('Settings saves up to five drop spots, each with its taker, and the print switch', …);
// six rows, one blank → 5; " Sample library  " → "Sample library"; taker not a member → 400 "Choose a member, or Nobody set."
test('a viewer cannot save drop spots', …); // 403
test('the Petition sheets section shows only with the petition on', …);
test('drop spots save in mirror and synced too', …); // 303, saved
test('a spot whose keeper is no longer a member reads Nobody takes sheets here', …); // remove the member → amber tag; spotKeeper → null
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/routes/app.test.ts -t "drop spot|print switch|Petition sheets section|Nobody takes"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Settings: drop spots with their Petition Keeper, and printing your own"`

### Task 4: The outbox's compare, expect and replace, and With circulator (W2, W7)

**Files:**
- Modify: `src/lib/server/sync/outbox.ts`
- Test: `tests/sync/outbox.test.ts`

**Interfaces:**
- Produces: `same(cell: unknown, written: string): boolean` exported unchanged.
- Produces: `knownCell(t: Db, orgId: string, tab: string, sheetId: string, header: string): Promise<string>`: the last good read's cell for that row, then each write that landed since that read began, oldest first (built like `identityOf`; held and given-up writes never count).
- Produces: `lastAppValue(t, orgId, tab, sheetId, header): Promise<string | null>`: the newest landed write's value for that cell, counting only writes created after `org.sync_since` (5.7); null when none.
- Produces: `replaceUntried(t, orgId, w: { tab: string; sheetId: string; cells: Cells; expect: Cells }): Promise<boolean>`: one conditional `update ... where written_at is null and held_at is null and given_up_at is null and next_try_at is null and tries = 0` on the newest pending write for that row whose cells cover the same headers; true when it replaced.
- Produces: `queueWrite` takes an optional `about: string` (kept in the database, shown on Problems, never logged).
- Produces: `queueOwnRow(t: Db, orgId: string, bookingKey: string, cells: { 'With circulator': string }): Promise<{ queued: string[]; skipped: { header: string; why: 'not-synced' | 'no-row-id' | 'typed-by-hand' | 'retrieved' }[] }>`: not synced → `not-synced`; no row ID (`rowIdOf`) → `no-row-id`; Retriever, In field hands or Validated filled → `retrieved`; `knownCell` non-blank and not `same` as `lastAppValue` → `typed-by-hand`; else `replaceUntried`, or one `update` on Shifts expecting the known value.

- [ ] **Step 1: Write the failing tests**

```ts
// with the synced made-up workbook of tests/app/book-synced.test.ts and tests/helpers/fakeSheets.ts
test('a count is queued on the booking\'s own row only', …); // one sheet_write: tab 'Shifts', Avery's ID, cells { 'With circulator': '34' }, expect 'With circulator': ''
test('a number Dennis typed is never written over', …); // read shows 30 → skipped typed-by-hand, no write
test('the app\'s own value read back is not typed by hand', …); // queue 34, drain, read 34, queue 36 → expect '34'
test('a date the app wrote reads back as a serial and is still the app\'s', …);
// lastAppValue '2026-12-10', read cell 46366 → same → a plan change queues a write (W7)
test('nothing is queued once Retriever, In field hands or Validated is filled', …); // each alone → 'retrieved'
test('three quick changes send one write', …); // '30', '32', '34' before a drain → 1 pending, cells '34'
test('a write a drain has taken is never replaced', …);
// drain paused mid-call (writer awaits a promise): queue '36' → a second write; the first lands as '34', the second as '36'
test('a write held or given up is not the app\'s last value', …);
test('turning sync on again forgets earlier written values', …); // sync_since after the write → lastAppValue null
test('a formula in With circulator is tried again, then listed as not written', …); // fake answers 'formula' 5 times → given_up_at, writeProblems kind 'not-written'
test('moved and mirror groups queue nothing', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/sync/outbox.test.ts` → FAIL.
- [ ] **Step 3: Implement.** Do not change `IDENTITY`, the drain's order or the writer.
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Outbox: compare, expect and replace as the app last knew the cell; With circulator on a booking's own row"`

### Task 4a: The reader keeps open Sheet log rows and lists copied IDs

**Files:**
- Modify: `src/lib/workbook/read.ts`, `src/lib/server/mirror/store.ts`
- Test: `tests/workbook/read.test.ts`, `tests/mirror/store.test.ts`

**Interfaces:**
- Produces: `ReadResult` (ok) gains `openSheetLogIds: { sheetId: string; row: number }[]`: Sheet log rows with an ID and every other read column blank (Status aside). They stay blank rows (not counted, not listed).
- Produces: `same-id-twice` listed on the Sheet log, as on Shifts and People; never a restamp (`restampIds` stays Shifts only; Q37).
- Produces: `applyRead` replaces the group's `sheet_log_open` rows with `openSheetLogIds`, leaving out IDs that appear twice.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/workbook/read.test.ts, made-up Sheet log with two ID-only rows
test('a Sheet log row with only an ID is listed as open, not as a stack', …); // openSheetLogIds length 2; sheetRequests unchanged; counts unchanged
test('a Sheet log ID on two rows is same-id-twice and never restamped', …);
// tests/mirror/store.test.ts
test('a good read replaces the open Sheet log rows', …); // second read with one open row → one sheet_log_open row
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/workbook/read.test.ts tests/mirror/store.test.ts` → FAIL.
- [ ] **Step 3: Implement.** The open rows come from the raw Sheet log grid with the located columns.
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Reader: open Sheet log rows, and copied Sheet log IDs listed"`

### Task 4b: The guarded Sheet log writer (W3 rules, W5, W6, W7)

**Files:**
- Create: src/lib/server/sync/sheetLog.ts, tests/sync/sheetLog.test.ts
- Modify: `src/lib/server/sync/outbox.ts` (drain releases a Sheet log link; Problems; parity skips)

**Interfaces:**
- Consumes: `knownCell`, `lastAppValue`, `replaceUntried`, `same`, `queueWrite` (Task 4); `sheet_log_open` (Task 4a).
- Produces: `SHEET_LOG_WRITES = ['Circulator', 'Sheets', 'Plan to deliver', 'Who delivers', 'Deliver to', 'Delivered on', 'Due back', 'Who picks up', 'Pick up at', 'Picked up on', 'Signatures reported', 'Reported on', 'Petition Keeper', 'Keeper received on'] as const`, `type SheetLogHeader`, `SHEET_LOG_ON = ['Delivered on', 'Picked up on', 'Keeper received on'] as const`, and `FREEZES: Record<SheetLogHeader, (typeof SHEET_LOG_ON)[number] | null>`: Plan to deliver, Who delivers, Deliver to → Delivered on; Due back, Who picks up, Pick up at, Signatures reported, Reported on → Picked up on; Petition Keeper → Keeper received on; the "on" columns, Circulator and Sheets → null.
- Produces: `queueSheetLog(t: Db, orgId: string, stackId: string, cells: Partial<Record<SheetLogHeader, string>>, opts?: { clear?: boolean }): Promise<{ sheetId: string | null; queued: SheetLogHeader[]; skipped: { header: SheetLogHeader | null; why: 'not-synced' | 'unlinked' | 'no-circulator' | 'no-open-row' | 'typed-by-hand' | 'frozen' | 'on-filled' }[] }>`. In the caller's transaction:
  - not synced → `not-synced`; `unlinked_at` set → `unlinked`, nothing queued;
  - no `sheet_log_id`: link first (the person's newest mirrored `sheet_request` whose `sheet_id` is set, with no `:back` handoff, held by no other stack); else claim the lowest `sheet_log_open` row held by no stack, only when `cells` has Circulator and Sheets (else `no-circulator`); none open → `no-open-row`, nothing queued (W6);
  - per header: its "on" column known non-blank → `frozen`; known non-blank and not `same` as `lastAppValue` → `typed-by-hand`; known already `same` as the value → nothing; with `clear`, Circulator and Sheets are never blanked once any "on" column is filled (`on-filled`), and only cells still holding the app's last value are blanked;
  - every write expects Circulator as the stack person's name (blank on a claim), Delivered on, Picked up on and Keeper received on as known, and each written cell as known; one write per row per change through `replaceUntried`, else `queueWrite` (tab `Sheet log`, record key `stack:<id>`, `about` "Rowan's stack, 40 sheets");
  - after a clear, a row that holds nothing the app did not write gets its link cleared.
- Produces: `releaseLink(t, orgId, sheetId: string, at: Date): Promise<void>`: the stack holding that ID loses `sheet_log_id` and gets `unlinked_at`.
- Produces: in `drainLeased`, a Sheet log write answered `changed`, `duplicate` or `no-row`, or given up, is held or given up as now (`no-row` is held, not retried) and calls `releaseLink`.
- Produces: `writeProblems` adds kind `no-row-left` with `WRITE_PROBLEM_WORDS['no-row-left'] = 'Add Sheet log rows with IDs (no open row left)'`, one per stack waiting for a row (`stacksWaitingForRow(db, orgId)`: synced, not closed, not unlinked, no `sheet_log_id`, a plan with a giver other than `own`).
- Produces: parity skips a Sheet log row whose last app write was a clear, and any Sheet log cell whose read value is non-blank and differs from the app's (that cell is an "other words" item, Task 4c).

- [ ] **Step 1: Write the failing tests**

```ts
// a made-up synced workbook whose Sheet log has Morgan's open stack (row 3) and two ID-only rows
test('a new stack links the person\'s open Sheet log row before claiming one', …); // Morgan's stack → sheet_log_id = row 3's ID; no claim
test('with no open stack row, the lowest open row is claimed with Circulator and Sheets together', …);
// cells Circulator 'Rowan Example', Sheets '40', Who delivers 'Alex Sample' → one update, expect Circulator ''
test('a claim without Circulator is refused', …); // skipped no-circulator, sheet_log_id null
test('a second stack never takes a row another stack holds', …);
test('no open row left: nothing is appended and Problems says so', …);
// zero sheet_write with kind 'append'; writeProblems has words 'Add Sheet log rows with IDs (no open row left)'
test('each write expects the person\'s Circulator and the three on columns as last read', …);
test('a cell Dennis typed is never written over', …); // read Who delivers 'Casey Mock' → typed-by-hand, no write
test('planned columns freeze at their on date', …); // Delivered on read → Who delivers 'frozen'; Picked up on → Signatures reported 'frozen'
test('a clear blanks only the app\'s values and never Circulator or Sheets once delivered', …);
test('a clear that leaves the row empty frees it', …); // sheet_log_id null; row is open again after the next read
test('a held, given up or no-row Sheet log write releases the link', …); // fake answers 'no-row' → held_at, stack.sheet_log_id null, unlinked_at set
test('an unlinked stack claims nothing until linked again', …);
test('a pending untried write for the row is replaced, a taken one is not', …);
test('ID, Status, Signatures counted, Signatures verified and Notes are refused', …); // type error; a runtime call with them throws
test('parity skips a cleared row and a cell Dennis retyped', …);
test('moved and mirror groups queue nothing', …);
test('no cell value is logged', …); // spy console; no made-up name appears
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/sync/sheetLog.test.ts tests/sync/outbox.test.ts` → FAIL.
- [ ] **Step 3: Implement** with `forOrg` on every query.
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Sync: the guarded Sheet log writer, linked before claimed, never appended, never over Dennis"`

### Task 4c: A stack's cells from the records, the link check, and the workbook's giver (W4, W5, W8, W9, W10, S14)

**Files:**
- Modify: src/lib/server/sync/sheetLog.ts (Task 4b), `src/lib/server/mirror/run.ts` (after a good synced read), `src/lib/server/mirror/store.ts` (the link check in the read's transaction)
- Test: tests/sync/sheetLog.test.ts, `tests/mirror/run.test.ts`

**Interfaces:**
- Produces: `stackCells(s: StackFacts): Partial<Record<SheetLogHeader, string>> | null` (pure), the W3 table in W8's words. `StackFacts` holds the person's name, the stack's sheets, its plans (has, giver kind and display name, giver day, deliver_to, pickup place, collector display name, collect_on, return how and where, keeper display name), its reports (booking key, shift date, signatures, report date, `w2Skipped`), and the known Delivered on. Null when every plan's giver is `own` (W9). Rules: Who delivers "Volunteer picks up" with the place in Deliver to for a pickup, else the giver's name; Who picks up "Volunteer drops off" with the place in Pick up at for a drop-off, else the collector's name; Petition Keeper only for a drop spot, the keeper's display name, never an email; Due back only from `collect_on`; Signatures reported the sum of reports on shifts dated on or after Delivered on, leaving out `w2Skipped`, and Reported on the latest report's date.
- Produces: `syncStack(t: Db, orgId: string, stackId: string): Promise<Awaited<ReturnType<typeof queueSheetLog>> | null>`: reads the facts, `stackCells`, then `queueSheetLog` with cells no longer planned sent as blanks through `clear` (so an Undo or a changed plan writes the earlier value or a blank, W11).
- Produces: `checkStackLinks(t: Db, orgId: string, at: Date): Promise<string[]>`: in a good synced read's transaction; each linked stack whose row is gone or whose `sheet_request.person_key` is not the stack's person gets `releaseLink`; returns the stack ids (Updates `stack-changed`, Task 12h).
- Produces: `syncWaitingStacks(db: Db, orgId: string): Promise<number>`: after a good synced read, `syncStack` for each stack waiting for a row, so writes go out once Dom stamps more rows.
- Produces: `sheetLogDiffers(db, orgId): Promise<{ stackId: string; personKey: string; header: SheetLogHeader; app: string; workbook: string }[]>` for "The Sheet log has other words for Rowan's stack: Who delivers reads Morgan, the app planned Alex." and the person page's "the app planned Alex".
- Produces: `workbookGivers(db, orgId): Promise<Map<string /* booking key */, string>>` (S14): Who delivers on the person's open stack row, else the booking's `deliverer`; a cell still holding the app's last value for a stack with no assigned plan is left out (W11). `workbookCollectors(db, orgId): Promise<Map<string /* person key */, string>>`: Who picks up on the open stack row.

- [ ] **Step 1: Write the failing tests**

```ts
test('stack cells are written in the workbook\'s own words', …);
// pickup from 'Office front desk' → { 'Who delivers': 'Volunteer picks up', 'Deliver to': 'Office front desk' }
// drop-off return at a spot with keeper dana@… named Dana Organizer → { 'Who picks up': 'Volunteer drops off', 'Pick up at': 'Office front desk', 'Petition Keeper': 'Dana Organizer' }
test('Due back is written only from a pickup day the organizer chose', …); // collect_on null → no Due back key
test('a stack of own sheets writes nothing', …); // all plans own → null
test('Signatures reported sums the stack\'s reports since Delivered on, and skips what W2 skipped', …); // 34 + 20, one w2Skipped 12 → '54'
test('changing the plan rewrites the app\'s cells; dropping it blanks them', …); // through syncStack
test('a read that finds another Circulator on the linked row drops the link', …); // Dennis typed Morgan into Rowan's row → unlinked; no write queued after
test('a read that no longer finds the linked row drops the link', …);
test('a waiting stack claims a row once a read finds one', …);
test('the workbook giver: Who delivers on the open stack, else Deliverer', …);
test('a Who delivers still holding the app\'s value for an unassigned plan is not a giver', …); // W11
test('other words: Dennis\'s value is listed with the app\'s', …); // { header: 'Who delivers', app: 'Alex Sample', workbook: 'Morgan Fixture' }
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/sync/sheetLog.test.ts tests/mirror/run.test.ts` → FAIL.
- [ ] **Step 3: Implement.** `checkStackLinks` runs inside `store` after `reapplyPending` for a synced group; `syncWaitingStacks` runs in `afterSyncedRead`. Log counts only.
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Sync: a stack's Sheet log cells from the records, the link check, and the workbook's giver"`

---

## Phase B: Sheets at sign-up

### Task 5: Saving a sheets plan, and its stack

**Files:**
- Create: src/lib/server/app/sheetPlan.ts, tests/app/sheetPlan.test.ts
- Modify: `src/lib/server/app/petition.ts` (`petitionState` and `petitionNeedsFrom` accept a run with no runner: "No runner yet")
- Test: `tests/app/petition.test.ts`

**Interfaces:**
- Consumes: `returnDefault`, `sheetLine`, `returnLine` (Task 2); `syncStack` (Task 4c).
- Produces: `saveSheetPlan(db, orgId, by: string, bookingKeys: string[], a: { has: SheetHas; sheets: number | null; deliverTo: string | null; wantBy: string | null; pickupAt: string | null }): Promise<{ ok: true; words: string; change: string } | { ok: false; why: string }>`. One `sheet_plan` per booking (insert or replace, `answered_at` now, `answered_by` `by`), the return default when the plan has none, and one stack for the answer: the person's open stack (no `closed_at`, not picked up) when there is one, else a new `sheet_stack` with the count. Refuses `dropoff` with a blank `deliverTo` ("We need an address to bring them to."), `print` when `org.print_own` is false, a booking that holds no spot or is not this group's, and mirror. In moved, `pickup` and `dropoff` reuse the person's undelivered `sheet_request` (any key) or add `app:plan:<person key>` (sheets needed, deliver to, who delivers "Volunteer picks up" for pickup), and `dropoff` adds an open delivery `sheet_run` (runner null, date `wantBy`, C4) when the person has no open one. In synced the answer writes nothing (a stack takes a row when a giver is named, Task 5b).
- Produces: `saveReturn(db, orgId, by, bookingKeys, r: { how: ReturnHow; where: string | null })`: refuses `pickup` with no where and no address on People ("We need an address to come to.").
- Produces: `plansFor(db, orgId, personKey): Promise<SheetPlanRow[]>`, `planFor(db, orgId, bookingKey)`, `stackOf(db, orgId, bookingKey)`.
- Produces: `moveBookingKey(t: Db, orgId: string, from: string, to: string): Promise<void>`: moves `sheet_plan` and `shift_report` rows (used by Task 5a).

- [ ] **Step 1: Write the failing tests**

```ts
test('one answer saves a plan on each booking taken together, on one stack', …); // two keys → two plans, one sheet_stack, both stack_id equal
test('a new booking for someone with an open stack joins it', …);
test('a second answer replaces the first, with Undo', …);
test('a drop-off needs an address', …);
test('printing your own is refused unless the group allows it', …);
test('the return default is filled in from how the sheets come', …);
test('the day wanted defaults to the shift day', …); // wantBy null → want_by = shift date
test('moved: a drop-off joins the waiting list once and makes one open delivery run', …);
// two bookings → one sheet_request, one sheet_run runner null date = want_by; petitionState lists it as "No runner yet"
test('moved: an undelivered request from before the move is reused', …); // a 'sheetlog:S0007' request → no app:plan request
test('synced: the answer alone writes nothing to the workbook', …); // zero sheet_write
test('mirror refuses', …);
test('no handoff is written by a plan', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/sheetPlan.test.ts tests/app/petition.test.ts` → FAIL.
- [ ] **Step 3: Implement** inside `inGroup`; flush the outbox after commit as `placePerson` does (export `flush` from `src/lib/server/app/book.ts`).
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Sheet plans: save the answer and the way back on one stack, per mode"`

### Task 5a: Keys move with their booking

**Files:**
- Modify: `src/lib/server/mirror/store.ts` (`rekey`), `src/lib/server/app/book.ts` (`fillOpenRow`, Put me back)
- Test: `tests/mirror/store.test.ts`, `tests/app/book-synced.test.ts`, `tests/app/book.test.ts`

**Interfaces:**
- Consumes: `moveBookingKey` (Task 5).
- Produces: `rekey` and the re-key inside `fillOpenRow` call `moveBookingKey`, so a plan and a report follow their booking. Put me back that makes a new booking key moves the old booking's plan, stack link with it, to the new key; it never copies one (11).

- [ ] **Step 1: Write the failing tests**

```ts
test('a booking re-keyed by a read keeps its plan and its report', …); // booking:<p>|<s> → row:<ID>; planFor(row:<ID>) found
test('a refilled row\'s old booking takes its plan with it', …);
test('Put me back moves the plan and its stack to the new booking, never a copy', …); // one plan, new key, same stack_id
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/mirror/store.test.ts tests/app/book-synced.test.ts tests/app/book.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Plans and reports move with their booking's key"`

### Task 5b: Naming who gets the sheets to the volunteer (G8)

**Files:**
- Modify: src/lib/server/app/sheetPlan.ts (Task 5), `src/lib/server/app/petition.ts` (`planRun` fills an open run; `logHandoff` for "Yes, Avery has 20")
- Test: tests/app/sheetPlan.test.ts, `tests/app/petition.test.ts`

**Interfaces:**
- Produces: `markAssigned(db, orgId, by, bookingKey, giver: { kind: GiverKind; who: string | null; day: string | null }): Promise<{ ok: true; words: string; change: string } | { ok: false; why: string }>`: sets `assigned_at`, `assigned_by`, `giver_kind`, `giver`, `giver_day` on every plan of the stack; refuses a missing giver ("Choose who gets Jules the sheets."), a runner key of someone not marked `can_run_sheets`, and mirror. History "Sample Tenants Union hands Jules the sheets." Synced: `syncStack` (a runner key names Who delivers with no run, F9); `own` never makes a row (W9).
- Produces: `confirmOwn(db, orgId, by, personKey, count: number)`: "Yes, Avery has 20" and "Yes, Quinn prints their own". Moved: one Blank sheets delivered handoff (other "Already had them", the count), with Undo. Synced: `markAssigned` with `own`, app only.
- Produces: `planRun` takes `runId?: string`: with the person's open run, fills its runner, runner key and date instead of adding a run; the plans of that person's stack get giver `runner`.

- [ ] **Step 1: Write the failing tests**

```ts
test('every key to stop 3 names a giver', …); // markAssigned with who null → refused
test('synced: naming a drop spot starts the stack on the Sheet log', …);
// spot 'Sample Tenants Union', day 2026-12-10 → Sheet log write: Circulator, Sheets '40', Plan to deliver '2026-12-10', Who delivers 'Sample Tenants Union', Deliver to
test('synced: a runner\'s person key is a giver with no run', …); // Who delivers 'Alex Sample'; zero sheet_run
test('synced: Sheets are ready for Jules writes Volunteer picks up and the place', …);
test('synced: Yes, Quinn prints their own sets the giver own and writes nothing', …);
test('moved: Yes, Avery has 20 writes one Blank sheets delivered handoff, with Undo', …);
test('moved: planning the drop-off fills the open run', …); // one sheet_run, runner 'Alex Sample'; plans giver_kind 'runner'
test('Undo of naming the giver clears it', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/sheetPlan.test.ts tests/app/petition.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Naming the giver: a runner, a drop spot, a member, or their own sheets"`

### Task 6: The volunteer's sheets screens

**Files:**
- Create: src/routes/(public)/v/[token]/sheets/+page.server.ts and +page.svelte
- Modify: `src/routes/(public)/v/[token]/+page.server.ts` (the `take` redirect; each shift's line), `src/routes/(public)/v/[token]/+page.svelte`
- Test: `tests/routes/personLinks.test.ts`

**Interfaces:**
- Consumes: `saveSheetPlan`, `saveReturn`, `plansFor` (Task 5); `sheetLine`, `returnLine`, `returnDefault` (Task 2).
- Produces: `/v/<token>/sheets?booking=<k>&booking=<k>&step=has|details|back`. The load checks each booking is this person's and holds a spot, else 404 "That shift is not yours."; petition off or mirror → 404. Actions `has`, `details`, `back`, each a POST redirecting to the next step; `back` and "Skip this" redirect to `/v/<token>?done=<words>` with "Thank you. Sheets: …" from `sheetLine` and `returnLine`. Words exactly as spec 5.2 (S1, S2 variants, S3, the several-spots wording, "Our record says you have 10 sheets.").
- Produces: after a successful `take` with the petition on, a 303 to the sheets screen for the bookings just made.
- Produces: each shift on "Your shifts" shows `sheetLine` and a row key "Change", or "Tell us about sheets" with no plan.

- [ ] **Step 1: Write the failing tests**

```ts
test('taking spots with the petition on goes to the sheets question', …); // 303 /v/<t>/sheets?booking=…
test('the question offers the answers, printing only when allowed', …);
test('the answers are row keys and the screen has no primary', …);
test('a volunteer with sheets on record sees the count first', …);
test('a drop-off prefills the address on People and requires one', …); // 400 "We need an address to bring them to."
test('By when is filled with the shift day', …);
test('the way back is preselected from the answer', …); // dropoff → "Pick them up from me at 12 Sample St NE" checked
test('Skip this saves the answer without a way back', …);
test('after Save the own link says what happens to the sheets', …);
test('another person\'s booking key is refused', …); // 404
test('synced: the screens work and write nothing to the workbook', …);
test('mirror: the sheets page is not found', …);
test('the page shows no other volunteer\'s name', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/routes/personLinks.test.ts` → FAIL.
- [ ] **Step 3: Implement.** Row keys are `Button variant="row"` submits with `name="has"`. Each step's title names the step. No sideways scroll at 390 px.
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Own link: ask about sheets after booking, with the way back filled in"`

### Task 6a: The sign-up page and the synced fallback

**Files:**
- Modify: `src/routes/(public)/join/[slug]/+page.server.ts`, `src/routes/(public)/join/[slug]/+page.svelte`
- Test: `tests/routes/join.test.ts`

**Interfaces:**
- Produces: on `/join/<slug>` (moved, petition on), the optional fieldset "Petition sheets (if you picked a spot)" with the four answers (printing only when allowed) and, under "Please drop some off", the address field; one answer saved for every spot picked by `saveSheetPlan`. A person matched by email or phone is never offered the address field, and a posted address from a matched person is dropped; the drop-off line reads "Your organizer will confirm where to bring them." (S18).
- Produces: "What happens next" step about sheets from `whatHappensNext` (5.6).
- Produces: the synced fallback's booked page adds "Your organizer will ask about petition sheets when they check the booking." and never shows the question (S1).

- [ ] **Step 1: Write the failing tests**

```ts
test('the moved sign-up saves one sheets answer for every spot picked', …);
test('a new person may give a drop-off address', …);
test('a person matched by email gives no address, and a posted one is dropped', …); // deliver_to null; "Your organizer will confirm where to bring them."
test('What happens next is worded from the answer', …); // dropoff → "Your organizer drops sheets at the address you gave before your first spot."
test('the synced fallback never asks about sheets', …); // booked page has the organizer line
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/routes/join.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Sign-up: the sheets question, an address only for a new person"`

### Task 7: Sheet tags, the reminder's line, and Refill

**Files:**
- Create: src/lib/components/SheetTag.svelte
- Modify: `src/lib/server/app/schedule.ts` (each person on a shift carries `sheet: { words; tone } | null` with the petition on), `src/routes/(app)/schedule/+page.svelte`, `src/lib/schedule/messages.ts`, `src/lib/server/app/outbox.ts`, `src/routes/(app)/refill/+page.server.ts`, `src/routes/(app)/refill/+page.svelte`
- Test: `tests/app/schedule.test.ts`, `tests/schedule/messages.test.ts`, `tests/app/refill.test.ts`

**Interfaces:**
- Consumes: `sheetTag`, `sheetLine` (Task 2); `sheetsAssigned` (Task 2a); `workbookGivers` (Task 4c).
- Produces: `SheetTag.svelte` props `{ words: string; tone: Tone }`, a flat `.tag` with the tone's wash and ink from tokens.
- Produces: `reminder()` takes `sheets?: string | null`, the line of spec 7 after the shift block, worded by `reminderSheetsLine(plan, run, link)`: "Bring your petition sheets and a pen."; "Bring the sheets you printed."; "Pick up your sheets: <spot and time, else your organizer will text you where>."; "Avery drops off 40 sheets at 12 Sample St NE on Thursday."; "We drop off sheets at 12 Sample St NE before your shift."; "Do you have petition sheets? Tell us here: <link>/sheets?booking=<key>"; mirror "Do you have petition sheets? Reply and tell us.". `placeReminder` gets no sheets line (H7).
- Produces: Refill's "on this shift" line shows each person's sheet tag after the status word (8.1).

- [ ] **Step 1: Write the failing tests**

```ts
test('the schedule day shows the sheet tag after the status word', …); // "Tentative" then "No sheets assigned"
test('no tag shows with the petition off', …);
test('a workbook giver makes the tag read as assigned', …);
test('the reminder says how sheets reach the volunteer', …);
test('with no answer the reminder asks, with the link only when there is one', …);
test('the place reminder carries no sheets line', …);
test('Refill shows each person\'s sheet tag on this shift', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/schedule.test.ts tests/schedule/messages.test.ts tests/app/refill.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Sheet tags on the schedule and Refill, and the reminder's sheets line"`

### Task 7a: The person page's Petition sheets panel

**Files:**
- Modify: `src/routes/(app)/people/[key]/+page.server.ts`, `src/routes/(app)/people/[key]/+page.svelte`
- Create: src/lib/components/SheetsForm.svelte, src/routes/(app)/people/[key]/sheets/+page.server.ts and +page.svelte (the same form as a job page, for the dialog and for "Answer for <first>")
- Test: `tests/routes/app.test.ts`

**Interfaces:**
- Consumes: `saveSheetPlan`, `markAssigned`, `confirmOwn` (Tasks 5, 5b); `sheetLogDiffers` (Task 4c).
- Produces: the panel of spec 8.2 (petition on): one line per shift ahead (shift, tag, return line, its key); "What <first> has" with sheets out and since when, and "Gave sheets with no address on file" in red; "Avery says about 20. The record shows 40 out since November 28." when they differ; in synced, the Sheet log's giver and collector when they differ, with "the app planned Alex"; a dropped link shows "The app stopped writing to Rowan's stack" and "Link again" (wired in Task 12h). The fold "Answer for <first>" holds `SheetsForm`.
- Produces: actions `sheets` and `assigned` guarded by `answerer`; `confirm-own` guarded by `answerer` (moved writes the handoff, synced sets the giver). History "Answered for Finley by <member>". `/people/<key>/sheets?booking=<k>&from=<path>` renders the same form; its save redirects to `safeBack(from, '/people/<key>')`.

- [ ] **Step 1: Write the failing tests**

```ts
test('the panel lists each shift ahead with its tag, return line and key', …);
test('Answer for Finley saves a plan with the member as author', …);
test('the job page saves and returns to where it came from', …); // from=/pipeline?stop=2 → 303 there; from=//evil → /people/<key>
test('mirror: the panel has no keys and says Change it in the workbook', …);
test('synced: the panel shows the Sheet log\'s giver and what the app planned', …); // "the app planned Alex"
test('moved: Yes, Avery has 20 is one press with Undo; A different number opens the handoff form prefilled', …); // href /petition/handoff?person=…&kind=dropped-off&sheets=20
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/routes/app.test.ts -t "panel|Answer for|job page"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Person page: the Petition sheets panel and Answer for"`

### Task 8: Who has sheets starts with sheets to arrange; the delivery gate; Updates

**Files:**
- Modify: `src/lib/server/app/petition.ts` (`petitionState` adds `toArrange`; `planRun` gate; `petitionNeedsFrom` drops `petition-deliver` for people with a booking), `src/routes/(app)/petition/sheets/+page.server.ts`, `src/routes/(app)/petition/sheets/+page.svelte`, `src/lib/server/app/needs.ts`, `src/lib/schedule/needs.ts`, `src/routes/(app)/updates/+page.server.ts`
- Create: src/routes/(app)/petition/giver/+page.server.ts and +page.svelte (the job page that names a giver: "Choose who hands Jules the sheets", synced "Sheets are assigned" and "Sheets are ready for Jules")
- Test: `tests/app/petition.test.ts`, `tests/schedule/needs.test.ts`, `tests/routes/app.test.ts`

**Interfaces:**
- Produces: `petitionState(...).toArrange`: bookings in the next `LATE.arrangeDays` days (pencilled included, S17) whose sheets are not assigned, soonest first, each `{ bookingKey; personKey; name; shift; tag; returnLine; gaps: string[]; late: boolean }` (late within `LATE.sheetsSoonDays`).
- Produces: `planRun` refuses a delivery whose `sheetsGaps` is not empty: `{ ok: false, why: 'Not yet: Rowan has no address on file. Add it, or ask Rowan.' }` (the first gap, named). `logHandoff` is never refused.
- Produces: the sections, above the holders: "Sheets to arrange (next 7 days) · <n>" with the 3-day late rows in red; the rest come in Task 12f. Runner stock never among holders (wired in Task 12a). Synced rows keep "Sheets are assigned" and "Sheets are ready for <first>" (posting to the giver page), and a row the app wrote shows "The app wrote this on the Sheet log: Rowan Example, Dec 7" (G24). Words to type only for Delivered on: "When the sheets reach Rowan, type Delivered on on Rowan's Sheet log row."
- Produces: `NeedKind` gains `'sheets'`, heading "Sheets to arrange (next 7 days)" after "Answers to record"; items `sheets-none:<booking>` ("Robin has no sheets assigned for Monday at the Mock Community Center.", keys "Ask Robin about sheets", "Answer for Robin"; red within 3 days) and `sheets-unlogged:<person>` ("Avery says they have about 20 sheets. None are on the record.", keys "Yes, Avery has 20", "See Avery's details"). `sheets-none` replaces `petition-deliver` for a person with a booking (G20); in synced, a waiting Sheet log request with Who delivers or Plan to deliver filled counts as planned for `petition-deliver`.
- Produces: `/petition/giver?booking=<k>&from=<path>`: a choice of runners (synced), drop spots and members, and a day; posts to `markAssigned`; redirects to `safeBack(from, '/petition/sheets')`.

- [ ] **Step 1: Write the failing tests**

```ts
test('sheets to arrange lists the next 7 days, pencilled included, soonest first, red within 3', …);
test('planning a delivery with no address is refused and says what is missing', …);
test('logging a handoff with no address is saved and flagged on the person page', …);
test('a missing return plan does not block a delivery', …); // amber "No return plan yet"
test('sheets-none replaces petition-deliver for a person with a booking', …);
test('synced: a waiting Sheet log request with Who delivers filled is planned', …);
test('a Has sheets claim with none on record is an Updates item, never a handoff', …);
test('Updates and Who has sheets name the window alike', …); // both "Sheets to arrange (next 7 days)"
test('mirror: the page has no arrange keys', …);
test('synced: rows say what the app wrote on the Sheet log and offer Sheets are assigned', …);
test('moved: Plan the drop-off opens the plan form with the open run', …); // href includes run=<id>
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/petition.test.ts tests/schedule/needs.test.ts tests/routes/app.test.ts` → FAIL.
- [ ] **Step 3: Implement.** The holders and planned runs keep their markup below (spec 8.3).
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Who has sheets starts with sheets to arrange; no delivery without Lea's record"`

---

## Phase C: The report, and getting signatures back

### Task 9: Saving a report

**Files:**
- Create: src/lib/server/app/report.ts, tests/app/report.test.ts
- Modify: `src/lib/server/app/petition.ts` (the Petition figures read `signaturesOf`, R7)
- Test: `tests/app/petition.test.ts`

**Interfaces:**
- Consumes: `queueOwnRow` (Task 4), `syncStack` (Task 4c), `reportLocked`, `signaturesOf` (Task 2a).
- Produces: `reportDue(db, group, personKey, now): Promise<{ bookingKey; shift: PublicShift; started: boolean }[]>`: this person's bookings that held a spot, from the shift's end until `LATE.reportOfferDays` after, with no finished report, oldest first (the offer only, S12).
- Produces: `saveReport(db, orgId, by, bookingKey, step: 'went' | 'count' | 'none' | 'place' | 'places', values): Promise<{ ok: true; next: ReturnType<typeof reportNext> } | { ok: false; why: string }>`. `went` makes the row (`started_at`) and sets `booking.attendance`. `count` sets `signatures` and `sheets` (R3); moved sets `booking.signatures` and `booking.with_circulator`; synced keeps the count on `shift_report` (R7) and calls `queueOwnRow` (W2), records `w2Skipped` on a `typed-by-hand` or `retrieved` skip (W10), then `syncStack`. `none` saves 0 ("I got none"). Reaching the end sets `finished_at` and `booking.after_done` (R2) and writes the one history line "Finley reported 34 signatures from Sample Farmers Market." with `by` `volunteer:<key>` (G9; a step writes no line of its own). Refuses every step once `reportLocked` ("Picked up on Sunday. Thank you."), and mirror.
- Produces: `holdsSheets(db, orgId, personKey): Promise<boolean>`.

- [ ] **Step 1: Write the failing tests**

```ts
test('the first answer makes the report and the attendance', …); // went no → 'no-show', no write
test('a count reaches the tally at once in a moved group', …); // with_circulator 34; homeNumbers total +34; stillOut lists it
test('the sheet count is saved beside the signatures', …); // sheets 6
test('synced: the count is queued for With circulator and kept on the report', …);
test('synced: after a read the Petition figures still count Finley\'s 34', …); // booking.signatures null after read; petitionState collected includes 34
test('synced: Dennis\'s typed count wins and Signatures reported is skipped too', …); // W2 skip → no Sheet log Signatures reported
test('synced: no Status is written for a no-show', …);
test('a finished report writes one history line', …); // three steps → one change row by volunteer:<key>
test('reaching the end marks the after-record done', …);
test('the report locks once custody moved', …); // retriever set → every step refused with the words
test('no volunteer step writes a handoff, a Retriever or In field hands', …);
test('reportDue offers ended shifts for 14 days, oldest first', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/report.test.ts tests/app/petition.test.ts` → FAIL.
- [ ] **Step 3: Implement** inside `inGroup`.
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Reports: went, the counts and the place, saved step by step"`

### Task 9a: The way back in a report

**Files:**
- Modify: src/lib/server/app/report.ts (Task 9)
- Test: tests/app/report.test.ts

**Interfaces:**
- Produces: `saveWayBack(db, orgId, by, bookingKey, w: { how: ReportReturn; where: string | null; when: string | null; whoKey: string | null; laterBooking: string | null })`. `pickup` with no where and no People address → "We need an address to come to."; `handover` with a `whoKey` that is a member id counts for S7 (R5), a typed name stays in `return_where`; `keep` needs a later booking of the person's (R4) and stores its key in `return_where`. Moved: a pickup way back adds an open pickup `sheet_run` (runner null, C4). Synced: when the return is planned at the report itself (a drop spot with a keeper, a member handover, S7, C6), `syncStack` writes Who picks up and the rest with no press.
- Produces: `saveBlank(db, orgId, by, bookingKey, a: 'keep' | 'give-back' | 'none', w?: WayBack)` (C5): `keep` leaves the sheets out on the record; `give-back` makes a blank-sheets return (return_how from the way-back rows); `none` against a record of sheets out marks a mismatch for `blank-mismatch`.

- [ ] **Step 1: Write the failing tests**

```ts
test('a pickup way back needs an address', …);
test('a member chosen from the list is a collector at once; a typed name is not', …); // returnPlanned true / false
test('keep for a later shift needs a later booking', …);
test('moved: a pickup way back makes one open pickup run', …);
test('synced: a drop spot with a keeper writes the collector cells with no press', …); // Who picks up 'Volunteer drops off', Petition Keeper 'Dana Organizer'
test('got none and giving the blank sheets back makes a blank return', …);
test('says none while the record shows 40 out raises the mismatch', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/report.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Reports: the way back, kept sheets, a member's handover, blank sheets back"`

### Task 10: The volunteer's report screens

**Files:**
- Create: src/routes/(public)/v/[token]/report/+page.server.ts and +page.svelte
- Modify: `src/routes/(public)/v/[token]/+page.server.ts`, `src/routes/(public)/v/[token]/+page.svelte`
- Test: `tests/routes/personLinks.test.ts`

**Interfaces:**
- Produces: `/v/<token>/report?booking=<k>&step=went|count|place|back|blank|thanks`, the words of spec 6.2 exactly, each screen under the quiet label "Your signature collection report" (N1). Actions `went`, `count`, `none`, `place`, `back`, `blank`, `places`, each a POST redirecting to `reportNext`. R4 rows: pickup (with "When is a good time? (a guess is fine)"), one per drop spot, "I'll hand them to <member> at the shift" per member, "I already gave them to someone", "Keep them for my shift on <day>" (only with a later booking), "Not sure yet"; preselected from the plan (P3; the sign-up "hand to the organizer" defaults to the member row). `thanks` shows the summary, "What happens next" (`wayBackWords`), Go again (up to 3: the same place first when `go_back` is yes or maybe, then the fit rule) with "Take this spot" row keys posting to the own link's `take`, the primary "Pick your next shift" (or "Your next shift" and "See your shifts" when one is ahead), and "Know a good place to petition?".
- Produces: on `/v/<token>`, while `reportDue` is not empty, the first panel "How did it go at <place> on <day>?" with "Tell us how it went" (its filled key is chosen in Task 12b; until then it is the primary and the open spots key is outlined).
- Produces: a locked report shows "Picked up on Sunday. Thank you." and no edit (R6).

- [ ] **Step 1: Write the failing tests**

```ts
test('the own link leads with How did it go when a report is due', …);
test('each screen carries the label Your signature collection report', …);
test('Yes, I went then the counts then the place then the way back', …);
test('No, I couldn\'t go asks about held sheets and ends with Sorry you couldn\'t make it', …);
test('the way back is preselected from the sheets plan', …);
test('Keep them for my shift shows only with a later booking', …);
test('the thank-you page names no other volunteer', …);
test('Go again offers the same place first when worth going back', …);
test('a spot taken from Go again goes to the sheets question with Has sheets preselected when sheets were kept', …);
test('synced: the report works and With circulator is queued', …);
test('mirror: the report page is not found', …);
test('a locked report is read only', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/routes/personLinks.test.ts -t "report|How did it go|Go again"` → FAIL.
- [ ] **Step 3: Implement.** No sideways scroll at 390 px.
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Own link: How did it go, one question at a time, ending with the next shift"`

### Task 10a: What volunteers said about a place

**Files:**
- Modify: `src/lib/server/app/places.ts` (`placeDetail` gains `said`), `src/routes/(app)/places/[key]/+page.svelte`, `src/lib/server/app/updates.ts` (a suggested place is a feed line)
- Test: `tests/app/places.test.ts`, `tests/app/updates.test.ts`

**Interfaces:**
- Produces: `placeDetail(...).said: { name: string; date: string; busy: string | null; goBack: string | null; note: string | null }[]`, the last 5 reports at the place, newest first, shown as "What volunteers said" (6.3).
- Produces: an Updates feed line "Finley suggested a place: near the Sample library." per report with `places`; not an item (8.4).

- [ ] **Step 1: Write the failing tests**

```ts
test('a place page lists the last five reports about it', …);
test('a suggested place is a feed line, not an item', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/places.test.ts tests/app/updates.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Places: what volunteers said, and suggested places on Updates"`

### Task 11: The "How did it go?", "Ask about sheets" and Setup form messages

**Files:**
- Modify: `src/lib/schedule/messages.ts`, `src/lib/server/app/outbox.ts`, `src/routes/(app)/messages/+page.server.ts`, `src/routes/(app)/messages/+page.svelte`
- Test: `tests/schedule/messages.test.ts`, `tests/routes/app.test.ts`

**Interfaces:**
- Produces: `howDidItGo(o: { bookingKey; personKey; name; email; shift: ShiftFacts; group; link: string | null }): Message`, `about` `report:<booking>`, kind `report`, the words of spec 7; with `link` null, the reply wording.
- Produces: `askSheets(o: { bookingKey; personKey; name; email; shift; group; link })`, `about` `sheets:<booking>`, kind `sheets`.
- Produces: `setupFormAsk(o: { personKey; name; email; link: string; group })`, `about` `setup:<person>`, kind `setup` (stop 1's "Send <first> the Setup form").
- Produces: `reportMessages(db, group, now, origin)`: one per person per shift that ended in the last `LATE.reportAskDays` days, not finished, not dismissed; never Bcc; links only when `canChange`.
- Produces: the Messages heading "Signature collection reports to ask for · <n>"; `/messages?only=<about>&from=<path>` shows one message (the job page for "Write the report ask", "Ask Robin about sheets" and "Send Sky the Setup form"); "I sent it" there returns to `safeBack(from, '/messages')`.

- [ ] **Step 1: Write the failing tests**

```ts
test('the report message carries the volunteer\'s report link', …); // "/report?booking="
test('in mirror the report message asks for a reply and carries no link', …);
test('each person on a shift gets their own report message, never Bcc', …);
test('a finished report or a dismissed message is not offered; after 3 days neither', …);
test('Ask about sheets links the sheets question for that booking', …);
test('the Setup form message carries the group\'s Setup form link', …);
test('Messages can show one message and return where it came from', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/schedule/messages.test.ts tests/routes/app.test.ts -t "report message|Ask about sheets|Setup form message|one message"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Messages: How did it go, Ask about sheets, and the Setup form"`

### Task 12: Receipts in a moved group (C1, C2)

**Files:**
- Modify: `src/lib/server/app/petition.ts` (`HANDOFF_KINDS` and `EFFECT` gain "Signed sheets with runner" (not counted as turned in) and "Own shift, from stock"; `finishRun` pickup; new `receiveSigned`, `keeperReceived`), `src/lib/server/app/after.ts`, `src/routes/(app)/after/+page.server.ts`, `src/routes/(app)/after/+page.svelte`
- Test: `tests/app/petition.test.ts`, `tests/app/after.test.ts`

**Interfaces:**
- Produces: `receiveSigned(db, orgId, by, bookingKeys: string[], counted: number | null)`: the organizer's per-booking Got them; sets `retriever` to the member's name, moves each booking's `with_circulator` to `in_field_hands`, logs "Filled sheets dropped off" (or "Filled sheets picked up" for a handover) with the count.
- Produces: `keeperReceived(db, orgId, by, runnerKey: string, items: { bookingKey: string; sheets: number | null }[])`: "Got them from Alex"; sets the Retriever, moves the counts to In field hands, logs "Filled sheets turned in"; the person reaches stop 7.
- Produces: `finishRun` on a pickup logs "Signed sheets with runner" with `runner_key`, sets no Retriever and moves no count; the person stays at stop 6 "with Alex" (C1). A delivery is as now.
- Produces: `/after` cards show "Finley's signature collection report: went, 34 signatures, pick up from 12 Sample St NE after 5 pm" and prefill attendance and signatures; "Handed to you" and "Left at a drop spot" also set the Retriever and move the count (8.5). `saveAfter` and `/after` stay moved only (`changer`).

- [ ] **Step 1: Write the failing tests**

```ts
test('Got them moves the count to In field hands and keeps the total', …); // homeNumbers total unchanged; stillOut drops it
test('a runner\'s Done on a pickup is custody to the runner, not a receipt', …); // handoff 'Signed sheets with runner'; retriever null; stillOut keeps it
test('Got them from Alex sets the Retriever and moves every grouped count', …);
test('/after is prefilled from the volunteer\'s report, and Handed to you is a receipt', …);
test('only an organizer, a runner or a keeper writes a handoff or a Retriever', …); // Review Focus 3, across saveSheetPlan, saveReport, saveWayBack
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/petition.test.ts tests/app/after.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Receipts: the organizer, the Petition Keeper, and a runner's pickup held as custody"`

### Task 12a: A runner's own link (G6, G11, G12, G16, C3, C4)

**Files:**
- Create: src/lib/server/app/runner.ts, tests/app/runner.test.ts
- Modify: `src/lib/server/app/petition.ts` (holders and `sheetsOutFrom` leave out rows with `runner_key`), `src/routes/(public)/v/[token]/+page.server.ts`, `src/routes/(public)/v/[token]/+page.svelte`
- Test: `tests/routes/personLinks.test.ts`, `tests/app/petition.test.ts`

**Interfaces:**
- Produces: `runnerStock(handoffs, runnerKey): number` (C3): blank sheets in less blank sheets out, from rows with that `runner_key` only.
- Produces: `openRunsNear(db, orgId, personKey, today)`: runs ahead with no runner, the person's part of town first, then next part over, then across; each `{ runId; kind; date; words: string; street: string; area: string; near: 'same' | 'next' | 'across'; sheets }`, words like "Pick up signed sheets, Mock Ave NE" with no house number and no other volunteer's name (C4).
- Produces: `takeRun(db, orgId, personKey, runId)`: sets the runner once, in one transaction; refuses "Someone took that one first." and anyone not `can_run_sheets`; an Updates item for the organizer with Undo.
- Produces: `gotItIllGo(db, orgId, personKey, runId)`: sets `runner_knows` (G9's On the way).
- Produces: `carrying(db, orgId, personKey): Promise<{ blank: number; signed: { from: string; sheets: number; since: string; due: string; keeper: string | null }[] }>` (G11); `due` is the overdue days from the pickup.
- Produces: `stockAfter(runs, blank, keeper: string | null)`: each run ahead with the blank count left before it: "Needs 40. You have 60." (green) or "Needs 25. After Rowan's drop you have 20. Get 5 more from Dana first." (limonite). Short is a note, not a refusal (G12).
- Produces: `fromStock(db, orgId, runnerKey, bookingKey, sheets)`: "Own shift, from stock" for a runner's own shift (C3).
- Produces: on the own link of a `can_run_sheets` person in a moved group, sections in order: Your shifts, Your sheets, What you're carrying, Your runs (each with its stock line, "Got it, I'll go", Done, "I can't do it"), Sheets to move near you (the four-part map and "I'll take it"). Each section opens with a banded heading (azurite wash, azurite edge). Signed sheets carry "Bring the 10 signed sheets to Dana, the Petition Keeper, by Fri Dec 11. Dana is at the campaign office. They count as back when Dana says they arrived."

- [ ] **Step 1: Write the failing tests**

```ts
test('runner stock is its own ledger and never a holder', …); // Who has sheets holders exclude it; stopOf input sheetsOut 0
test('the open list shows the street and part of town, never a name or a house number', …); // "Pick up signed sheets, Mock Ave NE"
test('I\'ll take it sets the runner once; a second taker is told someone took it first', …);
test('a person not marked Can deliver and pick up sees no runner sections and cannot take a run', …); // 403
test('Got it, I\'ll go sets runner_knows', …);
test('What you\'re carrying shows blank and signed sheets, the signed with the keeper line', …);
test('each run shows the stock before it and asks for more from the keeper', …);
test('a runner\'s own shift takes sheets from stock', …);
test('synced and mirror own links show no runner sections', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/runner.test.ts tests/routes/personLinks.test.ts tests/app/petition.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Runners: their own link, what they carry, their runs and the runs near them"`

### Task 12b: One filled key on the own link, and the old runner link (G21, G22)

**Files:**
- Modify: `src/routes/(public)/v/[token]/+page.server.ts`, `src/routes/(public)/v/[token]/+page.svelte`, `src/routes/(public)/r/[token]/+page.server.ts`, `src/lib/schedule/messages.ts` (`runnerRequest`), the plan form's message (`src/routes/(app)/petition/plan/+page.server.ts`)
- Test: `tests/routes/personLinks.test.ts`, `tests/schedule/messages.test.ts`

**Interfaces:**
- Produces: `primaryKey(i: { reportDue: boolean; deliveryDue: boolean; runDue: boolean }): 'report' | 'got-them' | 'done' | 'spots'` (G21), and the own link fills that key only; every other key is outlined.
- Produces: `/r/<token>` answers 303 to the runner's own link `/v/<person token>`; a revoked or unknown token keeps `linkProblem`. Its actions are gone; nothing on the old page deletes a run.
- Produces: `runnerRequest` carries the runner's own link.

- [ ] **Step 1: Write the failing tests**

```ts
test('a report due leads, then I got them, then Done, then the open spots', …); // one primary in each case
test('the old runner link goes to the runner\'s own link', …); // 303 /v/<token>
test('the runner message carries the runner\'s own link', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/routes/personLinks.test.ts tests/schedule/messages.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Own link: one filled key; the old runner link goes to the own link"`

### Task 12c: When a delivery does not come, or plans change (G14, S11, W12 in moved)

**Files:**
- Modify: src/lib/server/app/runner.ts (Task 12a), `src/lib/server/app/petition.ts` (`cancelRun` flags; `petition-late` gives way), `src/lib/server/app/book.ts` (a cancel or a move flags the person's runs), `src/routes/(public)/v/[token]/+page.server.ts`, `src/routes/(public)/v/[token]/+page.svelte`, `src/lib/server/app/needs.ts`
- Test: tests/app/runner.test.ts, `tests/routes/personLinks.test.ts`, `tests/app/book.test.ts`

**Interfaces:**
- Produces: on the volunteer's own link, once a runner is named for a delivery: "Your sheets for <day>" with the runner's first name as a giver chip, the badge "40 sheets, Thu Dec 10 to 12 Sample St NE", "I got them" and, from the run's date, the link "They haven't come".
- Produces: `gotBlank(db, orgId, personKey, runId)`: logs Blank sheets delivered and closes the run (P1); the runner's Done does the same when the volunteer never presses it.
- Produces: `notCome(db, orgId, personKey, runId)`: flag `not_come`, no sheets moved; `cameAfterAll(...)` clears the flag; choosing a new giver sets the old run's flag `replaced` and closes it.
- Produces: `cantDo(db, orgId, runnerKey, runId)`: clears the runner; the run goes back to the open list; red item `run-dropped:<run>`.
- Produces: `cancelRun` sets `flag` `cancelled` and deletes nothing; a cancelled booking flags its runs ("Rowan cancelled. Keep the 40 sheets for another run."), a moved shift flags `moved:<date>`, and a delivery dated on or after the shift day is flagged too; item `run-flagged:<run>`.
- Produces: item `run-not-come:<run>` at once on "They haven't come", and the day after the run's date with no press from either side: "Rowan's 40 sheets haven't come. Alex was due Thu Dec 10.", keys "Call Alex" and "Choose who drops them off"; it replaces `petition-late` for the same run (G20).

- [ ] **Step 1: Write the failing tests**

```ts
test('I got them logs the handoff and closes the run', …);
test('They haven\'t come moves no sheets and is red on Updates at once', …);
test('with no press, run-not-come comes the day after the run\'s date and petition-late does not', …);
test('choosing a new giver closes the flagged run as replaced', …);
test('They came after all clears the flag', …);
test('I can\'t do it puts the run back in the open list', …);
test('a cancelled shift flags its run and deletes nothing', …);
test('a moved shift flags its run and a delivery now on or after the shift day', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/runner.test.ts tests/routes/personLinks.test.ts tests/app/book.test.ts` → FAIL.
- [ ] **Step 3: Implement.** Moved only (`appEdits`).
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Runs: I got them, They haven't come, I can't do it, and flags instead of deletes"`

### Task 12d: Choosing between two sheet counts (G13)

**Files:**
- Modify: src/lib/server/app/runner.ts, `src/lib/server/app/petition.ts` (`finishRun` takes `taken`), `src/lib/server/app/needs.ts`, `src/routes/(app)/people/[key]/+page.svelte`
- Create: src/routes/(app)/petition/count/+page.server.ts and +page.svelte ("A different number": "How many sheets came back?")
- Test: tests/app/runner.test.ts, `tests/routes/app.test.ts`

**Interfaces:**
- Produces: Done on a pickup asks "How many signed sheets did you get?", prefilled with the report's sheet count; `finishRun(..., done: { ...; taken: number | null })` stores `sheet_run.taken`.
- Produces: `chooseCount(db, orgId, by, bookingKey, from: 'report' | 'run' | 'other', n?: number)`: sets `count_final` and `count_from`, with Undo; until chosen, sheets back use the lower count; signatures stay as reported.
- Produces: item `sheet-counts-differ:<booking>` "Two sheet counts for Shay: 6 reported, 5 picked up by Alex." with "Alex's 5 is right", "Shay's 6 is right", "A different number"; once chosen, one person-page line: the chosen badge, "chosen by you <when>", the other count, and Undo.

- [ ] **Step 1: Write the failing tests**

```ts
test('a different sheet count raises sheet-counts-differ and totals use the lower', …); // 6 reported, 5 taken → 5
test('choosing a count clears the item and drives sheets back; Undo restores', …);
test('A different number saves that count from other', …);
test('the signature count stays as the volunteer reported it', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/runner.test.ts tests/routes/app.test.ts -t "sheet count"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Pickups: a sheet count on Done, and the organizer chooses when two differ"`

### Task 12e: Recommend someone else (G18)

**Files:**
- Modify: src/lib/server/app/runner.ts, `src/routes/(public)/v/[token]/+page.server.ts`, `src/routes/(public)/v/[token]/+page.svelte`, `src/lib/server/app/needs.ts`
- Test: tests/app/runner.test.ts, `tests/routes/personLinks.test.ts`

**Interfaces:**
- Produces: `recommend(db, orgId, byPersonKey, runId, who: { personKey: string } | { name: string; phone: string | null }, note: string | null)`: one `run_suggestion` row; asks and books nobody.
- Produces: `closeSuggestion(db, orgId, by, id, how: 'made-runner' | 'added' | 'not-now')`; "Make Morgan the runner" fills the run's runner as Choose who picks up would.
- Produces: on each open run, "Recommend someone else" beside "I'll take it": a `<details>` pop-up without script with the group's runners nearest first, or "Someone else" with a name, a phone and a note, and "Send to your organizer".
- Produces: item `run-suggested:<suggestion>` "Alex recommends Morgan Fixture for Jordan's pickup." with "Make Morgan the runner" and "Call Morgan", or for a write-in "Add Sam as a person" and "Call Sam"; `recommendedFor(db, orgId, runId)` for the Pipeline row's "Alex recommends Morgan".

- [ ] **Step 1: Write the failing tests**

```ts
test('a recommendation reaches Updates and asks nobody', …); // no runner set, no message
test('Make Morgan the runner fills the run and closes the suggestion', …);
test('a write-in is not a person until the organizer adds them', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/runner.test.ts tests/routes/personLinks.test.ts -t "recommend"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Runners can recommend someone else; the organizer decides"`

### Task 12f: The collect list, blank sheets back, and their Updates

**Files:**
- Modify: `src/lib/server/app/homeNumbers.ts` (`stillOut` rows carry `way` and `group`), `src/routes/(app)/petition/sheets/+page.server.ts`, `src/routes/(app)/petition/sheets/+page.svelte`, `src/lib/server/app/needs.ts`, `src/lib/schedule/needs.ts`, `src/routes/(app)/updates/+page.server.ts`
- Create: src/lib/components/ReportForm.svelte, src/routes/(app)/people/[key]/report/+page.server.ts and +page.svelte ("Enter <first>'s report", also a fold on the person page)
- Test: `tests/app/homeNumbers.test.ts`, `tests/schedule/needs.test.ts`, `tests/routes/app.test.ts`, `tests/routes/updates.test.ts`

**Interfaces:**
- Produces: `stillOut` rows gain `way: { how; where; when; who } | null`, `group: string` (shift plus where or who, so one pickup covers several), and `withRunner: string | null` ("with Alex", C2).
- Produces: on Who has sheets, after "Sheets to arrange (next 7 days)": "After shifts: signatures to collect · <n>" grouped by way back (9's rows and keys; "Sample Fair, Saturday: 3 people, about 85 signatures, all with Casey."), "Drop-offs to expect · <n>", "Blank sheets to collect · <n>" (C5).
- Produces: `NeedKind` gains `'reports'` ("Signature collection reports to chase") and `'collect'` ("Signatures to collect") in that order after `'sheets'`, and `'coming'` ("Sheets coming to you", only the signed-in member's items as Petition Keeper, each with "Got them from Alex", C2). Items: `report-missing:<booking>` (2 days, synced and moved; replaces `after:<shift>` for a shift whose bookings can report), `return-unsure:<booking>`, `pickup-unplanned:<booking>` (both replace `petition-held` for a person with a report), `blank-back:<booking>`, `blank-mismatch:<person>`, words as spec 8.4.
- Produces: "Enter <first>'s report" on the person page and at `/people/<key>/report?booking=<k>&from=<path>`, through `saveReport` and `saveWayBack` with `answerer`; mirror 403.

- [ ] **Step 1: Write the failing tests**

```ts
test('the collect list groups volunteers whose sheets went to one person', …);
test('signed sheets with a runner stay on the collect list as with Alex', …);
test('Drop-offs to expect and Blank sheets to collect list their rows', …);
test('report-missing replaces after for a shift whose bookings can report', …);
test('pickup-unplanned and return-unsure replace petition-held for a person with a report', …);
test('blank-back and blank-mismatch carry the spec words', …);
test('a keeper sees Sheets coming to you with Got them from Alex; another member does not', …);
test('Enter Finley\'s report works in synced and moved, and is refused in mirror', …);
test('mirror: the collect list has no keys', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/homeNumbers.test.ts tests/schedule/needs.test.ts tests/routes/app.test.ts tests/routes/updates.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Signatures back: the collect list by way back, blank sheets, and one Updates item per job"`

### Task 12g: Naming the collector in a synced group, and the words to type (G24)

**Files:**
- Modify: src/lib/server/app/report.ts (`nameCollector`), `src/routes/(app)/petition/sheets/+page.server.ts`, `src/routes/(app)/petition/sheets/+page.svelte`, `src/lib/server/app/needs.ts` (`count-differs`)
- Create: src/routes/(app)/petition/collector/+page.server.ts and +page.svelte (the job page for "Name who picks up", "Choose who receives them", "Choose who picks up" and "Add the time")
- Test: tests/app/report.test.ts, `tests/routes/app.test.ts`

**Interfaces:**
- Produces: `nameCollector(db, orgId, by, bookingKey, c: { who: string; whoKind: 'member' | 'runner' | 'name'; where: string | null; day: string | null; when: string | null })`: sets `sheet_plan.collector`, `collect_on` (and the report's `return_when` for Add the time); synced `syncStack` writes Who picks up, Pick up at and Due back (only from `day`); moved fills the open pickup run for a runner. Counts for stop 6 (S10).
- Produces: synced collect rows show "The app wrote this on the Sheet log: Finley Mock, Dec 12" for app cells, and words to type only for cells the app never writes: "When someone has them, type Picked up on on Finley's Sheet log row, or a Retriever on Finley's Shifts row."; Keeper received on, Signatures counted and the stage moves likewise. No Got them, no Plan the pickup.
- Produces: item `count-differs:<booking>` "Two counts for Finley on Saturday: 30 in the workbook, 34 from Finley." with "See it on the workbook".
- Produces: a synced booking with no row ID: "Type 34 in With circulator on Finley's Shifts row."

- [ ] **Step 1: Write the failing tests**

```ts
test('synced: Name who picks up moves the person to stop 6 and writes Who picks up, Pick up at and Due back', …);
test('synced: Add the time sets the way back\'s time with no Due back', …);
test('synced: no press writes Delivered on, Picked up on or Keeper received on', …);
test('synced: words to type only for cells the app never writes', …);
test('synced: Dennis\'s different count is a count-differs item', …);
test('moved: Choose who picks up fills the open pickup run', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/report.test.ts tests/routes/app.test.ts -t "Name who picks up|Add the time|words to type|count-differs|Choose who picks up"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Synced: name who picks up; words to type only for cells the app never writes"`

### Task 12h: Keeping the Sheet log honest after edits, cancels and Undo (W5, W11, W12)

**Files:**
- Modify: src/lib/server/sync/sheetLog.ts, `src/lib/server/app/history.ts` (`undo` reverses Sheet log cells), `src/lib/server/app/needs.ts`, `src/routes/(app)/people/[key]/+page.server.ts` (Link again), `src/routes/(app)/updates/+page.server.ts`, `src/routes/(app)/changes/+page.server.ts`
- Test: tests/sync/sheetLog.test.ts, `tests/app/updates.test.ts`, `tests/routes/updates.test.ts`

**Interfaces:**
- Produces: `linkAgain(db, orgId, by, stackId)`: clears `unlinked_at` and runs `syncStack` (links or claims as in Task 4b).
- Produces: `clearStackCells(db, orgId, by, bookingKey)` ("Clear the app's cells": `syncStack` with nothing planned for that booking, guarded; the plan leaves the stack) and `keepStack(db, orgId, by, bookingKey)` ("Keep it": the plan leaves the stack, the row stays). Both tracked with Undo.
- Produces: `undo` in a synced group runs `syncStack` for each stack the undone line touched (`sheet_plan`, `sheet_stack`, `shift_report`); when any cell is skipped `typed-by-hand`, `frozen` or `on-filled`, the Undo's own line gets `sheet_log_kept` true and the flash reads "Undone. The Sheet log kept Dennis's words."
- Produces: items `stack-changed:<stack>` ("Rowan's stack on the Sheet log changed. The app stopped writing to it.", "Link again"), `stack-cancelled:<booking>` ("Rowan cancelled Saturday. Their stack on the Sheet log (40 sheets, Alex) is still planned.", "Clear the app's cells" and "Keep it"; a moved shift flags it too), `sheetlog-kept:<line>` ("Undone in the app. The Sheet log kept Dennis's words.", "See it on the workbook"), and `sheetlog-words:<stack>:<header>` ("The Sheet log has other words for Rowan's stack: Who delivers reads Morgan, the app planned Alex.").

- [ ] **Step 1: Write the failing tests**

```ts
test('a stack whose row changed is an item until Link again', …);
test('Link again links or claims and writes again', …);
test('a synced cancel never clears the Sheet log by itself', …); // zero writes after cancel; stack-cancelled item
test('Clear the app\'s cells blanks only the app\'s values', …);
test('Keep it leaves the row and drops the item', …);
test('Undo of naming the giver writes the earlier value or a blank', …);
test('Undo the guards refuse still reverts the app and says the Sheet log kept Dennis\'s words', …);
test('other words on the Sheet log are an item', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/sync/sheetLog.test.ts tests/app/updates.test.ts tests/routes/updates.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Sheet log upkeep: Link again, a cancel offers to clear, Undo reverses the app's cells"`

### Task 12i: Mode changes and the export (5.7, W13)

**Files:**
- Modify: `src/lib/server/app/settings.ts` (`turnOnSync` sets `sync_since`; `turnOffSync` keeps links; `moveOver` folds requests into stacks), `src/lib/server/app/exportBook.ts`, the plan and report screens (read only in mirror)
- Test: `tests/app/mode.test.ts`, `tests/routes/app.test.ts`

**Interfaces:**
- Produces: sync off: plans and reports stay, shown read only; stack links kept and unused; held and given-up writes stay on Problems.
- Produces: `moveOver` makes a `sheet_stack` for each undelivered `sheetlog:` request (person, sheets, `sheet_log_id` its ID) so `saveSheetPlan` makes no second `app:plan` request.
- Produces: turning sync on again sets `org.sync_since`, so earlier `sheet_write` values no longer count as the app's (`lastAppValue`, Task 4).
- Produces: `exportWorkbook` writes each stack and run into the Sheet log sheet's Plan to deliver, Who delivers, Deliver to, Who picks up, Pick up at, Signatures reported and Reported on in W8's words; Plan to deliver is no longer blank.

- [ ] **Step 1: Write the failing tests**

```ts
test('sync off keeps plans and reports, read only, and writes nothing', …);
test('the move folds an undelivered Sheet log request into the person\'s stack', …);
test('turning sync on again: a cell the app wrote before is not the app\'s', …); // typed-by-hand until a new write lands
test('the export writes each stack\'s planned and reported cells', …); // Plan to deliver '2026-12-10', Who delivers 'Volunteer picks up'
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/mode.test.ts tests/routes/app.test.ts -t "sync off|the move folds|sync on again|export"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Mode changes keep every record; the export writes stacks and runs"`

---

## Phase D: The Pipeline

### Task 13: Which stop a person is at (pure)

**Files:**
- Create: src/lib/schedule/pipeline.ts, tests/schedule/pipeline.test.ts

**Interfaces:**
- Consumes: Task 2a's rules and `LATE`.
- Produces: `STOPS`: `[{ n: 1, name: 'Volunteer signed up', next: 'Give them a spot' }, { n: 2, name: 'Volunteer assigned', next: 'Assign someone to give them sheets' }, { n: 3, name: 'Sheets assigned to volunteer', next: 'Volunteers have sheets, last check-in confirmation before they are fully committed' }, { n: 4, name: 'Volunteer committed and with sheets', next: "They're going to the shift; we need their after-shift report and a person assigned to pick their sheets up" }, { n: 5, name: 'After action: Volunteer signature collection report', next: 'We need to have a final confirmation of how the sheets are coming back to the campaign' }, { n: 6, name: 'Sheet return planned', next: 'Confirm our sheet collectors received the sheets, and they are coming back to the campaign now' }, { n: 7, name: 'Signatures collected by campaign', next: 'Book them again' }]`; `stopsFor(petitionOn: boolean)`: with the petition off, five stops renumbered by position: Volunteer signed up, Volunteer assigned (next: check in), Volunteer committed, After action report (next: their report), Report in (next: book them again) (S8); the loop runs from the last stop back to 2.
- Produces: `type PersonLine` (the person, their bookings with shift dates and states, plans, reports, volunteer-ledger sheets out, runs, receipts, workbook giver and collector, contacts, sign-up date, mode) and `stopOf(p: PersonLine, today: string, now: Date): { stop: number | null; since: Date | null; late: string | null; tag: { words: string; tone: Tone }; alsoNeedsSheets: { bookingKey: string; late: boolean } | null }` from 10.2: rule 1 (signatures not back first, no day limit, 5 then 6), rule 2 (next shift ahead, pencilled included; 2, 3, 4; confirmed with no giver stays 2; member at the shift goes 3 to 5), rule 3 (7 for `STOP7_DAYS` from reaching it; only cancelled, never booked, or New with no contact → 1), rule 4 (off the line). Mirror reads 5 to 7 from Shifts and the Sheet log. Late rules from `LATE`; stop 5's no-report rule only in synced and moved.
- Produces: `timeAtStop` rules of 10.2 (the plan's `answered_at` or the booking's first history line, else the read that first found it; the shift start; the way back's time; the receipt).

- [ ] **Step 1: Write the failing tests**

```ts
test('each person is at exactly one stop', …); // made-up crowd: counts sum to the people on the line
test('signatures not back win over the next shift, with no day limit', …); // ended 40 days ago, no receipt → 5; alsoNeedsSheets set
test('a report is in from a no-show, After done, With circulator or a receipt', …);
test('any receipt ends the line; a runner\'s Done alone keeps 6 with Alex', …);
test('a pencilled booking is a shift ahead', …); // → 2
test('a workbook giver puts the person at 3 in mirror and synced', …);
test('confirmed without a giver stays at 2; a giver named, not in hand, is 3; in hand and confirmed is 4', …);
test('Has sheets with nothing on record stays at 2 until the organizer\'s key', …);
test('a member handing over at the shift goes from 3 to 5', …);
test('Pickup ready shows at stop 4 for a sign-up plan with a collector', …);
test('a pickup with a time and no runner stays at 5, late after 1 day; a runner moves it to 6', …);
test('a drop at the office moves to 6 only when the office has a keeper', …);
test('kept for a later shift is not late before that report is due', …);
test('got none or did not go goes from 5 straight to 7', …);
test('stop 7 holds people for 30 days, then they leave the line', …);
test('only cancelled bookings is stop 1', …);
test('mirror: 5 from a started shift, 6 with Who picks up, 7 with a Retriever or Picked up on', …);
test('the late rules use LATE', …);
test('with the petition off the line has five stops', …);
test('a booking typed into Shifts starts its time at stop 2 at the read that found it', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/schedule/pipeline.test.ts` → FAIL.
- [ ] **Step 3: Implement.** No stored stage (P4).
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Pipeline: which stop each person is at, worked out from the records"`

### Task 13a: The Pipeline's rows and keys (server)

**Files:**
- Create: src/lib/server/app/pipeline.ts, tests/app/pipeline.test.ts

**Interfaces:**
- Consumes: `stopOf` (Task 13); `workbookGivers`, `workbookCollectors` (Task 4c); `recommendedFor` (Task 12e); `runnerStock` (Task 12a).
- Produces: `pipeline(db, group, now, scope: 'week' | 'everyone'): Promise<{ total: number; late: number; stops: PipelineStop[]; people: Map<number, PipelineRow[]>; alsoAt2: PipelineRow[]; loop: number }>`, each table read once (`Promise.all`). `PipelineStop` carries `n`, `name`, `next`, `count`, `late`, `sheets` (G2's words per stop: stop 1 "Sheets: none out yet.", stop 2 sheets needed, 3 assigned and in hand, 4 out with volunteers, 5 in the field and signatures reported, 6 to collect by way back, 7 back and signatures in), `fix` (G7: stop 1 no phone or email, no part of town; stop 2 the S2 gates; stop 6 a pickup with no address; null elsewhere), and the three longest waits. `PipelineRow` carries the name, the shift ("Sat Dec 12 · Fixture Park"), the tag and detail, where and when they told us ("Rowan chose \"Please drop some off\" when signing up, Mon Dec 7", "on their own link", "on the phone with Dana"), how long, the giver chip (G9: kind person or place or none, initials, name, what they are), stop 3's steps (Assigned, On the way, In hand; "Set aside at the desk Wed"), "Alex recommends Morgan", and one key per the mode table (10.4) and 10.1's rows, with `job: boolean` and a `from` of `/pipeline?stop=<n>`.
- Produces: rows ordered by a shift at the week's priority place (★, as `src/lib/server/app/callList.ts` reads `schema.priority`) first, then the soonest shift (G3). Stop 1 under `week` holds sign-ups from the last `LATE.signupWindowDays` days. The fold `alsoAt2` lists people at 5 or 6 whose next shift needs sheets; a red fold row counts in stop 2's late count (S17).

- [ ] **Step 1: Write the failing tests**

```ts
test('the stops carry their counts, late counts and own paper', …);
test('a stop names the records missing what its next step needs', …); // stop 1: "To fix before you call: 3 records. 2 have no phone or email. 1 has no part of town."
test('priority-place shifts come first, then the soonest', …);
test('the fold lists later shifts needing sheets and its red rows count late at stop 2', …);
test('the giver chip is a person, a place, or No runner yet', …);
test('a recommended runner shows on the row', …);
test('mirror rows carry no keys; synced rows carry the keys that write the Sheet log', …);
test('job keys carry from=/pipeline?stop=n and are marked as jobs; Open stop and names are not', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/pipeline.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Pipeline: rows, paper, gaps and one key per row"`

### Task 14: The Pipeline page, its tab, the job dialog, and one line on Today

**Files:**
- Create: src/routes/(app)/pipeline/+page.server.ts and +page.svelte, src/lib/components/StopDisc.svelte, src/lib/components/JobDialog.svelte, tests/routes/pipeline.test.ts, tests/components/jobDialog.test.ts
- Modify: `src/routes/(app)/+layout.svelte` (the Pipeline tab after Schedule, organizers only), `src/lib/server/app/today.ts`, `src/lib/components/TodayBoard.svelte`, `src/routes/(app)/petition/plan/+page.server.ts` (a `from` return)
- Test: `tests/app/today.test.ts`

**Interfaces:**
- Produces: `/pipeline?stop=<n>&scope=week|everyone&all=1`, `organizer` guard (a viewer gets 403). The page of 10.1: the first line (Dom's words), "This week" and "Everyone", the track of stop dropdowns in a well (each `<details name="stops">` whose `<summary>` is a raised key with its disc, name, count, "Next: <next>" and, in red with a red dot, the late count; open: the people count, the paper, the fix line with "Show the <n>", the three longest waits (late ones in red with the word "late"), "and <n> more", and "Open stop <n>: all <count> people" or "See all <count> below"), the listed stop `aria-current` and open, the dashed loop ("From 7, back to 2: 5 people to book again. Someone who books again starts over at Volunteer assigned."), the open stop's heading and rows (6, then "Show <n> more"), the stop 2 fold, and the closing line with "Go to 3, Sheets assigned to volunteer". On a phone the track stacks.
- Produces: `StopDisc.svelte` props `{ n: number; name: string; sm?: boolean }`, one color (`--accent-fill`, `--accent-on-fill`, G1), accessible name "Stop 2, Volunteer assigned".
- Produces: `JobDialog.svelte`: a component the layout mounts once. It catches clicks on links with `data-job` only (never by label, never `tel:` or `sms:`), uses SvelteKit shallow routing (`pushState` with the page's data from `preloadData`), shows a modal `<dialog>` with the job's title, a Close key, Escape and the backdrop to close, focus kept inside, full screen under 40rem; the job's form uses its own `enhance`, so a `fail()` message shows in the dialog; Save closes it, calls `invalidateAll`, and shows the "moved to" line as a toast. Without script the link opens the page and its save returns to `safeBack(from, ...)`.
- Produces: `todayBoard` returns `pipelineLate: number`; the panel's foot line "11 people have waited too long somewhere on the line." with "Open the pipeline", or "Everyone on the line is on time. Open the pipeline". Nothing else on the panel changes.

- [ ] **Step 1: Write the failing tests**

```ts
test('the Pipeline tab shows for organizers after Schedule', …);
test('seven stops in order, each a dropdown, one open at a time, without script', …);
test('an open stop shows its people, paper, gaps, three longest waits and N more', …);
test('a dropdown row that needs a giver carries its key; other rows carry none', …); // G10
test('the loop line and the closing line read as the spec', …);
test('the open stop is pressed in; default is the stop with most late, else 2', …);
test('a job saved from the Pipeline without script returns to /pipeline?stop=n', …);
test('mirror: no keys; each row says Change it in the workbook', …);
test('a viewer cannot open the pipeline', …); // 403
test('the Today panel gains one line and nothing else', …);
// tests/components/jobDialog.test.ts
test('the dialog opens only for data-job links, never tel: or sms:', …);
test('the dialog has a title and a Close key, closes on Escape, and keeps focus inside', …);
test('a fail message from the job form shows inside the dialog', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/routes/pipeline.test.ts tests/components/jobDialog.test.ts tests/app/today.test.ts` → FAIL.
- [ ] **Step 3: Implement** following the mockup where it matches the spec. Classes and tokens only; no hex. No sideways scroll at 390 px.
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Pipeline page: seven stops, who waits at each, jobs in a dialog"`

### Task 14a: Job pop-ups across the organizer's screens (G23)

**Files:**
- Modify: the job pages' actions so each returns through `safeBack(from, ...)`: `src/routes/(app)/petition/handoff/+page.server.ts`, `src/routes/(app)/book/+page.server.ts`, `src/routes/(app)/people/[key]/call/+page.server.ts`, `src/routes/(app)/places/[key]/+page.server.ts` (change days), `src/routes/(app)/people/new/+page.server.ts`, `src/routes/(app)/import/+page.server.ts`, `src/routes/(app)/messages/link/+page.server.ts`, `src/routes/(app)/refill/+page.server.ts` (find someone)
- Modify: the keys that open them get `data-job` and `?from=` on People, the person page, the Schedule day, Who has sheets, Updates, Places and the place page, Messages, Settings, Refill and Petition (the `.svelte` files of those routes)
- Test: `tests/routes/app.test.ts`, `tests/server/safeBack.test.ts`

**Interfaces:**
- Consumes: `JobDialog` (Task 14).
- Produces: every job key on those screens is a real link with `data-job` and `from`; each job page's save redirects to `safeBack(from, <its old default>)`. One-press POST keys stay form buttons.

- [ ] **Step 1: Write the failing tests**

```ts
test('each marked screen\'s job keys carry data-job and from', …); // one per screen
test('each job page returns to from, and refuses an outside from', …); // from=https://example.invalid → old default
test('tel: and sms: links never carry data-job', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/routes/app.test.ts tests/server/safeBack.test.ts -t "data-job|returns to from|tel:"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Job keys open in a pop-up on every marked screen, and return to the row"`

### Task 15: The same marker across the site

**Files:**
- Create: src/lib/components/StopStrip.svelte, src/lib/components/NextStop.svelte
- Modify: `src/routes/(app)/people/+page.server.ts`, `src/routes/(app)/people/+page.svelte`, `src/routes/(app)/people/[key]/+page.svelte`, `src/routes/(app)/schedule/+page.svelte`, `src/lib/server/app/guard.ts` (`Flash` gains `next`), the actions that move people, and the job screens (Messages, Who has sheets, `/after`, Who to call)
- Test: `tests/routes/app.test.ts`, `tests/components/controls.test.ts`, `tests/routes/frame.test.ts`

**Interfaces:**
- Produces: People rows: `StopDisc` beside the name, then the stop's tag; the row keeps its keys (Call, Text, Email, Place, After a call) and gains no key (G19). Person page: `StopStrip` (seven bars, five with the petition off; done filled, current taller) and "2 Volunteer assigned. Next: assign someone to give them sheets." with "See the pipeline"; the strip leads where it and the panel disagree.
- Produces: `Flash.next?: { n: number; name: string; words: string; href: string }`; `stopMove(db, group, personKey, before: number | null)` gives "Rowan moved to 3 Sheets assigned to volunteer. Next stop: 14 waiting for a check-in." or "Rowan is still at 2 Volunteer assigned: no runner yet."; the toast shows them with "Go to <n>"; Undo stays.
- Produces: `NextStop.svelte` props `{ n; name; count; href }`, one quiet line "Next in the pipeline" at the foot of each job screen.

- [ ] **Step 1: Write the failing tests**

```ts
test('People shows the disc and tag, keeps its five keys, and adds none', …);
test('the person page shows the strip and the next step', …);
test('the schedule row shows the disc and the sheet tag', …);
test('a save that moves a person names the move and offers Go to 3', …);
test('a save that does not move a person says where they still are', …);
test('Undo after a move still works', …);
test('each job screen ends with Next in the pipeline', …);
test('the disc has an accessible name and is never a color-only signal', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/routes/app.test.ts tests/components/controls.test.ts tests/routes/frame.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "The stop marker on People, the person page and the schedule; every job points to the next stop"`

---

## Phase E: Delivery and docs

### Task 15a: The build applies the migrations

The cloud session cannot reach Neon, and Dom's Mac is not attached, so production migrations run in Netlify's build. The migration of Task 1 must be live before the code that reads its tables, and this makes that automatic.

**Files:**
- Create: scripts/migrate.mjs, tests/scripts/migrate.test.ts
- Modify: `package.json` (`"build": "node scripts/migrate.mjs && vite build"`), `docs/decisions.md`, `docs/changing-things.md`, `docs/architecture.md`, `docs/runbooks/first-deploy.md` (Part 4 says the build now runs them; the Mac command stays as a fallback)

**Interfaces:**
- Produces: scripts/migrate.mjs, plain Node (no TypeScript, no drizzle-kit, which is a dev dependency): `Pool` from `@neondatabase/serverless`, `drizzle` from `drizzle-orm/neon-serverless`, `migrate` from `drizzle-orm/neon-serverless/migrator`, folder `drizzle`. Exports `decide(env): 'run' | 'skip' | 'fail'`:
  - on Netlify (`NETLIFY === 'true'`) with `CONTEXT === 'production'`: `run` when `DATABASE_URL` is set, else `fail`;
  - on Netlify in any other context: `skip`, even with `DATABASE_URL` set (a deploy preview of an unmerged branch must not change the production schema);
  - elsewhere: `run` when `DATABASE_URL` is set, else `skip`.
- Produces: run: counts rows in `drizzle.__drizzle_migrations` before and after and logs one line, "migrations: 1 applied, 18 already there"; on error logs "migrations: failed (<code or name>)" with `poolErrorKind` semantics and exits 1. Skip logs "migrations: skipped (<reason>)" and exits 0. Fail logs "migrations: DATABASE_URL is not set for a production deploy" and exits 1. Never logs the URL or any part of it.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/scripts/migrate.test.ts: spawnSync('node', ['scripts/migrate.mjs'], { env: { PATH: process.env.PATH, ...given } })
test('with no DATABASE_URL off Netlify it skips with one line', …); // status 0, stdout "migrations: skipped (DATABASE_URL is not set)"
test('a production deploy with no DATABASE_URL fails the build', …); // NETLIFY 'true', CONTEXT 'production' → status 1
test('a deploy preview skips even with a DATABASE_URL, and never prints it', …);
// DATABASE_URL 'postgres://made-up:made-up-secret@made-up.example.invalid/made-up' → status 0; output lacks 'made-up-secret' and 'made-up.example.invalid'
test('decide covers every branch', …); // import { decide } from '../../scripts/migrate.mjs'
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/scripts/migrate.test.ts` → FAIL.
- [ ] **Step 3: Implement.** The script runs `main()` only when it is the entry file, so the test can import `decide`.
- [ ] **Step 4: Docs.** A new row in `docs/decisions.md`, in a dated section "2026-12-05, the build runs the migrations": "The production build runs the migrations (scripts/migrate.mjs) before `vite build`, with drizzle-orm's Neon migrator and the app's `DATABASE_URL`; a production build without it fails; other Netlify contexts skip. Supersedes running `npm run db:migrate` from Dom's Mac (`docs/runbooks/first-deploy.md`, Part 4)." Why: a cloud session cannot reach Neon and the Mac is not always attached, and a deploy whose tables are missing must never go live. Cost if wrong: the pooled connection may refuse a statement a later migration sends; the build fails and the deploy does not go live, and the fix is a direct-connection variable for the script. `docs/changing-things.md` "Change the database": the build applies new migrations; migrations stay additive; `npm run db:migrate` is the fallback. `docs/architecture.md` Delivery: the build runs the migrations first; the module map gains scripts/migrate.mjs.
- [ ] **Step 5: Verify.** `npm test && npm run check && npm run build` → PASS (the build prints "migrations: skipped (DATABASE_URL is not set)").
- [ ] **Step 6: Commit.** `git add -A && git commit -m "Build: apply the migrations before the build, never in a preview"`

### Task 16: Docs, decisions and the mockup

**Files:**
- Modify: `docs/handbook.md`, `docs/architecture.md`, `docs/changing-things.md`, `docs/decisions.md`, `PROJECT_CHARTER.md` (status), `docs/superpowers/specs/2026-12-05-sheets-at-sign-up-and-after-event-report-design.md` (status: built), `docs/README.md` (the spec's row: built), `docs/superpowers/mockups/2026-12-05-pipeline/s/proposed-pipeline.html`
- Test: `tests/docs.test.ts`

- [ ] **Step 1: Write the docs.** Quote only paths that exist.
  - `docs/decisions.md`: a dated section with P1 to P4, S1, S2, S7, S8, S10 to S18, W1 (superseded), W2 to W13, R1 to R7, C1 to C5, G1 to G24, N1 and the one restructure, each with why and cost if wrong; plus the plan's own: `sheet_stack.unlinked_at`, `change.sheet_log_kept`, `org.sync_since`, and "Keep it" detaching the plan. Update the Sheet log export notes (Plan to deliver is now written, W13), the "IDs are stamped" row (the app never stamps a Sheet log ID, W6), and R20 (Who delivers and Who picks up are read as giver and collector, S14).
  - `docs/architecture.md`: `/r/` is now a redirect (G22); the Sheet log notes (linked, claimed, held, never appended); a `src/lib/server/sync/` row in the module map (`outbox.ts`, `sheets.ts`, `shiftCells.ts`, `watch.ts` and the new Sheet log writer); rows for the new modules, tables and routes.
  - `docs/handbook.md`: the line that says Who has sheets starts with holders (8.3); asking about sheets, the report, getting signatures back, the Pipeline; for a synced group which Sheet log cells the app fills and that Dennis's typing always wins.
  - `docs/changing-things.md`: "Change what the app writes to the workbook", "Change the sheets question or the report", "Change the pipeline".
  - The mockup, to match the spec (12): an open run shows no other volunteer's name ("Pick up signed sheets, Mock Ave NE", C4); stop 1's "4 said they print their own" is dropped (G2); "Set aside at the desk" stays the words for a spot giver with a day (G9); the runner screen asks for more from the keeper, never office stock (G12).
- [ ] **Step 2: Run the docs check.** `python3 scripts/docs_check.py --require docs/architecture.md --require docs/changing-things.md --require docs/decisions.md --require PROJECT_CHARTER.md` → exit 0.
- [ ] **Step 3: Verify.** `npm test && npm run check && npm run build` → PASS.
- [ ] **Step 4: Look in the preview.** `VHQ_DEV=seeded npm run dev`; open `/v/<a seeded token>`, book a spot, answer the sheets question, then `/pipeline`, at 390 px and wide; `?dev-move` for moved keys.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Docs: sheets at sign-up, the report, custody, and the pipeline"`

---

## Self-review

**Spec coverage.** Every section and decision maps to a task:

| Spec | Task |
|---|---|
| 1 to 4, P1 to P4 | 2, 2a, 5, 9, 12, 13 |
| 5.1, 5.2, S1, S18 | 6, 6a |
| 5.3, 5.4, G8, S2 | 5, 5b, 7, 7a, 8 |
| 5.5, W1 to W12 | 4, 4a, 4b, 4c, 5b, 9, 9a, 12g, 12h |
| 5.6 | 2, 6, 6a |
| 5.7, W13 | 12i |
| 6, N1, R1 to R7, 6.3 | 9, 9a, 10, 10a, 12 |
| 7 | 7, 11 |
| 8.1 | 7 |
| 8.2 | 7a, 12d, 12h |
| 8.3, G24 | 8, 12f, 12g |
| 8.4, G20 | 8, 12c, 12d, 12e, 12f, 12g, 12h |
| 8.5 | 12 |
| 8.6 | 3 |
| 9, C1, C2, C5 | 12, 12f, 12g |
| 9.1, S7, S10 | 2a, 9a, 12g |
| 9.2, G6, G11 to G14, G16 to G18, G21, G22, C3, C4, S11 | 5, 12a, 12b, 12c, 12d, 12e |
| 10.1, G2, G3, G7, G9, G10, G15, G23 | 13a, 14, 14a |
| 10.2, S12 to S17 | 2a, 13 |
| 10.3, G1, G19 | 14, 15 |
| 10.4 | 13a, 14 |
| 11 | 1 |
| 12 (other documents, mockup) | 15a, 16 |
| 13 (edge cases) | the owning task's tests: no answer 7, 8; no report 9, 12f, 13; wrong count 9, 12d; got none 9a; didn't go 9, 10; address missing 6, 9a; sheets held 5b, 7a; several spots 5; cancel 5a, 12c, 12h; two people one row 4c; copied row 4a; no open row 4b; runner has them 12; mode change 12i; fallback 6a; no row ID 12g; Dennis typed 4, 9; Retriever typed 9; petition off 2, 13 |
| Delivery (build migrations) | 15a |

**Gaps.** None without a task. Choices the plan makes where the spec is silent, each recorded in Task 16's decisions: `sheet_stack.unlinked_at` (how "until Link again" is kept), `change.sheet_log_kept` (how the Undo item is found), `org.sync_since` (how "earlier writes no longer count" is known), "Keep it" detaching the cancelled booking's plan from the stack, a `no-row` answer held rather than retried, Updates kinds `coming` and the ids `sheetlog-words:` and `run-suggested:` (the spec names the words, not the ids), new job pages (`/petition/giver`, `/petition/collector`, `/petition/count`, `/people/<key>/sheets`, `/people/<key>/report`, `/messages?only=`) so every G15 job key has a page to open, and the migration script skipping Netlify previews even with a `DATABASE_URL`.

**Type consistency.** `queueSheetLog`, `syncStack`, `knownCell`, `lastAppValue`, `replaceUntried`, `releaseLink`, `workbookGivers`, `workbookCollectors`, `saveSheetPlan`, `markAssigned`, `confirmOwn`, `saveReport`, `saveWayBack`, `saveBlank`, `nameCollector`, `receiveSigned`, `gotBlank`, `keeperReceived`, `chooseCount`, `stopOf` and `pipeline` are each defined once, in the task whose Interfaces name them, and used by those names after.
