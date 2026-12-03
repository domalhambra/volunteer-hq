# Information First Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild Volunteer HQ's look and the screens Dom commented on, as the approved design describes: one spacing system, the lighter material look, the one-row frame, the 28-day calendar, the Petition pages, Dismiss, Updates, and audit rows 1 to 9.

**Architecture:** Global tokens and material parts in two stylesheets imported once by the root layout; three small Svelte components for the controls (`Button`, `SwitchBank`, `Stepper`) that every page uses. New behavior lives where its neighbors live: query modules in `src/lib/server/app/`, pure rules and words in `src/lib/schedule/`. New stored values: `member.updates_seen_at` and `member.updates_since` (Task 4), `shift.after_note` (Task 10). Nothing else. The pace history is worked out from dated rows already stored.

**Tech Stack:** SvelteKit 2 / Svelte 5 (runes), Drizzle on Postgres (PGlite in tests), Vitest. No new dependency; charts are hand-drawn SVG.

**Spec:** `docs/superpowers/specs/2026-12-03-information-first-redesign-design.md`. Mockups (the visual reference for every task): `docs/superpowers/mockups/2026-12-03-information-first/` (`shared.css` holds every token and material value).

## Global Constraints

- Body text 18 px everywhere. Small labels (counts, weekday heads, chart ticks) 15 to 17 px, never body text.
- Controls 40 px tall; nothing pressable under 36 px.
- Page up to 1200 px; side gutter 16 px on phones, 24 px from 768 px; items 12 px apart, rows and cards 16 px, groups 32 px; card padding 12 px; page title 30 px; section heading 20 px.
- Colors only from the tokens in `src/lib/styles/tokens.css` (values copied from the mockups' `shared.css`). No hex anywhere else in `src/`.
- One primary action per screen. Primary = filled azurite key; action = raised metal; filter/view = switch bank; a button repeated on every row and a dismissal = flat outlined key.
- Pages render on the server; every form works without JavaScript.
- Contrast WCAG AA; graphics that carry meaning 3:1; every state in words or shape as well as color.
- No em dashes, no gendered pronouns, no emoji in interface text.
- Petition wording: never "behind", "late" or "short"; state the numbers that keep the effort on pace.
- Mirror mode: no screen offers a change to the schedule (existing rule and its test stay green).
- Real volunteer data never enters the repo. Fixtures and tests use made-up rows.
- Work on `claude/preview-crowd`. Commit per task. No model identifier and no Co-Authored-By line in commits. No merge.
- `npm test && npm run check && npm run build` pass at the end of every task.

## Review Focus

1. **Mirror mode and the new buttons.** Coming / Can't make it on People, the After-a-shift sheet location, and Dismiss must follow the mirror guard: schedule changes refused with 403 in mirror mode; Dismiss is an app-own record and is allowed. Tests in Tasks 5 and 8.
2. **A group with no goal, petition off, no checks, no history.** Petition pages render with sentences that say what is missing, never `NaN`, `Infinity` or a divide by zero. Tests in Task 6.
3. **Very long names.** A 70-character place name or group name never widens the page at 390 px; calendar rows wrap, the top bar truncates the group name with its full name in `title`. Test in Task 2 (render) and checked in the preview in Task 11.
4. **First visit to Updates** (no `updates_seen_at`): falls back to two days; visiting sets it only after the page is shown. Test in Task 4.
5. **A message dismissed, then undone, then dismissed again** shows and hides correctly and never writes a contact line. Test in Task 5.

---

### Task 1: Tokens, materials, controls and the frame

**Files:**
- Create: `src/lib/styles/tokens.css`, `src/lib/styles/materials.css`
- Create: `src/lib/components/Button.svelte`, `src/lib/components/SwitchBank.svelte`, `src/lib/components/Stepper.svelte`
- Modify: `src/routes/+layout.svelte` (import both stylesheets; remove its old global colors and sizes, keep only what the tokens do not cover)
- Modify: `src/routes/(app)/+layout.svelte`, `src/routes/(app)/+layout.server.ts`
- Modify: `CLAUDE.md` (palette line: the new token values), `docs/architecture.md` (module map rows for the new files)
- Test: `tests/components/controls.test.ts`, `tests/routes/frame.test.ts`

**Interfaces:**
- Produces: CSS custom properties exactly as named in the mockups' `shared.css` sections 1 and 2 (`--surface`, `--text`, `--accent-fill`, `--limonite-wash`, `--gap-item`, `--gap-row`, `--gap-group`, `--pad-card`, `--fs-title`, `--fs-h2`, `--fs-body`, `--fs-label`, `--control-h`, `--control-min`, ...). Global classes from `shared.css` sections 3 to 5: `.paper`, `.plate`, `.card`, `.well`, `.window`, `.attention`, `.quiet`, `.wrap` (page container).
- Produces: `Button.svelte` props `{ variant: 'primary' | 'action' | 'row' | 'quiet'; href?: string; type?: 'submit' | 'button'; name?: string; value?: string; formaction?: string; children }` renders `<a>` when `href`, else `<button>`; class `key key-<variant>`.
- Produces: `SwitchBank.svelte` props `{ label: string; items: { href: string; label: string; count?: string | number; current?: boolean }[] }` renders `<nav aria-label={label}>` with `aria-current="page"` on the current key.
- Produces: `Stepper.svelte` props `{ label: string; earlier: string; later: string }` (two chevron links in a tray, texts "Earlier", "Later").
- Produces: the frame: top bar one row (group name largest, "Volunteer HQ" under it, menu with Updates label pointing at `/updates`), one status line, footer with group name and the Sign out form (`POST /sign-out`).

- [ ] **Step 1: Write the failing tests**

`tests/components/controls.test.ts` (render with `svelte/server` as `tests/smoke.test.ts` does):
- `Button` with `href` renders `<a class="key key-primary"`; without renders `<button type="submit"`.
- `SwitchBank` marks exactly one key `aria-current="page"` and prints `count` inside the key.
- `tokens.css` contains `--fs-body: 18px`, `--control-min: 36px`, `--control-h: 40px`, `--page-max: 1200px`.
- No file under `src/` other than `src/lib/styles/tokens.css` contains a hex color (`/#[0-9a-fA-F]{3,8}\b/` in `.svelte` style blocks and `.css` files). Mark this one `it.todo` until Task 3 finishes, then turn it on there.

`tests/routes/frame.test.ts`: render `src/routes/(app)/+layout.svelte` with a made-up frame: the group name appears before "Volunteer HQ"; the menu has "Updates" linking to `/updates` and no "What changed"; "Sign out" sits inside `<footer>`; a 70-character group name is rendered with a `title` attribute holding the full name.

- [ ] **Step 2: Run the tests; they fail**

Run: `npx vitest run tests/components tests/routes/frame.test.ts`
Expected: FAIL (components and files missing).

- [ ] **Step 3: Build the stylesheets, components and frame**

Copy values from the mockups' `shared.css`; drop its mockup-only comments. Phone: the menu scrolls inside the bar (`overflow-x: auto`), nothing else scrolls sideways. Under `prefers-contrast: more` and `forced-colors: active` every material becomes its flat surface (canon rule 7).

- [ ] **Step 4: Run the tests; they pass. Run `npm test && npm run check && npm run build`.**

- [ ] **Step 5: Commit** `Redesign: tokens, materials, controls and the one-row frame`

---

### Task 2: Restyle the organizer's daily pages

**Files:**
- Modify: `src/routes/(app)/schedule/+page.svelte`, `src/lib/components/ShiftCard.svelte`, `NeedsCard.svelte`, `Marks.svelte`, `src/routes/(app)/people/**/+page.svelte`, `src/routes/(app)/places/**/+page.svelte`, `src/lib/components/PlaceForm.svelte`, `src/routes/(app)/book/+page.svelte`, `src/routes/(app)/refill/**/+page.svelte`, `src/routes/(app)/after/+page.svelte`
- Test: extend `tests/routes/app.test.ts`

**Interfaces:**
- Consumes: Task 1's classes and components.
- Produces: nothing new; every page above uses only tokens and the three controls.

- [ ] **Step 1: Failing tests:** the People page renders its filters inside a `SwitchBank` (`nav[aria-label="Which people to show"]`), "Ask who is free" and "Bring in a list" as `key-action`, "Add a person" as the only `key-primary`; the schedule's zoom is a `SwitchBank` and Earlier/Later a `Stepper`. One `key-primary` per page on each page in this task.
- [ ] **Step 2: Run; fail.**
- [ ] **Step 3: Restyle** following `schedule-day.html`, `people.html`, `person.html`. Remove every hard-coded color and size from these files' `<style>` blocks in favor of tokens.
- [ ] **Step 4: Run; pass. Full `npm test && npm run check && npm run build`.**
- [ ] **Step 5: Commit** `Redesign: schedule, people, places, book, refill, after`

### Task 3: Restyle every other page

**Files:**
- Modify: every remaining `+page.svelte` under `src/routes/(app)/` (messages, week, petition (layout only, content in Task 7), changes, settings, import, export), `src/routes/(public)/**` and its layout, `src/routes/home/**`, `src/routes/admin/+page.svelte`, `src/routes/+page.svelte`, `src/lib/components/MessageCard.svelte`, `CopyBlock.svelte`
- Test: turn on the no-hex test from Task 1.

- [ ] **Step 1:** Change the Task 1 `it.todo` hex test to `it`. **Step 2:** Run; it fails, listing files. **Step 3:** Restyle each until it passes; the public volunteer pages use the same tokens with the frame of `(public)/+layout.svelte`. **Step 4:** Full check passes. **Step 5: Commit** `Redesign: every remaining page`

---

### Task 4: Updates (was What changed), since your last visit

**Files:**
- Modify: `src/lib/server/db/schema.ts`: `member.updates_seen_at` and `member.updates_since`, both `timestamp(..., { withTimezone: true })`, nullable; generate `drizzle/0005_*.sql` with `npm run db:generate`
- Create: `src/lib/server/app/updates.ts`
- Create: `src/routes/(app)/updates/+page.server.ts`, `+page.svelte`; Modify: `src/routes/(app)/changes/+page.server.ts` (load redirects 308 to `/updates`; keep the `undo` action there, since the toast posts to `/changes?/undo`)
- Modify: `docs/handbook.md`, `docs/architecture.md` (the page's new name)
- Test: `tests/app/updates.test.ts`

**Interfaces:**
- Produces: `openUpdates(db: Db, memberId: string, now: Date): Promise<Date>`: the window's start. Rule: if `updates_seen_at` is null, `since` = now minus 2 days; if `updates_seen_at` is more than 1 hour before now, `updates_since` := `updates_seen_at`; then `updates_seen_at` := now; return `updates_since` (or the 2-day fallback). So a refresh or an Undo within the hour keeps the same list.
- Produces: `updatesFor(db: Db, group: Group, since: Date, now: Date): Promise<{ needs: NeedItem[]; days: { date: string; lines: UpdateLine[] }[] }>` where `UpdateLine = { at: Date; words: string; kind: 'change' | 'signup'; changeId: string | null; undone: boolean; href: string | null }`.

- [ ] **Step 1: Failing tests:**
  - first visit (`updates_seen_at` null) gives a window of the last 2 days;
  - a second `openUpdates` 10 minutes later returns the same start; one 2 hours later returns the first visit's time;
  - a change after the start appears and one before does not;
  - a `signup_answer` with `submitted_on` on or after the start's date gives a line of kind `signup`;
  - every needs-you item is returned, not only the first;
  - lines grouped by date in the group's zone, newest day first.
- [ ] **Step 2: Run; fail.**
- [ ] **Step 3: Implement.** The page heading is "Updates"; the line under it: "What happened since your last visit, and anything that needs you. You can undo any change." All needs-you items list first, then the days. Each change line keeps its Undo.
- [ ] **Step 4: Run; pass. Full check.**
- [ ] **Step 5: Commit** `Updates: since the last visit, with sign-ups and every needs-you item`

### Task 5: Dismiss on a message

**Files:**
- Modify: `src/lib/server/app/outbox.ts`, `src/routes/(app)/messages/+page.server.ts`, `src/lib/components/MessageCard.svelte`
- Test: `tests/app/outbox.test.ts` (create)

**Interfaces:**
- Produces: `dismissMessage(db: Db, orgId: string, by: string, about: string, kind: string): Promise<{ words: string; change: string }>`: writes a `message_sent` row with `kind: 'dismissed'` through `insertTracked`, no `contact` row. Words: "Dismissed. It won't come back." Undo removes the row.
- `reminders()` and `bookingMessages()` already skip any `about` in `message_sent`; keep that true for dismissed rows.

- [ ] **Step 1: Failing tests:** dismiss hides the message from `reminders()`; no `contact` row is written; Undo brings it back; dismiss again hides it again (Review Focus 5); dismiss works in mirror mode.
- [ ] **Step 2: Run; fail. Step 3:** Implement; the card shows "I sent it" (action) and "Dismiss" (`row` variant, the quieter key) side by side. **Step 4:** Run; pass; full check. **Step 5: Commit** `Messages: Dismiss, with Undo`

---

### Task 6: Petition numbers and history

**Files:**
- Modify: `src/lib/server/app/petition.ts` (no schema change: history is worked out from `signature_batch.date` and `handoff.date`)
- Create: `src/lib/schedule/petitionWords.ts`
- Test: extend `tests/app/petition.test.ts`; create `tests/schedule/petitionWords.test.ts`

**Interfaces:**
- Produces: `inHandOn(batches, handoffs, date: string): number` (pure, in `petition.ts`): validated in checks dated on or before `date`, plus turned in by handoffs on or before `date` less checked on or before `date`, never below zero. The same formula `petitionState` uses today.
- Produces: `petitionState` gains, keeping every existing field:
  - `pace: { held, needed, daysLeft, reachDate: string | null, perWeek: number | null, onPaceToday: number | null }` (`onPaceToday` = goal × days elapsed since the first dated check or handoff ÷ days from that start to `by_date`, rounded);
  - `history: { date: string; inHand: number }[]`: `inHandOn` for each Sunday from the first dated row to today, plus today, ascending;
  - `next7: { date: string; booked: number; ifFill: number }[]` (booked people × perShift, open spots × perShift, per day, rounded);
  - `validRate: number | null` (good ÷ checked, null when nothing checked) and `estimateValid: number | null` (estimate × validRate, rounded to the nearest 100);
  - `heldOver10: number` (holders with `daysHeld > 10`).
- Produces (`petitionWords.ts`, pure): `paceSentence(o: { reachDate: string | null; byDate: string | null; held: number; needed: number | null; perWeek: number | null }): string[]` and `next7Sentence(o: { next7, needed: number | null }): string`. Copy, for the mockup's numbers: `["At the pace of the last 14 days you reach 5,000 on January 20. That is 12 days before February 1.", "You need 66 a day. The last 14 days brought 82 a day."]`; when the held pace reaches the goal after the date: `"To finish by February 1: 66 a day, about 460 a week."` in place of the second line's comparison. `next7Sentence` for the mockup's numbers: `"In the next 7 days, booked shifts should bring about 1,010. Thursday to Sunday each bring at least the 66 a day that keeps you on pace. Monday has no one booked yet: filling its 3 open spots would bring about 71."`

- [ ] **Step 1: Failing tests:**
  - `paceSentence` and `next7Sentence` produce the exact copy above for the mockup's inputs;
  - no output of either, across a table of inputs (ahead, short, no goal, no date, zero held), matches `/behind|late|short/i`;
  - `petitionState` with no goal, no checks, no handoffs, no history returns `validRate: null`, `onPaceToday: null`, empty `history`, and no `NaN` anywhere (walk the object) (Review Focus 2);
  - `inHandOn` for a date before any row is 0; `history` ends with today's `inHand`.
- [ ] **Step 2: Run; fail. Step 3: Implement. Step 4: Run; pass; full check.**
- [ ] **Step 5: Commit** `Petition: pace numbers, the next 7 days, and the in-hand history`

### Task 7: Petition pages

**Files:**
- Create: `src/lib/components/petition/Gauge.svelte`, `PaceChart.svelte`, `WeekBars.svelte`, `PlaceBars.svelte`, `FactBar.svelte`
- Modify: `src/routes/(app)/petition/+page.svelte`, `+page.server.ts`, `src/routes/(app)/petition/sheets/+page.svelte`, `+page.server.ts`
- Test: `tests/components/petition.test.ts`

**Interfaces:**
- Consumes: Task 6's `petitionState` fields and `paceSentence`, `next7Sentence`.
- Produces: `Gauge` props `{ goal: number; validated: number; turnedIn: number; withVolunteers: number; onPaceToday: number | null }`; `PaceChart` props `{ history, goal, byDate, held, needed }`; `WeekBars` props `{ days: next7, needed }`; `PlaceBars` props `{ places: byPlace, top: 6 }`; `FactBar` props `{ facts: { label: string; value: string }[] }`.

Layout and copy exactly as `petition-progress.html` and `petition-sheets.html`, in this order: tab rail (Signatures so far, Who has sheets with its count, See where spots are open → `/schedule?zoom=28`); Where you stand; Toward 5,000 (gauge, legend, "To stay on pace from here: N a day, about N a week."); Your pace so far (chart, outcome line, table in `<details>`); Where a volunteer's two hours count most (top 6, "See all N places as a table") beside How many count; What the next 7 days should bring (bars flush, equal width, outline drawn inside the pale segment on top and sides, the needed line, the table, the sentence, one action button to fill the first day under the line → that day's `/schedule?zoom=1&day=`); Other numbers (fact bar: Sheets out, Held over 10 days, Days left, Checked so far; Manage the sheets). Every chart is `role="img"` with an `aria-label` carrying its numbers.

- [ ] **Step 1: Failing tests:** `Gauge` widths sum to the goal's width and its `aria-label` holds the four counts and "On pace today"; `WeekBars` draws each pale segment's bottom at its solid segment's top (no gap) and both at the same width; `PlaceBars` with 11 places draws 6 bars and its table link says "See all 11 places as a table"; the progress page has no element matching `/behind|late|short/i`; with no goal the page renders "Set a goal in Settings to see your pace." and no chart.
- [ ] **Step 2: Run; fail. Step 3: Implement. Step 4: Run; pass; full check.**
- [ ] **Step 5: Commit** `Petition: the progress and sheets pages, as designed`

---

### Task 8: People, the evening-before calls (audit row 1)

**Files:**
- Modify: `src/lib/server/app/people.ts`, `src/routes/(app)/people/+page.server.ts`, `+page.svelte`
- Test: `tests/app/people.test.ts` (create)

**Interfaces:**
- Produces: `PersonRow` gains `tomorrow: { shiftKey: string; bookingKey: string; where: string; start: string; answered: boolean } | null` (answered = the booking is `confirmed`; every booked person on tomorrow's shifts gets this, whether or not a reminder was marked sent) and `justCancelled: boolean` (cancelled in the last 48 hours on a shift in the next 7 days). `contactFirst(people, today)` puts booked-tomorrow-unanswered first, then just-cancelled, then the existing order.
- Produces: People filter `?group=<label id>`; the switch bank lists the group labels that have people.
- Produces: form actions `?/coming` and `?/cant` on `/people` calling the existing `confirm` and `cancel` in `src/lib/server/app/book.ts`.

- [ ] **Step 1: Failing tests:** a person booked tomorrow who has not confirmed is in "To contact today" first; one who confirmed is not; a cancellation yesterday for a shift in 3 days is listed; `?group=` filters; in mirror mode the rows show no Coming / Can't make it and posting either returns 403 with nothing written (Review Focus 1).
- [ ] **Step 2: Run; fail. Step 3: Implement. Step 4: Run; pass; full check. Step 5: Commit** `People: tomorrow's unanswered and fresh cancellations first, with Coming and Can't make it`

### Task 9: The schedule's day rows and the 28-day calendar (audit rows 4 and 9)

**Files:**
- Create: `src/lib/components/DayRow.svelte`, `src/lib/components/MonthGrid.svelte`
- Modify: `src/lib/server/app/schedule.ts` (`PersonOnShift` gains `askedAt` use and `isNew`, `source`), `src/routes/(app)/schedule/+page.svelte`, `+page.server.ts`
- Create: `src/lib/schedule/personWords.ts`
- Test: `tests/schedule/personWords.test.ts`, `tests/components/month.test.ts`

**Interfaces:**
- Produces: `personWords(p: PersonOnShift, today: string): string`: "Confirmed"; "Booked. Has not answered the reminder yet" (booked, shift tomorrow, no confirm); "Booked"; "Asked Wednesday" (pencilled, `askedAt` weekday in words); "New. Picked this spot online" (`source === 'signup'` and `isNew`).
- Produces: `MonthGrid` props `{ weeks: { days: { date: string; today: boolean; past: boolean; rows: { name: string; marks: Marks; filled: number; spots: number }[] }[] }[]; more: number }`: four weeks, Monday to Sunday; up to 5 rows per day then "N more" linking to that day; each day ends with "3 open" or "Full"; a legend above; below 768 px a list of days.

- [ ] **Step 1: Failing tests:** each `personWords` case with its exact string; `MonthGrid` renders 28 day cells in 4 rows of 7 starting on Monday, "6 more" when a day has 11 places, "Full" for a day with no open spots, the legend words "booked", "pencilled in", "open spot"; a 70-character place name is rendered whole with `title` and no `white-space: nowrap` (Review Focus 3).
- [ ] **Step 2: Run; fail. Step 3: Implement** following `schedule-day.html` and `schedule-28.html`. **Step 4: Run; pass; full check. Step 5: Commit** `Schedule: compact day rows with fuller words, and the 28-day calendar`

### Task 10: After a shift, fill a spot, the week's plan, handoffs and runs (audit rows 3, 5, 6, 7, 8)

**Files:**
- Modify: `src/lib/server/app/after.ts`, `src/routes/(app)/after/**`; `src/lib/server/app/refill.ts`, `src/routes/(app)/refill/**`; `src/lib/server/app/week.ts`, `src/routes/(app)/week/+page.*`; `src/lib/server/app/petition.ts` (`logHandoff` kinds), `src/routes/(app)/petition/handoff/**`, `src/routes/(app)/petition/plan/**`
- Test: `tests/app/after.test.ts` (create), `tests/app/refill.test.ts` (create), `tests/app/week.test.ts` (create), extend `tests/app/petition.test.ts`

**Interfaces:**
- After: `AfterEntry` gains `sheets: 'kept' | 'handed' | 'dropped' | null`, `dropWhere: string | null`; `saveAfter(db, orgId, by, shiftKey, entries, note: string | null)` writes a `handoff` row for `handed` ("Picked up", handed to the organizer) and `dropped` ("Left at a drop spot", `where_text` = dropWhere), and the shift note to a new nullable column `shift.after_note` (schema + `drizzle/0006_*.sql`; add `after_note` to the mirror's update so a read never clears it). The page shows "Shift N of M" for shifts that ended without an after-record, "Save and go to the next", and "This shift: N signatures. Today so far: N."
- Refill: `whoFits` result gains `opened: { who: string; when: Date; why: string | null } | null` from the latest cancelled booking on the shift, `why` from that booking's `notes` (null when empty, and the sentence then ends at the time); the page leads with "Avery E. cancelled yesterday at 5:20 pm: sick."
- Week: `PriorityView` gains `days: string` ("Mon, Wed, 5 to 7 pm"), `counts: string` ("2 booked, 1 pencilled in, 1 open"); dates through `dateWords`; `weekPlan` gains `askedNoAnswer: { key: string; name: string; askedOn: string }[]` (asked who is free this week, no availability row since).
- Handoff: kinds `dropped-off`, `picked-up`, `dropped-at-office`, `left-at-drop-spot`, `turned-in` (what_happened words: "Dropped off", "Picked up", "Dropped at the office", "Left at a drop spot", "Turned in to the Board"); the page shows "Has 6 sheets out, about 70 signatures" for the chosen person, a searchable picker (an `<input list>` with a `<datalist>` of names, posting the key), and a summary sentence before Save. Replace word matching in `isPick`/`isDrop` with an exact table: sheets out (drop): "Dropped off"; sheets back (pick): "Picked up", "Dropped at the office", "Left at a drop spot"; neither: "Turned in to the Board" (a record only; it changes no count). Workbook rows keep their typed words; any other words count as neither. Test each kind's effect on `holders`, `turnedIn` and `inHand`.
- Plan a run: the page shows "Asked for 5 sheets on Tuesday" and prefills sheets from `sheets_needed`.

- [ ] **Step 1: Failing tests** for each line above (one test per bullet's new field or words, with the exact strings shown).
- [ ] **Step 2: Run; fail. Step 3: Implement. Step 4: Run; pass; full check. Step 5: Commit** `After a shift, refill, the week, handoffs and runs: what the original design showed`

---

### Task 11: Docs and the whole-app check

**Files:**
- Modify: `docs/handbook.md` (Updates, Dismiss, the petition page, Coming / Can't make it), `docs/changing-things.md` (where tokens and controls live; "no hex outside tokens.css"), `docs/decisions.md` (the material look in an app as a recorded exception; Updates since last visit; the in-hand history worked out from dated rows; the five handoff kinds and how each counts), `docs/README.md` (rows for the mockups folder and this plan), the design doc's status line
- Modify: `00-09 System/00 Resources/color-standards.md` is NOT edited here; note in `docs/decisions.md` that the canon's material-look scope needs Dom's amendment there.

- [ ] **Step 1:** Update the docs. **Step 2:** `npm test && npm run check && npm run build`; all pass. **Step 3:** Restart the crowd preview; load every route in both modes (the sweep from the crowd session: every page 200 or the expected 403) at 1280 px and 390 px; no horizontal scroll at 390 px (`document.documentElement.scrollWidth <= innerWidth`). **Step 4: Commit** `Docs: the information-first redesign`

---

## Appendix: the audit of the original mockups (2026-12-03)

Rows 1 to 9 are in this plan; 10 to 19 are a second pass. Screen numbers are the original mockups' (`https://claude.ai/artifact/XUmwdZjqjbkuo2VvbGsn1a`).

| # | Screen | Missing | Task |
|---|---|---|---|
| 1 | 12 People | Booked-tomorrow unanswered and fresh cancellations in "To contact today"; Coming / Can't make it on the list; group filter | 8 |
| 2 | 37 What changed | Since the last visit; sign-ups; every needs-you item; day grouping; an action per line | 4 |
| 3 | 24 After a shift | Where the sheets are now; Shift 1 of 3 and Save and go to the next; a shift note; running signature total | 10 |
| 4 | 1 / 26 Day view | Fuller words per person (stateWords unused; asked when; new online) | 9 |
| 5 | 25 Week's plan | Days, times and counts per priority; dates in words; asked and not answered | 10 |
| 6 | 33 Fill a spot | Who cancelled, when, why | 10 |
| 7 | 23 Log a handoff | Five kinds; the person's sheets and estimate; a searchable picker; a summary sentence | 10 |
| 8 | 28 Plan delivery or pickup | What was asked for and when; sheets prefilled | 10 |
| 9 | 14 Next 28 days | Open or Full in words; a legend; a row per place | 9 |
| 10 | 11 / 13 Places | Part-of-town filter, times, sort by next shift, address search, inline spots, private regular places | later |
| 11 | 27 Set priorities | Start from last week; only places with shifts that week; a why note; who set them | later |
| 12 | 8 / 20 Connect | Where each tab and column goes | later |
| 13 | 4 to 6 Sign up | DC resident, home delivery, area filter, spots left, none of these, thank-you details | later |
| 14 | 36 When are you free | Can't help next week; pick an open spot now; dates on days | later |
| 15 | 32 Off the shift | Reason buttons; other spots with Take | later |
| 16 | 2 / 17 / 18 Book | The sentence before Book; another day or time; prefilled new place; address | later |
| 17 | 39 Viewer | View only notice; a Monday to Sunday week; signature count | later |
| 18 | 35 Ask who is free | Pick a person or group; don't contact | later |
| 19 | 3 / 7 / 10 / 16 | Open spots by date; paste a list; column guesses by certainty; next steps after import | later |
