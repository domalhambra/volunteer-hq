# Sheets at Sign-up and the After-event Report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ask a volunteer about petition sheets when they book, with a return plan filled in for them; ask them after the shift how it went, how many signatures, and how the signed sheets get back; turn every answer into one job for the organizer and, for a synced group, into cells on the booking's own Shifts row and on each stack's Sheet log row (spec W3); then (a phase that can be cut) give the organizer a Pipeline page and the same stop marker across the site.

**Architecture:** Two new app-own tables, `sheet_plan` and `shift_report` (one row per booking each), and two `org` settings. Pure rules and words in a new module under `src/lib/schedule/`; the saving and the per-mode effects in new modules under `src/lib/server/app/`; two helpers that queue workbook cells through the existing outbox (`src/lib/server/sync/outbox.ts`): one for a booking's own Shifts row (With circulator) and one for a stack's Sheet log row, found or claimed by its hidden ID. The volunteer's screens are new pages under `src/routes/(public)/v/[token]/`, one form per step, no script. The person's stop on the line is derived (`stopOf`), never stored.

**Tech Stack:** SvelteKit 2 / Svelte 5 (runes), Drizzle on Postgres (PGlite in tests), Vitest. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-05-sheets-at-sign-up-and-after-event-report-design.md`. Section numbers below are the spec's. The Pipeline mockup (Task 14 and 15) will be committed at docs/superpowers/mockups/2026-12-05-pipeline/s/proposed-pipeline.html.

**Builds on:** `main` with the screen review work merged (branch `claude/funny-allen-7yeyf9`): the `answerer` guard in `src/lib/server/app/guard.ts`, `NeedKind` and the Updates groups in `src/lib/schedule/needs.ts`, the own link's several-spots form and its OpenSpots component, the Today bands in `src/lib/components/TodayBoard.svelte`, the Menu and tag classes, and Task 12's "What happens next" and contact settings. If that work is not merged when this starts, branch from it. New files are named in plain text below because they do not exist yet.

## Global Constraints

- Body text 18 px or larger; controls 36 px or taller; Atkinson Hyperlegible. Every pressable thing is raised metal (screen review change 38); status words and tags stay flat.
- One primary action per screen. Equal choices (the sheets answers, Did you go) are row keys with no primary.
- Colors only from `src/lib/styles/tokens.css`. No hex anywhere else in `src/`.
- Pages render on the server. Every form works without JavaScript: each volunteer step is a POST that redirects to the next.
- No em dashes, no gendered pronouns, no emoji in interface text. Plain words. A count is a field with "A guess is fine."
- Modes: `canChange(mode)` (synced, moved) shows answer keys and the volunteer pages; `appEdits(mode)` (moved) shows keys that change runs, handoffs and the petition record; mirror shows "Change it in the workbook." and no keys. The volunteer pages 404 in mirror, as now.
- A synced group's workbook gets only (spec 5.5, W2, W3):
  - With circulator on the booking's own Shifts row, found by its ID, never once Retriever, In field hands or Validated is filled;
  - the Sheet log cells of W3's table on the stack's own row, found by its hidden ID, or a pre-stamped open row the app claims, or one row the app adds at the foot with its own new ID;
  - every write expecting the cell blank or the app's last value for it. Never ID once set, Status, Signatures counted, Signatures verified or Notes. Never a Shifts Status for a no-show. No new columns on any tab.
- No sending. The app writes messages; a person sends them. Never log a cell value.
- Every group table query goes through `forOrg`. New tables carry `org_id`.
- Real volunteer data never enters the repo. Tests use made-up rows and names.
- Work on a `claude/*` branch. Commit per task. No model identifier in any commit or file.
- `npm test && npm run check && npm run build` pass at the end of every task.

## Review Focus

1. **Synced writes never go over Dennis.** Shifts: With circulator only, on the booking's own row, not when the cell holds a number the app did not write, nor once Retriever, In field hands or Validated is filled. Sheet log: only W3's columns, on the stack's own row; a cell Dennis retyped is never written again on that row; planned columns freeze once their "on" date is filled; a dropped plan blanks only the app's own values. A formula holds the write. Tests in Tasks 4, 4a, 5, 9, 12.
2. **A volunteer's word is never a handoff.** No volunteer action inserts a `handoff` row or sets `retriever`. Only `finishRun`, Got them and `/after` (organizer or runner) do. Test in Task 12.
3. **Mode rules on every screen with answer keys.** Mirror: no keys, "Change it in the workbook."; synced: answer keys and app-only confirmations, workbook edits shown as words to type; moved: everything. Tests in Tasks 6, 7, 8, 10, 12, 14, 15.
4. **Least exposure on the volunteer's pages.** Only their own address, their own count, and the group's drop spots. No other volunteer's name (screen review change 23). The synced fallback never asks about sheets. Test in Task 6.
5. **The derived stop.** Each person is at one stop; an unfinished last shift wins over the next shift; Undo of a save moves the person back. Test in Task 13.

---

## Phase A: Records and rules

### Task 1: Tables, settings columns and the migration

**Files:**
- Modify: `src/lib/server/db/schema.ts`
- Create: the migration under `drizzle/`, by `npm run db:generate` (next number after the screen review's)
- Test: `tests/db/scoping.test.ts`

**Interfaces:**
- Produces: `sheet_plan` and `shift_report` exactly as spec section 11, each with `own()` columns and a unique index on `(org_id, booking_key)` named `sheet_plan_org_booking_idx` and `shift_report_org_booking_idx`.
- Produces: `org.drop_spots` (`jsonb`, `$type<{ name: string; taker: string | null }[]>()`, not null, default `[]`; `taker` a member's email, spec S10) and `org.print_own` (boolean, not null, default false).
- Produces: `sheet_plan.sheet_log_id` (text, nullable: the stack's Sheet log row ID once one is found or claimed, spec W3) and `sheet_plan.collector` (text, nullable: who picks up or takes the sheets, S10), `collect_on` (text date, nullable).
- Produces: `sheet_log_open` (`own()` columns, `sheet_id` text not null, `row` integer not null, unique `(org_id, sheet_id)`): the pre-stamped Sheet log rows with an ID and nothing typed, replaced on each good synced read (Task 4a).
- Produces, for the runner work the spec added (G13, G14, G18, S11): `sheet_run.runner` nullable, `sheet_run.taken` (integer, nullable), `sheet_run.flag` (text, nullable: `cancelled`, `moved:<date>`, `not_come`), `shift_report.count_final` (integer, nullable), `shift_report.count_from` (text enum `report`, `run`, `other`, nullable), and the table `run_suggestion` exactly as spec section 11.
- Produces: exported types `SheetHas = 'have' | 'print' | 'pickup' | 'dropoff' | 'unsure'`, `ReturnHow = 'pickup' | 'dropoff' | 'handover' | 'later'`, `ReportReturn = 'pickup' | 'dropoff' | 'handover' | 'keep' | 'none' | 'unsure'`.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/db/scoping.test.ts
test('sheet_plan and shift_report carry org_id and refuse an unscoped insert', …);
// forOrg(db, a).insert(schema.sheet_plan, {...}) then forOrg(db, b).select(schema.sheet_plan) → []
test('one sheet_plan per booking in a group', …);
// second insert with the same booking_key in the same org rejects; in another org it is fine
test('sheet_log_open and run_suggestion carry org_id', …);
test('a run can exist with no runner', …); // insert sheet_run with runner null succeeds (S10, S11)
test('a new group has no drop spots and printing off', …);
// makeOrg → org.drop_spots toEqual([]), org.print_own toBe(false)
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/db/scoping.test.ts`
Expected: FAIL (no such table).

- [ ] **Step 3: Implement.** Add the tables after `sheet_run`, the two `org` columns after `setup_form_url`. Run `npm run db:generate`, read the SQL, and keep it to the four `CREATE TABLE` (`sheet_plan`, `shift_report`, `sheet_log_open`, `run_suggestion`), their unique indexes, the two `ALTER TABLE org`, and the `sheet_run` changes (runner drops NOT NULL; `taken` and `flag` added).

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Sheet plans, shift reports, open Sheet log rows and run suggestions: tables and group settings"
```

### Task 2: Sheet and report words and rules (pure)

**Files:**
- Create: src/lib/schedule/sheets.ts (new)
- Test: tests/schedule/sheets.test.ts (new)

**Interfaces:**
- Produces: `sheetLine(plan: PlanLike | null, today: string): string` (spec 5.6): `"Has sheets, about 20"`, `"Prints their own, about 15"`, `"Will pick up 30 sheets, office front desk, Friday after 5"`, `"Needs a drop-off, 40 sheets, 12 Sample St NE, by Thursday"`, `"No answer yet"`.
- Produces: `returnLine(how, where, when?): string | null`: `"After: pick up from 12 Sample St NE"`, `"After: drops them at the office front desk"`, `"After: hands them to the organizer at the shift"`, `"After: decides after the shift"`; null when `how` is null.
- Produces: `returnDefault(plan: { has; deliver_to; pickup_at }, homeAddress: string | null): { how: ReturnHow; where: string | null }` (P3): dropoff → pickup at `deliver_to`; pickup → dropoff at `pickup_at` (null where when none); have or print → pickup at the home address, else `later`; unsure → `later`.
- Produces: `sheetTag(input: { plan; sheetsOut: number; runPlanned: boolean; setupOnFile: boolean | null; hasAddress: boolean; shiftDate: string; today: string }): { words: string; tone: 'ready' | 'set' | 'ask' | 'act' }` with the table in spec 8.1. `tone` maps to success, azurite, limonite, danger.
- Produces: `sheetsAssigned(input: { plan; sheetsOut: number; runPlanned: boolean }): boolean` (spec 10.2 rule 2).
- Produces: `sheetsGaps(input: { sheets: number | null; deliverTo: string | null; phone: string | null; email: string | null; setupOnFile: boolean | null; synced: boolean }): string[]` (S2), each a sentence: `"No sheet count."`, `"No address to deliver to."`, `"No phone or email."`, `"Setup form not on file."`.
- Produces: `reportNext(r: ReportLike | null, holdsSheets: boolean, petitionOn: boolean): 'went' | 'count' | 'place' | 'back' | 'done'` (spec 6.2 order; petition off skips count and back).
- Produces: `returnPlanned(input: { how: ReportReturn | null; where: string | null; when: string | null; run: { runner: boolean; date: string | null } | null; spotTaker: string | null; collector: string | null; handoverToMember: boolean; synced: boolean; logRunner: boolean }): { planned: boolean; gap: string | null; needsCollector: boolean }` (spec 9.1, S10): planned only with a named collector and a time. Pickup: a run with a runner and a date (moved) or `logRunner` (synced). Drop-off: a place, a time, and `spotTaker` or `collector`. Handover: `handoverToMember`, else needs a collector. `unsure` or null is never planned. `gap` is the stop 5 words: "Said pickup, no time set", "Nobody to pick up yet", "Nobody to take them at <place>", "With <name>, nobody to collect yet", "No way back yet".
- Produces: constants `LATE = { notCalledDays: 3, sheetsSoonDays: 3, noReportDays: 2, noTimeDays: 1, noCollectorDays: 1, returnOverdueDays: 1 }` (spec Q8).

- [ ] **Step 1: Write the failing tests**

```ts
test('sheetLine words every answer', …); // five cases above; 'have' with null sheets → "Has sheets"
test('the return default follows how the sheets came', …);
// dropoff at "12 Sample St NE" → { how: 'pickup', where: '12 Sample St NE' }
// pickup at "Office front desk" → { how: 'dropoff', where: 'Office front desk' }
// have, home null → { how: 'later', where: null }
test('a tag turns red three days before the shift with no answer', …);
// plan null, shiftDate today+3 → { words: 'Shift soon, no sheets', tone: 'act' }; today+4 → { 'No sheets assigned', 'ask' }
test('Setup form not on file is red before any answer', …); // setupOnFile false → tone 'act'
test('assigned by the record, a planned run, or the organizer', …);
// sheetsOut 10 → true; runPlanned → true; assigned_at set → true; have with nothing → false
test('a return is planned only when a named collector will take the sheets', …); // spec S10
// pickup, address, when 'Sunday', no run → not planned, gap 'Nobody to pick up yet', needsCollector true; a run with a runner and a date → planned
// pickup, address, no when, no run → not planned, gap 'Said pickup, no time set'
// dropoff 'Office front desk', when 'Thursday', spot taker set → planned; no taker and no collector → gap 'Nobody to take them at Office front desk'
// handover to a member → planned (S7); to 'Casey' not a member → gap 'With Casey, nobody to collect yet'; unsure → gap 'No way back yet'
// synced pickup with when, logRunner false → not planned; logRunner true → planned
test('the gaps name what Lea needs on record', …);
// all null, synced → four sentences in order; moved ignores setupOnFile
test('report steps skip the count and the way back when the petition is off', …);
test('a volunteer who got none and holds no sheets is done after the place', …);
test('no word in sheets.ts carries an em dash', …); // read the source, expect no U+2014 character
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/schedule/sheets.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement.** Dates in words come from `src/lib/schedule/dates.ts` (`shortDateWords`, weekday words). No database import in this module.

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Sheet and report words: the line, the default way back, the tag, the gaps"
```

### Task 3: Settings, where to drop sheets and printing your own

**Files:**
- Modify: `src/lib/server/app/settings.ts`, `src/routes/(app)/settings/+page.server.ts`, `src/routes/(app)/settings/+page.svelte`
- Test: `tests/routes/app.test.ts`

**Interfaces:**
- Produces: form action `sheets` on Settings, guarded by `organizer` (every mode: these are the app's own), saving `drop_spots` (up to 5 rows of a name field and a "Who takes sheets here" member select; names trimmed, blank rows dropped, each at most 120 characters; a taker not a member of the group refused) and `print_own` ("1" or absent). History line "Drop spots saved." Undo works.
- Produces: the section "Petition sheets" (petition on only) with the label "Where volunteers can drop signed sheets (up to 5)", the hint "For example: Office front desk, weekdays 9 to 5", and the switch key "Volunteers may print their own sheets".

- [ ] **Step 1: Write the failing tests**

```ts
test('Settings saves up to five drop spots, each with its taker, and the print switch', …);
// six rows posted, one blank → drop_spots length 5; " Sample library  " → name "Sample library"; taker a member's email kept, taker not a member → refused
test('a viewer cannot save drop spots', …); // 403
test('the Petition sheets section shows only with the petition on', …);
test('drop spots save in mirror mode too: they are the app\'s own', …); // mirror org, organizer → 303, saved
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/routes/app.test.ts -t "drop spots|print switch|Petition sheets section"`
Expected: FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Settings: where volunteers drop signed sheets, and printing their own"
```

### Task 4: With circulator on a synced booking's own Shifts row

**Files:**
- Modify: `src/lib/server/sync/outbox.ts`
- Test: `tests/sync/outbox.test.ts`

**Interfaces:**
- Produces: `queueOwnRow(t: Db, orgId: string, bookingKey: string, cells: { 'With circulator': string }): Promise<{ queued: string[]; skipped: { header: string; why: 'not-synced' | 'no-row-id' | 'typed-by-hand' | 'retrieved' }[] }>`. Inside the caller's transaction:
  - not a synced group → skipped `not-synced`, nothing queued;
  - the booking has no row ID (`rowIdOf`) → `no-row-id`;
  - `booking.retriever`, In field hands or Validated filled on the row → `retrieved` (spec W2: a later write would count the same signatures twice on Home);
  - the current cell (the last read's `import_row` cell for that ID, else the mirrored value) is non-blank and differs from the value of the last write the app queued for that row and header → `typed-by-hand`;
  - otherwise queue one `update` on tab Shifts for that row, `expect` the header blank or the app's last value. A pending write for the same row and header with `tries` 0 replaces its `cells` instead of adding a write.
- Produces: `lastAppValue(t, orgId, tab: string, sheetId, header): Promise<string | null>` (shared with Task 4a).
- Consumes: `queueWrite`, `identityOf` (identity check is kept as it is).

- [ ] **Step 1: Write the failing tests**

```ts
// tests/sync/outbox.test.ts, with the synced made-up workbook used by tests/app/book-synced.test.ts
test('a count is queued on the booking\'s own row only', …);
// queueOwnRow(…, AVERY_BOOKING, { 'With circulator': '34' }) → one sheet_write: tab 'Shifts', sheet_id = Avery's row ID, cells { 'With circulator': '34' }, expect includes 'With circulator': ''
test('a number Dennis typed is never written over', …);
// read with With circulator 30 on Avery's row → skipped [{ header: 'With circulator', why: 'typed-by-hand' }], no write
test('the app\'s own earlier value is not typed-by-hand', …);
// queue 34, drain (fake writer lands), read back 34, queue 36 → queued, expect { 'With circulator': '34' }
test('nothing is queued once Retriever, In field hands or Validated is filled', …); // each alone → why 'retrieved'
test('three quick changes send one write', …); // queue '30', '32', '34' before a drain → 1 pending write, cells '34'
test('a formula in With circulator holds the write', …); // fake writer answers 'formula' → held_at set, listed in writeProblems
test('moved and mirror groups queue nothing', …); // skipped not-synced, zero sheet_write rows
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/sync/outbox.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement.** Do not change `IDENTITY` for Shifts, the drain, or the writer. No new Shifts headers (spec W1 is superseded).

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Sync: With circulator on a booking's own Shifts row, never over a typed number"
```

### Task 4a: A stack's Sheet log row (spec W3)

**Files:**
- Create: src/lib/server/sync/sheetLog.ts (new)
- Modify: `src/lib/server/sync/outbox.ts` (`IDENTITY` gains `'Sheet log': ['Circulator']`), `src/lib/workbook/read.ts` (keeps the open Sheet log row IDs), `src/lib/server/mirror/store.ts` (replaces `sheet_log_open` on a good read)
- Test: tests/sync/sheetLog.test.ts (new), `tests/workbook/read.test.ts`

**Interfaces:**
- Produces: `SHEET_LOG_PLANNED = ['Circulator', 'Sheets', 'Plan to deliver', 'Who delivers', 'Deliver to', 'Due back', 'Who picks up', 'Pick up at', 'Petition Keeper'] as const`, `SHEET_LOG_REPORT = ['Signatures reported', 'Reported on'] as const`, `SHEET_LOG_ON = ['Delivered on', 'Picked up on', 'Keeper received on'] as const`, and `FREEZES: Record<string, string>` (each planned column to the "on" column that freezes it: Plan to deliver, Who delivers, Deliver to → Delivered on; Due back, Who picks up, Pick up at → Picked up on; Petition Keeper → Keeper received on; Circulator, Sheets → Delivered on). Any other header is refused by the type.
- Produces: `queueSheetLog(t: Db, orgId: string, planId: string, cells: Partial<Record<SheetLogHeader, string>>, opts?: { clear?: boolean }): Promise<{ sheetId: string | null; queued: string[]; skipped: { header: string; why: 'not-synced' | 'typed-by-hand' | 'frozen' | 'no-row' }[] }>`. Inside the caller's transaction:
  - not a synced group → `not-synced`;
  - the plan has no `sheet_log_id`: take the first `sheet_log_open` row not held by another plan (lowest `row`), set `sheet_log_id`, and queue an `update` on it; with none, queue one `append` on tab Sheet log with a new ID from `newSheetId()` in the ID column, and set `sheet_log_id` to it (spec Q19); `clear` with no row → `no-row`, nothing queued;
  - a planned header whose "on" column (`FREEZES`) is filled on the row → `frozen`;
  - a cell non-blank and different from `lastAppValue(t, orgId, 'Sheet log', id, header)` → `typed-by-hand`, and that header is never queued again for that row (the check repeats on every call, since the cell keeps Dennis's value);
  - `clear: true` (S11, a dropped plan): queue blanks only for cells still equal to the app's last value, and when the row then holds nothing the app did not write, clear `sheet_log_id` so the row is open again; never blank ID;
  - otherwise one `update` per call for all its cells, each `expect` blank or the app's last value; a pending untried write for the same row replaces its cells.
- Produces: `sheetLogDiffers(db, orgId): Promise<{ planId; header; app: string; workbook: string }[]>` for the Updates item "The Sheet log has other words for Rowan's stack: Who delivers reads Morgan, the app planned Alex."
- Produces: the reader's `ReadOk.openSheetLogIds: { sheetId: string; row: number }[]`: Sheet log rows with an ID and every other typed column blank (today read as blank and skipped, `src/lib/workbook/shape.ts`).
- Consumes: `queueWrite` (its `append` kind, as a reopened Shifts row uses), `lastAppValue` (Task 4), `newSheetId` (`src/lib/server/sync/sheets.ts`).

- [ ] **Step 1: Write the failing tests**

```ts
// tests/sync/sheetLog.test.ts, with a made-up synced workbook whose Sheet log has two pre-stamped open rows
test('a new stack claims the first open row and writes the planned cells', …);
// queueSheetLog(plan, { Circulator: 'Rowan Example', Sheets: '40', 'Plan to deliver': '2026-12-10', 'Who delivers': 'Alex Sample', 'Deliver to': '12 Sample St NE' })
// → plan.sheet_log_id = first open ID; one update on tab 'Sheet log' with those cells, each expecting ''
test('a second stack takes the next open row, never one another plan holds', …);
test('with no open row left, one row is added at the foot with its own new ID', …); // kind 'append', cells.ID set, plan.sheet_log_id equals it
test('a plan change rewrites the app\'s own values', …); // Who delivers Alex → Morgan: expect 'Alex Sample'
test('a cell Dennis typed is never written over, and Updates says so', …);
// read Who delivers 'Casey Mock' → skipped typed-by-hand; sheetLogDiffers lists it with app 'Alex Sample'
test('planned columns freeze once their on date is filled', …); // Delivered on read as 2026-12-10 → Who delivers skipped 'frozen'
test('the report fills Signatures reported and Reported on', …);
test('a dropped plan blanks only the app\'s values and frees the row', …);
// Dennis typed Notes → Notes untouched (never written), app cells blanked, sheet_log_id kept because Notes is not blank
test('ID once set, Status, Signatures counted, Signatures verified and Notes are never written', …); // the type refuses them; a runtime call with them throws
test('a formula cell holds the write and lists it on Problems', …);
test('moved and mirror groups queue nothing', …);
// tests/workbook/read.test.ts
test('a Sheet log row with only an ID is listed as open, not as a stack', …);
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/sync/sheetLog.test.ts tests/workbook/read.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** with `forOrg` on every query. Log tab names, row numbers and counts only, never a cell value.

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Sync: each stack's Sheet log row, claimed by hidden ID, never over what Dennis typed"
```

---

## Phase B: Sheets at sign-up

### Task 5: Saving a sheets plan

**Files:**
- Create: src/lib/server/app/sheetPlan.ts (new)
- Modify: `src/lib/server/app/book.ts` (Put me back copies the plan)
- Test: tests/app/sheetPlan.test.ts (new)

**Interfaces:**
- Produces: `saveSheetPlan(db, orgId, by: string, bookingKeys: string[], a: { has: SheetHas; sheets: number | null; deliverTo: string | null; pickupAt: string | null }): Promise<{ ok: true; words: string; change: string } | { ok: false; why: string }>`. One `sheet_plan` per booking (insert or update), `answered_at` now. Refuses `dropoff` with a blank `deliverTo` ("We need an address to bring them to."), `print` when `org.print_own` is false, a booking not holding a spot, and a mirror group. Sets the return default (`returnDefault`) when the plan has no return yet. In a moved group, `pickup` and `dropoff` add or update one `sheet_request` keyed `app:plan:<person key>` (sheets_needed, home_address from deliver_to, who_delivers "Volunteer picks up" for pickup), so the existing waiting list and `petitionNeeds` see it. In a synced group nothing is written yet: a stack starts on the Sheet log when a giver is named (`markAssigned` below).
- Produces: `saveReturn(db, orgId, by, bookingKeys, r: { how: ReturnHow; where: string | null })`. Refuses `pickup` with no where and no address on People. Nothing is written to the workbook until a collector is named (Task 12).
- Produces: `markAssigned(db, orgId, by, bookingKey, giver: { kind: 'spot' | 'member' | 'own'; who: string | null; day: string | null })` sets `assigned_at`, `assigned_by`, `giver_kind`, `giver` (spec G8; a runner is named by planning the run); refuses a missing giver; history "Sample Tenants Union hands Jules the sheets." Synced: queues the stack's planned cells through `queueSheetLog` (Circulator, Sheets, Plan to deliver, Who delivers, Deliver to). A giver the workbook already names (Who delivers on the person's open Sheet log row, else `booking.deliverer`) is read as `giver` without a write (spec G8).
- Produces: `plansFor(db, orgId, personKey): Promise<SheetPlanRow[]>`.
- Consumes: `queueSheetLog` (Task 4a), `returnDefault`, `sheetLine`, `returnLine` (Task 2).

- [ ] **Step 1: Write the failing tests**

```ts
test('one answer saves a plan on each booking taken together', …); // two keys → two rows, same has and sheets
test('a second answer replaces the first, with Undo', …); // undo restores has 'have'
test('a drop-off needs an address', …); // why "We need an address to bring them to."
test('printing your own is refused unless the group allows it', …);
test('the return default is filled in from how the sheets come', …); // dropoff at X → return_how 'pickup', return_where X
test('moved: a drop-off joins the waiting list once per person', …);
// two bookings → one sheet_request 'app:plan:<person>', petitionNeeds has `petition-deliver:app:plan:<person>`
test('synced: the answer alone writes nothing to the workbook', …); // zero sheet_write rows, zero sheet_request rows with key app:plan:*
test('synced: naming a giver starts the stack on the Sheet log', …);
// markAssigned(member 'Sample Tenants Union', day 2026-12-10) → one Sheet log write: Circulator, Sheets '40', Plan to deliver, Who delivers 'Sample Tenants Union', Deliver to
test('synced: a giver already typed in Who delivers is read, not written', …);
test('mirror refuses', …);
test('Put me back carries the plan to the new booking', …); // cancel, putback → plan on the new key with the same has
test('no handoff is written by a plan', …); // handoff count unchanged
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/app/sheetPlan.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** inside `inGroup`, with `insertTracked` / `updateTracked`. Flush the outbox after commit the way `placePerson` does (`flush` in `book.ts`; export it if needed).

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Sheet plans: save the answer and the way back, per mode"
```

### Task 6: The volunteer's sheets screens

**Files:**
- Create: src/routes/(public)/v/[token]/sheets/+page.server.ts and +page.svelte (new)
- Modify: `src/routes/(public)/v/[token]/+page.server.ts` (the `take` redirect; each shift's tag and Change key), `src/routes/(public)/v/[token]/+page.svelte`
- Modify: `src/routes/(public)/join/[slug]/+page.server.ts`, `src/routes/(public)/join/[slug]/+page.svelte` (moved fieldset; synced booked line)
- Test: `tests/routes/personLinks.test.ts`, `tests/routes/join.test.ts`

**Interfaces:**
- Produces: `/v/<token>/sheets?booking=<k>&booking=<k>&step=has|details|back`. Load checks every booking is this person's and holds a spot (else 404 "That shift is not yours."). Actions `has`, `details`, `back`, each redirecting to the next step, and `back` to `/v/<token>?done=<words>`. Words exactly as spec 5.2.
- Produces: after a successful `take` with the petition on, redirect to `/v/<token>/sheets?booking=…` for the bookings just made; petition off keeps the current redirect.
- Produces: on `/v/<token>`, each shift line shows `sheetLine` and a row key "Change" (or "Tell us about sheets" with no plan).
- Produces: on `/join/<slug>` (moved, petition on), the fieldset "Petition sheets (if you picked a spot)" with the four answers and the address under "Please drop some off"; its answer is saved for each booked spot by `saveSheetPlan`. The synced fallback's booked page adds "Your organizer will ask about petition sheets when they check the booking." and never shows the question.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/routes/personLinks.test.ts
test('taking spots with the petition on goes to the sheets question', …); // 303 location /v/<t>/sheets?booking=…
test('the question offers four answers and printing only when allowed', …); // "I'll print my own" absent with print_own false
test('a volunteer with sheets on record sees the count first', …); // "Our record says you have 10 sheets."
test('a drop-off prefills the address on People and requires one', …); // empty "Somewhere else" and no People address → 400 "We need an address to bring them to."
test('the way back is preselected from the answer', …); // dropoff → checked "Pick them up from me at 12 Sample St NE"
test('Skip this saves the answer without a way back', …);
test('after Save the own link says what happens to the sheets', …); // "Thank you. Sheets: we drop about 10 at …"
test('another person\'s booking key is refused', …); // 404
test('synced: the screens work and write nothing to the workbook', …); // zero sheet_write rows after every step
test('mirror: the sheets page is not found', …); // 404
test('the page has no other volunteer\'s name and no primary key on the answer screen', …);
// tests/routes/join.test.ts
test('the moved sign-up saves one sheets answer for every spot picked', …);
test('the synced fallback never asks about sheets', …); // no "Do you have petition sheets"; booked page has the organizer line
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/routes/personLinks.test.ts tests/routes/join.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement.** Row keys are `Button variant="row"` submit buttons with `name="has" value=…`. Each step's page title names the step. Check at 390 px: no sideways scroll.

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Own link: ask about sheets after booking, with the way back filled in"
```

### Task 7: Sheet tags, the person page panel, and the reminder line

**Files:**
- Create: src/lib/components/SheetTag.svelte (new)
- Modify: `src/lib/server/app/schedule.ts` (each person on a shift carries `sheet: { words; tone } | null` when the petition is on), the schedule day view, `src/routes/(app)/people/[key]/+page.server.ts`, `src/routes/(app)/people/[key]/+page.svelte`
- Modify: `src/lib/schedule/messages.ts`, `src/lib/server/app/outbox.ts` (reminder sheets line)
- Test: `tests/app/schedule.test.ts`, `tests/routes/app.test.ts`, `tests/schedule/messages.test.ts`

**Interfaces:**
- Produces: `SheetTag.svelte` props `{ words: string; tone: 'ready' | 'set' | 'ask' | 'act' }`, a flat `.tag` with the tone's wash and ink.
- Produces: the person page panel "Petition sheets" (spec 8.2): one line per shift ahead with tag, return line and the stop key; "What <first> has"; the last report; folds "Answer for <first>" and "Enter <first>'s report" (the second is wired in Task 12). Form actions `sheets` and `assigned`, guarded by `answerer`.
- Produces: `reminder()` takes `sheets?: string | null` and adds the line from spec 7 after the shift block.

- [ ] **Step 1: Write the failing tests**

```ts
test('the schedule day shows the sheet tag after the status word', …); // "Tentative" then "No sheets assigned"
test('no tag shows with the petition off', …);
test('the person page panel lists each shift ahead with its tag and return line', …);
test('Answer for Finley saves a plan with the member as author', …); // answered_by member email; history "Answered for Finley by …"
test('mirror: the panel has no keys and says Change it in the workbook', …);
test('synced: Answer for Finley and Sheets are assigned work; Log sheets is shown as words to type', …);
test('moved: Yes, Avery has 20 writes one Blank sheets delivered handoff (Already had them, 20) with Undo', …); // one press; tag reads "Says they have sheets" in limonite until then
test('moved: A different number opens the handoff form prefilled', …); // href /petition/handoff?person=…&kind=dropped-off&sheets=20
test('the reminder says how sheets reach the volunteer', …); // drop-off planned → "Avery drops off 40 sheets at 12 Sample St NE on Thursday."
test('with no answer the reminder asks, with the link only when there is one', …);
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/app/schedule.test.ts tests/routes/app.test.ts tests/schedule/messages.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Sheet tags on every booking, the person's sheets panel, and the reminder's sheets line"
```

### Task 8: Who has sheets in pipeline order, the delivery gate, Updates

**Files:**
- Modify: `src/lib/server/app/petition.ts` (`planRun` gate; `petitionState` adds `toArrange`), `src/routes/(app)/petition/sheets/+page.server.ts`, `src/routes/(app)/petition/sheets/+page.svelte`, `src/routes/(app)/petition/plan/+page.server.ts`
- Modify: `src/lib/server/app/needs.ts`, `src/lib/schedule/needs.ts` (kind `sheets`)
- Test: `tests/app/petition.test.ts`, `tests/schedule/needs.test.ts`, `tests/routes/app.test.ts`

**Interfaces:**
- Produces: `petitionState(...).toArrange`: bookings in the next 7 days whose sheets are not assigned, soonest first, each `{ bookingKey; personKey; name; shift; tag; returnLine; gaps: string[] }`.
- Produces: `planRun` refuses a delivery whose `sheetsGaps` is not empty: `{ ok: false, why: 'Not yet: Rowan has no address on file. Add it, or ask Rowan.' }` (the first gap, named). `logHandoff` is never refused.
- Produces: the sections "Before shifts: sheets to arrange · <n>", then "After shifts: signatures to collect · <n>" (the built still-out list; grouped in Task 12), then "Drop-offs to expect · <n>" (Task 12), above the holders. Synced rows show the Sheet log words to type and "Sheets are assigned".
- Produces: `NeedKind` gains `'sheets'`; items `sheets-none:<booking>` and `sheets-unlogged:<person>` with the words in spec 8.4; Updates heading "Sheets to arrange · <n>".

- [ ] **Step 1: Write the failing tests**

```ts
test('sheets to arrange lists the next 7 days, soonest first, without people whose sheets are assigned', …);
test('planning a delivery with no address is refused and says what is missing', …);
test('logging a handoff with no address on file is saved and flagged on the person page', …); // "Gave sheets with no address on file"
test('a missing return plan does not block a delivery', …); // ok, amber "No return plan yet"
test('a Has sheets claim with none on record is an Updates item, never a handoff', …);
test('sheets-none appears three days before the shift', …);
test('mirror: the page has no arrange keys', …);
test('synced: rows show the Sheet log words and Sheets are assigned; no Plan the drop-off', …);
test('moved: Plan the drop-off opens the plan form prefilled', …); // kind=delivery, person, where, sheets
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/app/petition.test.ts tests/schedule/needs.test.ts tests/routes/app.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement.** The holders list and planned runs keep their markup below the new sections (spec 8.3).

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Who has sheets starts with sheets to arrange; no delivery planned without Lea's record"
```

---

## Phase C: The after-event report

### Task 9: Saving a report

**Files:**
- Create: src/lib/server/app/report.ts (new)
- Test: tests/app/report.test.ts (new)

**Interfaces:**
- Produces: `reportDue(db, group, personKey, now): Promise<{ bookingKey; shift: PublicShift; started: boolean }[]>`: this person's bookings whose shift ended in the last 14 days (or started today), that held a spot, with no finished report, oldest first.
- Produces: `saveReport(db, orgId, by, bookingKey, step: 'went' | 'count' | 'place' | 'back' | 'places', values)`. `went` makes the row and sets `booking.attendance` (`showed` or `no-show`). `count` sets `signatures`, `booking.signatures`, `booking.with_circulator` (moved), and for synced also queues 'With circulator' through `queueOwnRow` and, when the person's stack has a Sheet log row, Signatures reported and Reported on through `queueSheetLog`; a `typed-by-hand` skip makes the item `count-differs:<booking>`. `back` sets the way back (nothing to the workbook until a collector is named); a pickup with no where and no People address is refused ("We need an address to come to."). Reaching `back` (or `place` when nothing is held) sets `finished_at` and `booking.after_done`. Refuses changes once the signatures are back (`retriever` filled, or a done pickup run for the person after the shift): "Those signatures are back. Ask your organizer to change the count."
- Produces: `holdsSheets(db, orgId, personKey): Promise<boolean>` (sheets out on record, or a plan of have or print).
- Consumes: `queueOwnRow` (Task 4), `queueSheetLog` (Task 4a).

- [ ] **Step 1: Write the failing tests**

```ts
test('the first answer makes the report and the attendance', …); // went no → attendance 'no-show', no write queued
test('a count reaches the tally at once in a moved group', …); // with_circulator 34; homeNumbers().total grows by 34; stillOut lists the shift
test('synced: the count is queued for With circulator on the booking\'s own row', …);
test('synced: Dennis\'s typed count wins and an Updates item says so', …); // no write; needsFor has count-differs:<booking>
test('synced: no Status is written for a no-show', …); // zero writes with cells.Status
test('synced: the count also fills Signatures reported and Reported on on the stack\'s Sheet log row', …);
test('I got none saves zero and asks nothing about a way back when nothing is held', …);
test('a pickup with no address is refused', …);
test('reaching the end marks the after-record done', …);
test('the count can change until the signatures are back, then is refused', …);
test('no volunteer step writes a handoff or a Retriever', …); // handoff count and retriever unchanged after every step
test('reportDue lists ended shifts for 14 days, oldest first', …);
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/app/report.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** inside `inGroup`; history lines "Finley went to Sample Farmers Market." and "Finley reported 34 signatures from Sample Farmers Market."

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Reports: went, the count, the place and the way back, saved step by step"
```

### Task 10: The volunteer's report screens

**Files:**
- Create: src/routes/(public)/v/[token]/report/+page.server.ts and +page.svelte (new)
- Modify: `src/routes/(public)/v/[token]/+page.server.ts`, `src/routes/(public)/v/[token]/+page.svelte` (the "How did it go?" panel as the primary when a report is due)
- Test: `tests/routes/personLinks.test.ts`

**Interfaces:**
- Produces: `/v/<token>/report?booking=<k>&step=went|count|place|back|thanks`, the words of spec 6.2 exactly. Actions `went`, `count`, `none`, `place`, `back`, `places`. Each redirects to `reportNext`. `thanks` shows the summary, "What happens next", Go again (up to 3 spots: the same place first when `go_back` is yes or maybe, then the fit rule) with "Take this spot" row keys posting to the own link's `take`, the primary "Pick your next shift", and the places form.
- Produces: on `/v/<token>`, while `reportDue` is not empty, the first panel "How did it go at <place> on <day>?" with the primary "Tell us how it went"; the open spots' button becomes a row key.
- Produces: a booking whose signatures are back shows "Picked up on <day>. Thank you." and no edit.

- [ ] **Step 1: Write the failing tests**

```ts
test('the own link leads with How did it go when a report is due', …); // one primary, "Tell us how it went"
test('Yes, I went then a count then the place then the way back', …); // follow redirects; each page's heading
test('No, I couldn\'t go skips the count and the place', …);
test('the way back is preselected from the sheets plan', …);
test('several volunteers: the thank-you page names no one else', …);
test('Go again offers the same place first when worth going back', …);
test('taking a spot from Go again goes to the sheets question with Has sheets preselected when sheets were kept', …);
test('synced: the report screens work and With circulator is queued', …);
test('mirror: the report page is not found', …); // 404
test('after a pickup the report is read-only', …);
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/routes/personLinks.test.ts -t "report|How did it go|Go again"`
Expected: FAIL.

- [ ] **Step 3: Implement.** Check at 390 px.

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Own link: How did it go, one question at a time, ending with the next shift"
```

### Task 11: The "How did it go?" and "Ask about sheets" messages

**Files:**
- Modify: `src/lib/schedule/messages.ts` (kinds `report`, `sheets`), `src/lib/server/app/outbox.ts` (`reportMessages`), `src/routes/(app)/messages/+page.server.ts`, `src/routes/(app)/messages/+page.svelte`
- Test: `tests/schedule/messages.test.ts`, `tests/routes/app.test.ts`

**Interfaces:**
- Produces: `howDidItGo(o: { bookingKey; personKey; name; email; shift: ShiftFacts; group; link: string | null }): Message` with `about` `report:<booking>`, words of spec 7; with `link` null, the reply wording.
- Produces: `askSheets(o: { bookingKey; personKey; name; email; shift; group; link })` with `about` `sheets:<booking>`.
- Produces: `reportMessages(db, group, now, origin)`: one per person per shift that ended in the last 3 days, not finished, not dismissed; links only when `canChange`.
- Produces: the Messages heading "Signature collection reports to ask for · <n>" under the reminders; the message body says "Your signature collection report takes a minute."

- [ ] **Step 1: Write the failing tests**

```ts
test('the after message carries the volunteer\'s report link', …); // body contains "/report?booking="
test('in mirror the after message asks for a reply and carries no link', …);
test('each person on a shift gets their own after message, never Bcc', …);
test('a finished report or a dismissed message is not offered', …);
test('after 3 days the after message is no longer offered', …);
test('Ask about sheets links the sheets question for that booking', …);
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/schedule/messages.test.ts tests/routes/app.test.ts -t "after message|Ask about sheets"`
Expected: FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Messages: How did it go, and Ask about sheets, each with the volunteer's link"
```

### Task 12: Getting the signatures back

**Files:**
- Modify: `src/lib/server/app/homeNumbers.ts` (`stillOut` rows carry the way back and group), `src/lib/server/app/petition.ts` (`finishRun`; new `gotThem`), `src/lib/server/app/after.ts`, `src/routes/(app)/after/+page.server.ts`, `src/routes/(app)/after/+page.svelte`, `src/routes/(app)/petition/sheets/+page.server.ts`, `src/routes/(app)/petition/sheets/+page.svelte`, `src/routes/(app)/people/[key]/+page.server.ts` (Enter the report)
- Modify: `src/lib/server/app/needs.ts`, `src/lib/schedule/needs.ts` (kinds `reports`, `collect`)
- Test: `tests/app/petition.test.ts`, `tests/app/after.test.ts`, `tests/app/homeNumbers.test.ts`, `tests/schedule/needs.test.ts`, `tests/routes/app.test.ts`

**Interfaces:**
- Produces: `stillOut` rows gain `way: { how; where; when } | null` and `group: string` (the shift plus the way back's where, so one pickup covers several volunteers).
- Produces: `gotThem(db, orgId, by, bookingKeys: string[], counted: number | null)` (moved only): one handoff "Filled sheets dropped off" (or "Filled sheets picked up" for a handover) per person with the count, `retriever` set to the member's name, `with_circulator` moved to `in_field_hands`.
- Produces: `finishRun` for a pickup also sets `retriever` and moves `with_circulator` to `in_field_hands` on that person's shifts dated on or before the run with a count and no retriever (C1); the runner's count, when typed, replaces the volunteer's.
- Produces: `/after` cards show "Finley's signature collection report: …" and prefill from the report; "Handed to you" and "Left at a drop spot" also set the retriever and move the count.
- Produces: "Enter <first>'s report" on the person page, posting through `saveReport` with `answerer`.
- Produces: `nameCollector(db, orgId, by, bookingKey, c: { who: string; where: string | null; day: string | null })` (synced, spec 9 and W3): sets `sheet_plan.collector` and `collect_on`, which `returnPlanned` counts as a named collector (stop 6), and queues Who picks up, Pick up at and Due back through `queueSheetLog`; for a drop spot, Petition Keeper too (G17). The synced collect row's key "Name who picks up".
- Produces: in a moved group nothing is written to a workbook; `planRun`, `finishRun`, `gotThem` and `cantDo` keep the same columns in the app for the export. If a synced group ever gets these presses, `finishRun` (delivery) writes Delivered on, `finishRun` (pickup) Picked up on, `gotThem` from the keeper Keeper received on, and `cantDo` or a dropped plan calls `queueSheetLog(..., { clear: true })`.
- Produces: Updates kinds `reports` ("Signature collection reports to chase") and `collect` ("Signatures to collect"); items `report-missing`, `return-unsure`, `count-differs`, `pickup-unplanned` (spec 8.4).

- [ ] **Step 1: Write the failing tests**

```ts
test('the collect list groups volunteers whose sheets went to one person', …); // "Sample Fair, Saturday: 3 people, about 85 signatures, all with Casey"
test('Got them moves the count to In field hands and keeps the total', …); // homeNumbers total unchanged; stillOut drops the shift
test('a pickup run done takes the person\'s shifts off the still-out list', …);
test('the runner\'s count replaces the volunteer\'s', …);
test('only a runner or an organizer writes a handoff or a Retriever', …); // Review Focus 2: across saveSheetPlan, saveReport, gotThem, finishRun
test('/after is prefilled from the volunteer\'s report', …);
test('report-missing appears 2 days after the shift; pickup-unplanned after 1 day', …);
test('the collect row names what the way back lacks', …); // "Said pickup, no time set" until the volunteer or organizer adds a time; then "Nobody to pick up yet" until a run has a runner (S10)
test('mirror: the collect list has no keys', …);
test('synced: Name who picks up moves the person to stop 6 and writes Who picks up, Pick up at and Due back', …);
test('synced: a drop spot as the way back writes its keeper to Petition Keeper', …);
test('synced: no app press writes Delivered on, Picked up on or Keeper received on', …); // Dennis types them (W3)
test('synced: rows say what to type on Shifts; no Got them, no Plan the pickup', …);
test('moved: Got them and Plan the pickup are on the rows', …);
test('Enter Finley\'s report works in synced and moved, and is refused in mirror', …); // 403 in mirror
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/app/petition.test.ts tests/app/after.test.ts tests/app/homeNumbers.test.ts tests/schedule/needs.test.ts tests/routes/app.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement.** Got them and `/after` remain moved only (`changer`); Enter the report uses `answerer`.

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Signatures back: the way back on every row, Got them, and pickups that move the count"
```

---

### Task 12a: Runs on a runner's own link

**Files:**
- Modify: `src/lib/server/app/petition.ts` (new `openRunsNear`, `takeRun`), `src/routes/(public)/v/[token]/+page.server.ts`, `src/routes/(public)/v/[token]/+page.svelte`, `src/lib/schedule/messages.ts` (`runnerRequest` carries the runner's own link), `src/lib/server/app/needs.ts` (item `run-taken`)
- Test: `tests/app/petition.test.ts`, `tests/routes/personLinks.test.ts`, `tests/schedule/messages.test.ts`

**Interfaces:**
- Consumes: `runners` (petition.ts) for the four-part order; `sheet_run` rows with no runner (spec 9.1, "Nobody to pick up yet").
- Produces: `openRunsNear(db, orgId, personKey, today)`: runs ahead with no runner, the person's part of town first, then next part over, then across town; each `{ runId; kind; date; first; street; area; near: 'same' | 'next' | 'across'; sheets }`, street without the house number (spec G6).
- Produces: `takeRun(db, orgId, personKey, runId)`: sets the runner when the run still has none, inside one transaction; refuses a run already taken ("Someone took that one first.") and anyone not marked `can_run_sheets`.
- Produces: `carrying(db, orgId, personKey): Promise<{ blank: number; signed: { from: string; sheets: number; since: string; due: string }[] }>` (spec G11) and `stockAfter(runs, blank)`: each run ahead with the blank count left before it and `short` (G12).
- Produces: `finishRun` takes `taken: number | null` for a pickup; `chooseCount(db, orgId, by, bookingKey, from: 'report' | 'run' | 'other', n?: number)` sets `count_final` and `count_from` (G13); `gotThem(db, orgId, personKey, runId)` from the volunteer's own link logs the handoff and closes the run (G14); `recommend(db, orgId, byPersonKey, runId, { personKey } | { name, phone }, note)` adds a `run_suggestion` row and an Updates item, and asks or books nobody (G18); `notCome(db, orgId, personKey, runId)` sets the run's `flag` to `not_come`, moves no sheets and raises the red Updates item at once (G14); `cantDo` clears the runner (S11).
- Produces: Updates items `counts-differ`, `run-not-come`, `run-dropped`, `run-flagged` (spec 9.2).
- Produces: the own link of a person with `can_run_sheets` shows "What you're carrying" (G11), "Your runs" (their runs ahead, each with its stock line, Done with a count for a pickup, and I can't do it) and "Sheets to move near you" (the small four-part map and `openRunsNear` rows with "I'll take it"), moved groups only.

- [ ] **Step 1: Write the failing tests**

```ts
test('a runner\'s own link lists their runs and the untaken runs near them, same part first', …);
test('the untaken list shows the street, never the house number', …); // "Mock Ave NE"
test('I\'ll take it sets the runner once; a second taker is told someone took it first', …);
test('a person not marked Can deliver and pick up sees neither panel and cannot take a run', …); // 403
test('a taken run is an Updates item for the organizer, with Undo', …);
test('synced and mirror own links show no runner panels', …);
test('the runner message carries the runner\'s own link', …);
test('a runner sees blank and signed sheets they carry; signed ones stay theirs until Got them from the runner', …); // G11
test('each run shows the stock left before it and a shortfall line', …); // 60 blank, runs 40 then 25 → "Needs 25. After Rowan's drop you have 20. Get 5 more at the office first."
test('Done on a pickup with a different count makes a counts-differ item; totals use the lower until chosen, then the choice', …); // G13: 6 reported, 5 taken → totals 5; choose report → 6; Undo → 5
test('the volunteer\'s I got them logs the handoff and closes the run; They haven\'t come is red on Updates the day after', …); // G14
test('I can\'t do it puts the run back in the open list and the person back a stop', …); // S11
test('a cancelled shift flags its run and deletes nothing', …); // S11
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/app/petition.test.ts tests/routes/personLinks.test.ts tests/schedule/messages.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement.** Everything is moved only (`changer` on the organizer side; the own link checks the mode).

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Runners: their runs and the untaken runs near them on their own link"
```

---

## Phase D: The pipeline (can be cut)

Cutting this phase leaves Phases A to C whole.

### Task 13: Which stop a person is at

**Files:**
- Create: src/lib/schedule/pipeline.ts (new, pure), src/lib/server/app/pipeline.ts (new, loads the records once)
- Test: tests/schedule/pipeline.test.ts, tests/app/pipeline.test.ts (new)

**Interfaces:**
- Produces: `STOPS` (spec 10.1): `[{ n: 1, name: 'Volunteer signed up', next: 'Give them a spot' }, { n: 2, name: 'Volunteer assigned', next: 'Assign someone to give them sheets' }, { n: 3, name: 'Sheets assigned to volunteer', next: 'Volunteers have sheets, last check-in confirmation before they are fully committed' }, { n: 4, name: 'Volunteer committed and with sheets', next: "They're going to the shift; we need their after-shift report and a person assigned to pick their sheets up" }, { n: 5, name: 'After action: Volunteer signature collection report', next: 'We need to have a final confirmation of how the sheets are coming back to the campaign' }, { n: 6, name: 'Sheet return planned', next: 'Confirm our sheet collectors received the sheets, and they are coming back to the campaign now' }, { n: 7, name: 'Signatures collected by campaign', next: 'Book them again' }]`; `stopsFor(petitionOn)` gives the five-stop line when off (stops 3 and 6 drop), renumbered by position, with 'Volunteer committed', 'After action report' and 'Report in' (S8); the loop runs from the last stop back to 2.
- Produces: `stopOf(p: PersonLine, today: string, now: Date): { stop: number | null; since: Date | null; late: string | null; tag: { words; tone }; key: { label; href?; post?; fields? } | null; alsoNeedsSheets: boolean }` from spec 10.2 rules 1 to 4, with stop 5 or 6 decided by `returnPlanned` (Task 2, spec 9.1), and the late rules from `LATE` (Task 2).
- Produces: `pipeline(db, group, now, scope: 'week' | 'everyone'): Promise<{ total: number; late: number; stops: { n; name; next; count; late }[]; people: Map<number, PipelineRow[]>; alsoAt2: PipelineRow[] }>`, rows with a shift at that week's priority place first (`schema.priority`, as `callList.ts` reads it), then soonest shift (spec G3). Keys follow the mode table in spec 10.4.

- [ ] **Step 1: Write the failing tests**

```ts
test('each person is at exactly one stop', …); // made-up crowd: sum of counts = total
test('an unfinished last shift wins over the next shift', …); // ended Sat, no report, booked Tue with no sheets → 5, alsoNeedsSheets true
test('a planned delivery with a runner and a date is assigned', …); // → 3
test('Has sheets with nothing on record stays at 2 until the organizer\'s key', …);
test('confirmed for the next shift is 4; started today with no report is 5', …);
test('confirmed without sheets assigned stays at 2', …); // stop 4 needs both of D4's conditions
test('the shift and its report are one stop: 5 from the start of the shift until the report is in', …);
test('a report in with signatures out and no time for the way back stays at 5', …); // tag 'Said pickup, no time set'
test('the volunteer\'s answer "I\'ll drop them at the office Thursday" moves the person to 6 when the office has a taker, and never past it', …);
test('a pickup with an address and a time and no runner stays at 5, late after 1 day; naming a runner moves it to 6', …); // tag 'Nobody to pick up yet' (S10)
test('a handover to a member is 6 at once; to anyone else it waits at 5 for a collector', …);
test('Undo of the time moves the person back to 5', …);
test('Got them or the run done moves the person to 7', …);
test('got none or did not go goes from 5 straight to 7', …);
test('stops 3 and 4 stay apart: a giver named and not confirmed is 3', …);
test('a giver named and confirmed but not in hand stays at 3; in hand and confirmed is 4', …); // spec G8
test('no key moves a person to 3 without a giver', …); // markAssigned with no giver refuses
test('stop 3 rows carry the giver and the step: Assigned, On the way, In hand', …); // runner said yes → On the way; handoff logged → In hand; a run day passed a day ago with no handoff → late "Late: due <day>, not marked delivered"
test('booking again moves a person from 7 to 2', …);
test('the late rules: 3 days uncalled, shift in 3 days with no sheets assigned, 2 days no report, 1 day with no time or no collector for the way back, 1 day past the planned time', …);
test('Undo of naming the giver moves the person back to 2', …);
test('with the petition off the line has five stops', …);
test('mirror rows carry no keys', …);
test('synced rows carry app-only keys and words to type for workbook edits', …);
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/schedule/pipeline.test.ts tests/app/pipeline.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement.** Read each table once per call (`Promise.all`), as `petitionState` does. No stored stage.

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Pipeline: which of the seven stops each person is at, worked out from the records"
```

### Task 14: The Pipeline page, its tab, and one line on Today

**Files:**
- Create: src/routes/(app)/pipeline/+page.server.ts and +page.svelte (new), src/lib/components/StopDisc.svelte (new), src/lib/components/PipelineDialog.svelte (new, G15)
- Modify: `src/routes/(app)/+layout.svelte` (the Pipeline tab after Schedule, organizers only), `src/lib/components/TodayBoard.svelte` and `src/lib/server/app/today.ts` (one line at the foot)
- Test: tests/routes/pipeline.test.ts (new), `tests/app/today.test.ts`

**Interfaces:**
- Produces: `/pipeline?stop=<n>&scope=week|everyone`, `organizer` guard (a viewer gets 403). The page of spec 10.1 and the mockup: first line, the track of seven stop dropdowns in a well (each a `<details name="stops">` whose `<summary>` is the raised key; open: the people count, the sheets at the stop (G2), the records to fix (G7), the three longest waits with the late ones in red and marked "late", "and <n> more", and the key "Open stop <n>: all <count> people" to `?stop=<n>` ("See all <count> below" on the listed stop); the listed stop has `aria-current` and starts open), the dashed loop line, the open stop's rows (6, then "Show <n> more" as `?all=1`), the "Also needing sheets for a later shift" fold at stop 2, and the closing line with "Go to <n>, <name>".
- Produces: `StopDisc.svelte` props `{ n: number; name: string; sm?: boolean }`, accessible name "Stop 2, Volunteer assigned".
- Produces: `todayBoard` returns `pipelineLate: number`; the panel's foot line "11 people have waited too long somewhere on the line. Open the pipeline", or "Everyone on the line is on time. Open the pipeline". No tile, band or order changes.

- [ ] **Step 1: Write the failing tests**

```ts
test('the Pipeline tab shows for organizers after Schedule', …);
test('seven stops in order, each with its count, next step and late count', …);
test('each stop is a dropdown, one open at a time, working without JavaScript', …); // seven <details> sharing one name; the listed stop open
test('an open stop shows its people, its sheets, the three longest waits and and N more', …);
test('a dropdown row that needs a giver carries Choose who drops them off or Choose who picks up, and other rows carry none', …); // spec G10
test('job keys carry from=pipeline and stop, and a job saved from the Pipeline returns to /pipeline?stop=n at the row', …); // spec G15, works without script
test('job keys are marked to open in the dialog; Open stop, See the day and names are not', …); // data-popup on job keys only
test('the dialog has a title, a Close key, closes on Escape, and keeps focus inside', …); // component test of PipelineDialog.svelte
test('a stop names the records missing what its next step needs, and shows no line when none are', …); // stop 1: 2 no phone or email, 1 no part of town, "Show the 3"; stop 2: no address, no Setup form (synced); stop 4: no line; the tag "No phone or email" on that person's row // late waits carry the word "late"; stop 5 shows sheets in the field and signatures reported, stop 6 sheets to collect, stop 2 sheets needed
test('the loop line runs from 7 back to 2', …); // "From 7, back to 2: 5 people to book again."
test('the open stop 2 heading reads Volunteer assigned: 9 people have a spot and no sheets assigned yet', …);
test('the open stop is pressed in and lists priority-place shifts first, then soonest shift', …);
test('a stop row has one key that moves the person on', …); // stop 2 drop-off → "Plan the drop-off"
test('mirror: no keys, each row says Change it in the workbook', …);
test('synced: Sheets are assigned posts; Plan the drop-off is words to type', …);
test('moved: every key works and the flash names the move', …); // "Saved. Rowan moved to 3 Sheets assigned to volunteer."
test('a viewer cannot open the pipeline', …); // 403
test('the Today panel gains one line and nothing else', …); // tiles and bands equal to before; foot line text
test('no sideways scroll at 390 px', …); // the track stacks into a list under 60rem (CSS check in tests/components/restyle.test.ts rules)
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/routes/pipeline.test.ts tests/app/today.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** following the mockup. Classes and tokens only; no hex.

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Pipeline page: seven stops, who waits at each, one key to move them on"
```

### Task 15: The same marker across the site

**Files:**
- Create: src/lib/components/StopStrip.svelte (new), src/lib/components/NextStop.svelte (new)
- Modify: the People list (`src/routes/(app)/people/+page.server.ts`, `+page.svelte`), the person page, the schedule day, `src/lib/server/app/guard.ts` (`Flash` gains `next`), the actions that move people (sheets, assigned, report, Got them, plan run, log handoff, book), the job screens (Messages, Who has sheets, `/after`, Who to call)
- Test: `tests/routes/app.test.ts`, `tests/components/controls.test.ts`

**Interfaces:**
- Produces: People rows: `StopDisc` beside the name, then the stop's tag and its key as a row key. Person page: `StopStrip` (seven bars, five with the petition off; done filled, current taller) and "<n> <name>. Next: <next>." with "See the pipeline".
- Produces: `Flash.next?: { n: number; name: string; words: string; href: string }`; `stopMove(db, group, personKey, before)` returns the words "Rowan moved to 3 Sheets assigned to volunteer. Next stop: 14 waiting for a check-in." or "Rowan is still at 2 Volunteer assigned: no runner yet."; the flash shows them with the key "Go to <n>".
- Produces: `NextStop.svelte` props `{ n; name; count; href }`, one quiet line at the foot of each job screen.

- [ ] **Step 1: Write the failing tests**

```ts
test('People shows the stop disc beside each name on the line, and none for people off it', …);
test('the person page shows the strip and the next step', …); // seven bars; "2 Volunteer assigned. Next: assign someone to give them sheets."
test('the schedule row shows the sheet tag after the status word', …); // already from Task 7; here with the disc
test('a save that moves a person names the move and offers Go to 3', …);
test('a save that does not move a person says where they still are', …);
test('Undo after a move still works', …);
test('each job screen ends with Next in the pipeline', …); // Messages, petition sheets, after, people/call
test('mirror: discs and strips show, no keys', …);
test('synced: discs, strips and app-only keys show', …);
test('the disc has an accessible name and is not a color-only signal', …);
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run tests/routes/app.test.ts tests/components/controls.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement.** One color for every disc (G1).

- [ ] **Step 4: Run and see them pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "The stop marker on People, the person page and the schedule; every job points to the next stop"
```

### Task 16: Docs and decisions

**Files:**
- Modify: `docs/handbook.md` (asking about sheets, the report, getting signatures back, the Pipeline, and for a synced group which Sheet log cells the app fills and that Dennis's typing always wins), `docs/architecture.md` (the module map: the new modules, tables and routes), `docs/changing-things.md` ("Change the sheets question or the report", "Change the pipeline"), `docs/decisions.md` (a dated section with P1 to P4, S1, S2, W1 (superseded), W2, W3, R1, R2, C1, G1 and the one restructure, each with why and cost if wrong), `PROJECT_CHARTER.md` (status), `docs/superpowers/specs/2026-12-05-sheets-at-sign-up-and-after-event-report-design.md` (status: built)
- Test: `tests/docs.test.ts`

- [ ] **Step 1: Write the docs.** Quote only paths that exist.
- [ ] **Step 2: Run the docs check**

Run: `python3 scripts/docs_check.py --require docs/architecture.md --require docs/changing-things.md --require docs/decisions.md --require PROJECT_CHARTER.md`
Expected: exit 0.

- [ ] **Step 3: Verify**

Run: `npm test && npm run check && npm run build`
Expected: PASS.

- [ ] **Step 4: Look in the preview.** `VHQ_DEV=seeded npm run dev`; open `/v/<a seeded token>` and book a spot, answer the sheets question, then `/pipeline`, at 390 px and wide. `?dev-move` to see moved keys.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "Docs: sheets at sign-up, the report, and the pipeline"
```
