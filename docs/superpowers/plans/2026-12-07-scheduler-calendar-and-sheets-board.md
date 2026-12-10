# The scheduler as a calendar, sheet runs, and the Pipeline board: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the volunteer's own link as a calendar where nothing is saved until Book, make the sign-up link a finder, reshape the after-shift follow-up, give runners a Sheet runs calendar, and replace the Pipeline's rows with the sheets board and Highlights.

**Architecture:** Rework the existing routes and server modules in place (spec section 3). New pure functions go in `src/lib/schedule/` with unit tests; database work stays in `src/lib/server/app/` behind `inGroup` and the tracked writes in `src/lib/server/app/history.ts`; pages stay server-rendered and every step works without JavaScript. Six stages, each shippable on its own, in this order.

**Tech Stack:** SvelteKit on Netlify, Postgres on Neon through Drizzle (`npm run db:generate` makes a migration in `drizzle/`), Vitest with PGlite (`tests/helpers/db.ts`, `tests/helpers/seed.ts`).

**Spec:** `docs/superpowers/specs/2026-12-07-scheduler-calendar-and-sheets-board-design.md`. **Mockup** (authority for layout and clicks): `docs/superpowers/mockups/2026-12-07-scheduler-calendar/s/proposed-scheduler-calendar.html`; its record is `docs/superpowers/mockups/2026-12-07-scheduler-calendar/parity.md`. Every screen task names the mockup view to open; open it in a browser before building, and match it.

## Global Constraints

- Read `CLAUDE.md` and `AGENTS.md` first. Work on a `claude/*` branch; never commit to `main`.
- Real volunteer data never enters the repo. Fixtures use made-up rows (`tests/helpers/seed.ts`).
- No model identifier, Co-Authored-By or "Generated with" line in any commit, pull request or file.
- The app sends no email and no text. Every line says "message", never "text" (spec 11).
- Never log a cell value. Every query on a group table goes through `forOrg`.
- A synced booking fills an open Shifts row and never adds one; a cancel appends one reopen row (`AGENTS.md`).
- Every write is tracked with Undo (`insertTracked`, `updateTracked`, one batch per save) and takes the group lock (`inGroup`).
- Pages render on the server; forms work without JavaScript.
- Interface: body 18px or larger, controls 36px or taller, Atkinson Hyperlegible, one primary action per screen, no em dashes, no gendered pronouns, colours only from `src/lib/styles/tokens.css`. Every control sets its own text colour (the mockup's white-on-white bug, parity.md).
- A volunteer never sees another person's name. A plain volunteer never sees runs, counts or addresses.
- The words in spec section 11 are copied exactly.
- Before each commit: `npm test`, `npm run check`, `npm run build` pass.
- A new document gets a row in `docs/README.md`; a choice not in the spec gets an entry in `docs/decisions.md`.
- Each stage ends with the parity check in `docs/mockup-parity.md` (phone 390px and desktop 1280px, side by side) and its result in parity.md.

## Before you start: one gap for Dom

Runs, runners and the run actions are moved-only today (`runsSheets` in `src/routes/(public)/v/[token]/+page.server.ts` requires `appEdits`). The live campaign is a synced group. Stage E's Runner column keeps the tick across reads, but the Sheet runs calendar, the board's run actions and "When and where" only work in a moved group until runs are built for synced groups, which this spec does not cover. Stages A to D and the board's read-only view work in both modes. Ask Dom before Stage E whether synced runs are a separate spec or wait for the move over.

## Review Focus

1. **A pick that filled up between Pick and Book.** Expected: the other picks still book, and the Booked screen names the one that filled ("… filled up before you booked."). Test in Task A3.
2. **A tampered or stale address** (a shift key that isn't open, isn't in this group, repeats, or is past). Expected: it is dropped from the tray with no error page; nothing books from it. Test in Task A1.
3. **Back after Book** (the browser re-shows Check and book). Expected: pressing Book again books nothing twice; already-booked picks are named as booked. Test in Task A3.
4. **"I need more sheets" twice in a day.** Expected: the second ask updates the first open request's count instead of a second card. Test in Task B1.
5. **A synced read after launch** resetting the new person columns. Expected: `reviewed_at` survives a read. Test in Task C1.

---

## Stage A: the own link as a calendar

### Task A1: Picks in the address

**Files:**
- Create: src/lib/schedule/picks.ts (new)
- Test: tests/schedule/picks.test.ts (new)

**Interfaces:**
- Produces: `type Picks = { shifts: string[]; step: 'pick' | 'sheets' | 'check'; sheets: SheetsPick | null; swap: string | null; day: string | null }`; `type SheetsPick = { have: true } | { have: false; count: number; how: 'pickup' | 'dropoff' }`; `readPicks(q: URLSearchParams, open: Set<string>): Picks`; `picksQuery(p: Picks): string`; `addPick(p: Picks, key: string): Picks`; `removePick(p: Picks, key: string): Picks`.

- [ ] **Step 1: Write the failing tests** in tests/schedule/picks.test.ts:
  - `readPicks` round-trips `picksQuery` for two shifts, step `check`, `{ have: false, count: 3, how: 'pickup' }`.
  - `readPicks` drops a key not in `open`, a repeated key, and an empty key; `shifts` keeps the order first seen.
  - `readPicks` with `step=check` and no shifts returns step `pick`.
  - `readPicks` with `count=0` or `count=abc` returns `sheets: null`.
  - `removePick` of the last shift returns step `pick`.
- [ ] **Step 2: Run** `npx vitest run tests/schedule/picks.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** the five exports. Query names: `pick` (repeated), `step`, `have` (`1`), `n`, `how`, `swap`, `day`.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Own link: picks carried in the address"`.

### Task A2: The calendar month

**Files:**
- Create: src/lib/schedule/calendarMonth.ts (new), src/lib/components/ShiftCalendar.svelte (new)
- Modify: `src/lib/server/db/schema.ts` (`place.to_confirm` boolean default false, spec 13.8 ruled), migration; `publicShift` in `src/lib/server/app/volunteer.ts` gains `toConfirm`
- Test: tests/schedule/calendarMonth.test.ts (new)

**Interfaces:**
- Consumes: `OpenSpot` from `src/lib/server/app/volunteer.ts`; `myShifts` rows.
- Produces: `type CalDay = { date: string; state: 'open' | 'none' | 'past'; booked: boolean; picked: boolean; today: boolean }`; `monthDays(month: string /* YYYY-MM */, today: string, open: OpenSpot[], booked: string[], picked: string[]): CalDay[]` (leading blanks are not returned; the component pads by weekday); `firstOpenDay(days: CalDay[]): string | null`.

- [ ] **Step 1: Failing tests:** a day with an open spot is `open`; a day whose only shift is one the person holds is `open` with `booked: true`; a past day is `past` even with open spots; `picked` follows the picked keys' dates; `firstOpenDay` skips past days.
- [ ] **Step 2: Run** `npx vitest run tests/schedule/calendarMonth.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `monthDays` and `firstOpenDay`; then ShiftCalendar.svelte: a 7-column grid, open days as `<a>` links to `?…&day=YYYY-MM-DD` (built with `picksQuery`), tinted circle and bold number, check mark (and "Booked" on desktop) for booked, dot (and "Picked") for picked; aria-labels as in the mockup's `calHTML`. Month switch links for this month and next (spec 4.2). With no open shift in either month: "No shifts are open yet. Check back soon, or call Lea." (spec 13.8, ruled). A `toConfirm` shift shows "Place to be confirmed" and "We message you the place the day before.", no address.
- [ ] **Step 4: Run** the test. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Own link: calendar month"`.

### Task A3: Book all picks at once

**Files:**
- Modify: `src/lib/server/app/book.ts` (`takeSpots`)
- Test: `tests/app/book.test.ts`

**Interfaces:**
- Produces: `takeSpots` gains `p.sheets?: SheetsPick | null` and returns `TakeResult & { already: string[] }`; when `sheets` is set it calls `saveSheetPlanIn` inside the same transaction for the new bookings.

- [ ] **Step 1: Failing tests** in tests/app/book.test.ts:
  - `takes every pick and saves one sheets answer on each new booking` (two shifts, `{ have: false, count: 3, how: 'dropoff' }`): two bookings, two `sheet_plan` rows with `sheets` 3.
  - `a pick filled by someone else is counted in full and the rest still book`.
  - `booking the same picks twice books nothing new and names them in already`.
  - `sheets null saves no sheet_plan`.
- [ ] **Step 2: Run** `npx vitest run tests/app/book.test.ts`. Expected: the four FAIL.
- [ ] **Step 3: Implement.** A pick the person already holds goes to `already`, not `skipped`. Map `SheetsPick` to `SheetAnswer`: have → `{ has: 'have', sheets: null, deliverTo: null, wantBy: null, pickupAt: null }`; need → `has: how` (`'pickup' | 'dropoff'`), `sheets: count`, the rest null.
- [ ] **Step 4: Run** the test file. Expected: PASS, and the existing tests still pass.
- [ ] **Step 5: Commit** `git commit -m "Book: every pick and its sheets answer in one transaction"`.

### Task A4: The own link page

Mockup views: "Own link, first visit" and "Own link, coming back", phone and desktop; the phone day sheet (parity.md, "pop-over").

**Files:**
- Modify: `src/routes/(public)/v/[token]/+page.server.ts`, `src/routes/(public)/v/[token]/+page.svelte`
- Create: src/lib/components/DaySheet.svelte (new), src/lib/components/PickTray.svelte (new), src/lib/components/SheetsStep.svelte (new)
- Remove from the page: `src/lib/components/OpenSpots.svelte` use and the filters (`src/lib/schedule/spotFilter.ts` stays for other callers; delete it only if nothing else imports it)
- Test: tests/routes/ownLink.test.ts (new)

**Interfaces:**
- Consumes: `readPicks`, `picksQuery`, `addPick`, `removePick` (A1); `monthDays`, `firstOpenDay` (A2); `takeSpots` with `sheets` (A3); `myShifts`.
- Produces: form actions `?/book` (posts the picks query; redirects to `?done=<keys>`), and the load's `steps: ('pick' | 'sheets' | 'check')[]`, skipping `sheets` when the person has sheets on record (`holdsSheets` in `src/lib/server/app/report.ts`) or the petition is off.

- [ ] **Step 1: Failing route tests:** load with no query shows the calendar and no tray; `?pick=A&pick=B` shows "2 shifts picked. Nothing is booked yet."; `step=check` without a sheets answer, for a person with no sheets, falls back to `step=sheets`; posting `?/book` books both and redirects to `done`; a GET never writes (count bookings before and after).
- [ ] **Step 2: Run** `npx vitest run tests/routes/ownLink.test.ts`. Expected: FAIL.
- [ ] **Step 3: Build the page** in the mockup's order (spec 4.1): greeting, report band slot, Your shifts (existing cards, with Change to another shift, I can't make it, I need more sheets slot, Going with a friend?), the blue band with its three titles, "Pick a day you're available on the calendar to see shifts.", the step bar, the calendar; desktop two columns (calendar; tray and day panel); phone: the day as DaySheet over the calendar when `day` is set, Close is a link back without `day`. Spot dots reuse `src/lib/components/Marks.svelte`. Each pick, remove and Next is a link or a GET form, so Back walks steps. Words from spec 4.3 and 11. Kept from today: I'll be there, I got them / They haven't come, the Setup-form gate in place of the booking area (spec 4.1). A buddy invitation's Take that spot adds to the tray. Tell us when you are free goes. Change to another shift does not show in a synced group (spec 13.4, ruled).
- [ ] **Step 4: Run** the route tests, then `npm test`, `npm run check`. Expected: PASS.
- [ ] **Step 5: Parity check** against the two views at 390px and 1280px, every difference fixed or recorded in parity.md.
- [ ] **Step 6: Commit** `git commit -m "Own link: calendar, picked tray, sheets step, check and book"`.

### Task A5: The status tag

**Files:**
- Create: src/lib/schedule/sheetsTag.ts (new)
- Modify: the Your shifts card in `src/routes/(public)/v/[token]/+page.svelte`
- Test: tests/schedule/sheetsTag.test.ts (new)

**Interfaces:**
- Produces: `sheetsTag(i: { petitionOn: boolean; has: string | null; delivered: boolean; gotBlank: boolean; moreAskedAt: Date | null; bookedAt: Date }): 'in-hand' | 'on-the-way' | null` (null when the petition is off).

- [ ] **Step 1: Failing tests:** `has: 'have'` → in-hand; a done delivery or `gotBlank` → in-hand; otherwise on-the-way; a `moreAskedAt` after the delivery turns in-hand back to on-the-way (Task B1 supplies it); petition off → null.
- [ ] **Step 2: Run** `npx vitest run tests/schedule/sheetsTag.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement**, and show "Booked, sheets in hand" (success tokens) or "Booked, sheets on the way" (limonite tokens) on each card and on the Booked screen; "Booked" when null.
- [ ] **Step 4: Run** the test. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Own link: sheets in hand or on the way"`.

## Stage B: more sheets, the calendar file, Before your shift

### Task B1: I need more sheets

**Files:**
- Modify: `src/lib/server/db/schema.ts` (new table `sheet_ask`: `...own()`, `person_key`, `count`, `how` enum pickup|dropoff, `asked_at`, `booking_key` nullable, `run_id` nullable uuid, `closed_at` nullable), then `npm run db:generate`
- Create: src/lib/server/app/moreSheets.ts (new), src/routes/(public)/v/[token]/more/+page.server.ts and +page.svelte (new)
- Test: tests/app/moreSheets.test.ts (new)

**Interfaces:**
- Produces: `askMore(db: Db, group: Group, personKey: string, a: { count: number; how: 'pickup' | 'dropoff' }, now: Date): Promise<{ id: string; comingShifts: number }>`; `openAsks(db: Db, orgId: string): Promise<SheetAsk[]>`.

- [ ] **Step 1: Failing tests:** an ask stores one row with the next booked shift's key; in a moved group a dropoff opens an unassigned delivery run (`runner_key` null) and stores `run_id`; a pickup opens no run; a second ask the same day updates the open row's count (Review Focus 4); `comingShifts` counts bookings ahead.
- [ ] **Step 2: Run** `npx vitest run tests/app/moreSheets.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** In a synced group also write a Sheet log row the way `saveSheetPlanIn` writes a stack (spec 13.5, ruled). The page: the 4.3 count and how questions, Send; the notice from spec 4.5. `sheetsTag` reads the newest open ask as `moreAskedAt`.
- [ ] **Step 4: Run** the test and `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Own link: I need more sheets"`.

### Task B2: Add to my calendar and Before your shift

**Files:**
- Create: a Before your shift list in code (new: the one list, with only the lines Dennis does not still have to write shown until he approves; removed 2026-12-10, the Email templates list is the only one, see `docs/decisions.md`), src/lib/schedule/ics.ts (new), src/routes/(public)/v/[token]/calendar.ics/+server.ts (new)
- Test: tests/schedule/ics.test.ts (new)

**Interfaces:**
- Produces: `icsFor(events: { uid: string; start: Date; end: Date; title: string; where: string; notes: string[] }[], now: Date): string`.

- [ ] **Step 1: Failing tests:** the output starts `BEGIN:VCALENDAR` and has one `VEVENT` per event; lines are CRLF and folded at 75 octets; commas, semicolons and newlines are escaped; times are UTC with `Z`; the description holds the shown Before your shift lines.
- [ ] **Step 2: Run** `npx vitest run tests/schedule/ics.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement**; the endpoint returns `text/calendar` with every coming booking, or one when `?b=<bookingKey>`. The Booked screen shows "Add it to my calendar" as its primary key and the Before your shift list labelled "Draft for Dennis to approve".
- [ ] **Step 4: Run** the test. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Own link: calendar file and Before your shift"`.

## Stage C: the sign-up link as a finder

### Task C1: Reviewed

**Files:**
- Modify: `src/lib/server/db/schema.ts` (`person.reviewed_at` timestamp, `person.reviewed_by` text; add both to `KEPT_ON_READ.person`), a migration that sets `reviewed_at = now()` for every existing person; `src/lib/server/app/personEdit.ts` (a `markReviewed` action); the person page's Mark reviewed button
- Test: `tests/app/people.test.ts`, `tests/mirror/store.test.ts`

**Interfaces:**
- Produces: `isHeld(p: Person): boolean` (no `reviewed_at`, and `source_tab` is the Setup form or 'Sign-up page'); `markReviewed(db, orgId, by, personKey)`.

- [ ] **Step 1: Failing tests:** a person added by an organizer is not held; a Setup-form person is held until `markReviewed`; a synced read keeps `reviewed_at` (Review Focus 5).
- [ ] **Step 2: Run** `npx vitest run tests/app/people.test.ts tests/mirror/store.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `KEPT_ON_READ` gains `person: ['reviewed_at', 'reviewed_by']`.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "People: reviewed, kept across reads"`.

### Task C2: The finder page

Mockup view: "Sign-up link".

**Files:**
- Modify: `src/routes/(public)/join/[slug]/+page.server.ts`, its `+page.svelte`
- Test: `tests/routes/join.test.ts`

- [ ] **Step 1: Failing tests:** a found, reviewed person redirects to `/v/<token>?first=1`; a held person sees the pending words and no calendar; not found shows "We couldn't find you" with Try again and the Setup form link; no mode creates a person from this page (count `person` rows before and after).
- [ ] **Step 2: Run** `npx vitest run tests/routes/join.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** with `findByPhoneOrEmail` and `isHeld`. The moved group's full sign-up form moves to its own address, `/join/<slug>/new` (spec 13.6, ruled). Words from spec section 5. Before writing code, reproduce Dom's report that "Find me" made a new profile on the live group, find the cause, and record it in `docs/decisions.md`.
- [ ] **Step 4: Run** the tests. Expected: PASS.
- [ ] **Step 5: Parity check** against "Sign-up link". **Commit** `git commit -m "Sign-up link: find the person, then their own page"`.

## Stage D: the after-shift follow-up

### Task D1: Report steps and Send

Mockup view: "Own link, after a shift".

**Files:**
- Modify: `src/routes/(public)/v/[token]/report/+page.server.ts` and `+page.svelte`, `src/lib/server/app/report.ts`
- Test: `tests/app/report.test.ts`

**Interfaces:**
- Consumes: `askMore` (B1), the picks-style address helpers (A1 pattern: answers as query parameters).
- Produces: `sendReport(db, group, personKey, bookingKey, r: FollowUp, now): Promise<ReportResult>` where `FollowUp = { went: 'yes' | 'changed' | 'no'; what: string | null; signatures: number | null; back: 'pickup' | 'bring' | null; blank: 'enough' | { count: number; how: 'pickup' | 'dropoff' } | null; place: 'good' | 'time' | 'no' | null; time: string | null; note: string | null }`.

- [ ] **Step 1: Failing tests:** `went: 'no'` saves only `went`; a full answer saves one `shift_report` with `go_back` mapped (good → yes, time → yes with the time in `note`, no → no); `blank` with a count calls `askMore`; nothing is written before `sendReport`; `back: 'bring'` maps to today's handover return.
- [ ] **Step 2: Run** `npx vitest run tests/app/report.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the four screens (Did you go, Sheets, The place, Check and send) and Thanks from spec section 6, answers carried in the address; the band on the own link from the day after the shift. Keep "Know a good place to petition?" as an optional line under Thanks (spec 13.3, ruled). The blank-sheets question shows only when another booking is ahead.
- [ ] **Step 4: Run** the tests and `npm test`. Expected: PASS.
- [ ] **Step 5: Parity check** against "Own link, after a shift". **Commit** `git commit -m "Follow-up: three questions, then Send"`.

## Stage E: runners (ask Dom first, see "Before you start")

### Task E1: The Runner column and run fields

**Files:**
- Modify: `src/lib/workbook/tabs/people.ts` (read "Runner", Yes means a runner; missing column means none), `src/lib/server/mirror/store.ts` (write `can_run_sheets` from it), `src/lib/server/db/schema.ts` (`sheet_run.when_where` text, `when_where_by` text, `when_where_at` timestamp, `assigned_by` text, `asked` boolean default false; `org.runner_pool` boolean default false), migration
- Test: `tests/workbook/tabs.test.ts`, `tests/mirror/store.test.ts`

- [ ] **Step 1: Failing tests:** a People row with Runner "Yes" reads as a runner; a read sets `can_run_sheets` true from it and false when blank.
- [ ] **Step 2: Run** `npx vitest run tests/workbook/tabs.test.ts tests/mirror/store.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Runners: Runner column on People; run fields"`.

### Task E2: The Sheet runs calendar

Mockup view: "Own link, runner".

**Files:**
- Modify: `src/lib/server/app/runner.ts` (`setWhenWhere`, `setCarrying`; `openRunsNear` shows only `asked` runs and only when `org.runner_pool`; `cantDo` hands the run to `assigned_by`), `src/routes/(public)/v/[token]/+page.server.ts` and `+page.svelte`
- Test: `tests/app/runner.test.ts`

**Interfaces:**
- Produces: `setWhenWhere(db, orgId, by: string, runId: string, text: string): Promise<Saved | null>`; `setCarrying(db, orgId, runnerKey: string, blank: number, signed: number): Promise<Saved | null>` (writes the ledger difference as one handoff each way).

- [ ] **Step 1: Failing tests:** with the pool off no run shows in `openRunsNear`; with it on only `asked` runs show; `setWhenWhere` saves text, who and when; `setCarrying` makes the ledger total equal the typed counts; `cantDo` names `assigned_by` in its words.
- [ ] **Step 2: Run** `npx vitest run tests/app/runner.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** and build the page part: the Volunteer shifts / Sheet runs switch (runners only), the carrying question, the amber band and run calendar (A2's component with run days), each run with Call and Text (`tel:` and `sms:` links), When and where with Save and Change, Done with the count, I can't do it, Use sheets from my stock. Phone: a run day opens as DaySheet.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Parity check** against "Own link, runner". **Commit** `git commit -m "Runners: Sheet runs calendar"`.

## Stage F: the Pipeline board and Highlights

### Task F1: The cards

**Files:**
- Create: src/lib/server/app/board.ts (new), src/lib/schedule/boardCards.ts (new: the pure part)
- Test: tests/schedule/boardCards.test.ts (new), tests/app/board.test.ts (new)

**Interfaces:**
- Consumes: `sheet_run`, `sheet_plan`, `sheet_ask` (B1), `shift_report`, cancelled bookings, the newest `contact` per person, `place.quadrant` via `partOfTown`.
- Produces: `type Card = { id: string; kind: 'drop' | 'collect' | 'pick' | 'bring' | 'shift' | 'report'; column: 'need' | 'prog' | 'done'; stop: 2 | 3 | 4 | 5 | 6 | 7; title: string; why: string | null; who: string; day: string; place: { name: string; part: string | null; address: string | null }; runner: string | null; whenWhere: string | null; stuckDays: number | null; lastCall: string | null; actions: CardAction[] }`; `cardsFor(db, group, now): Promise<Card[]>`; pure `stopOfCard`, `columnOf`, `cardWords`.

- [ ] **Step 1: Failing tests** (pure): the stop table from spec 8.2 (drop no runner 2, with runner 3, done or fetch 4, report or no collector 5, pickup with runner 6, picked up 7); a run with a runner and no when and where for 2 days is `need` with "has had this run 2 days" wording; the given-back runner is not in the card's runner choices; titles match spec 8.2 exactly ("4 blank sheets to Casey", "Morgan can't make the Wednesday 16 Dec shift"); a `bring` card is `prog` with Got them.
- [ ] **Step 2: Run** `npx vitest run tests/schedule/boardCards.test.ts tests/app/board.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement**, each action calling the existing function (`cantDo`, `markAssigned`, `nameCollector`, `settleNotCome`, `setWhenWhere`) or one new one in board.ts. An organizer acts as a runner only through their People record matched by email (spec 7).
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Pipeline: sheet handoff cards"`.

### Task F2: The board on /pipeline, Highlights, and the saved view

Mockup views: "Organizers: Pipeline (Lea)" and "Organizers: Highlights (Dennis)".

**Files:**
- Modify: `src/lib/server/db/schema.ts` (`member.pipeline_view` text enum `highlights|board`, null), migration; `src/routes/(app)/pipeline/+page.server.ts` and `+page.svelte`
- Create: src/lib/components/BoardCard.svelte (new), src/lib/components/Highlights.svelte (new)
- Test: `tests/routes/pipeline.test.ts`

- [ ] **Step 1: Failing tests:** a member with no saved view gets Highlights; `?view=board` saves `board` and the page says "Saved: Pipeline opens on the full board for you from now on."; `?stop=1` shows today's rows and no board; `?stop=3` and `?stop=7` show their cards then their rows; with the petition off the page shows today's rows only; Highlights' sentences match spec 8.3 for the seeded cards.
- [ ] **Step 2: Run** `npx vitest run tests/routes/pipeline.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Keep the stop key and scope as they are; replace the rows (the `stopnow` section) with Whose runs and the three columns for stops 2 to 6 and every stop; keep the rows for stops 1, 3 and 7 under the cards (spec 8.4). Highlights: the sentences, Show me the first one (`?view=highlights&card=<n>`, one card per page, Skip, show the next one), Your runs, See the full Pipeline; no stop key.
- [ ] **Step 4: Run** the tests and `npm test`, `npm run check`, `npm run build`. Expected: PASS.
- [ ] **Step 5: Parity check** against both views, in light and dark mode. **Commit** `git commit -m "Pipeline: the board, Highlights, and the saved view"`.

## Finishing

- [ ] Update `docs/handbook.md` (the volunteer's page, the follow-up, the board, Highlights) and `docs/architecture.md` (the new modules); add the plan's row to `docs/README.md`.
- [ ] Mark each thread in parity.md `built`, then `checked` after its parity check; resolve threads only after that.
- [ ] One pull request for the repo (it deploys on merge); Dom merges.
