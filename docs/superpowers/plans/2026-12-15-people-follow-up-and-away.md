# People follow-up and away Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** People gets Interaction notes, Follow up on, Away until and Online promotion; Home 4b becomes one call list with follow-up and away bands; away counts as N everywhere; Sheet log D and E get their blank-sheet names.

**Architecture:** The app learns two things first (read Away until as N; accept both Sheet log names), then the Sandbox sheet is changed by a tested Python tool and checked end to end, then the Live sheet is changed by hand from the Sandbox's proven formulas. Every reader accepts both Sheet log names before either header changes.

**Tech Stack:** SvelteKit, Drizzle on Neon, Vitest; Apps Script (V8); Python 3 with the Sheets API and the vhq-audit service account for the Sandbox.

**Spec:** `docs/superpowers/specs/2026-12-15-people-follow-up-and-away-design.md`

**Who does what:** Tasks 1 and 3 go to Gemini workers (parent name `contact`). Task 4 is a Gemini worker under the Sandbox lock. Tasks 2, 5 and 6 are this session's: they need the Live sheet, the Sheets connector, the Live script or a merge to main.

## Global Constraints

- Real volunteer data never enters the repo or a tool folder: made-up rows only, under the real tab names and headers. Never log a cell value.
- No model identifier and no co-author line in any commit. Work on `claude/*` branches; never commit to `main`.
- Never touch the Live workbook (`1jRDgf9F0boA4XD3sHuxhazGT_DTUxQVR7Mlu4k3Aqj8`) from a worker. Sandbox writes take `~/Backups/volunteer-hq/sandbox-lock.md` first and give it back with a History line.
- Interface words: no em dashes, no gendered pronouns.
- Gate before merge, in the worker's own worktree: `npm test`, `npm run check`, `npm run build` on the branch rebased on latest `main`.
- New People headers, exactly: `Interaction notes`, `Follow up on`, `Away until`, `Online promotion`.
- New Sheet log headers, exactly: D `Blank sheets needed` (was `Sheets`), E `Blank sheets handoff date` (was `Drop-off/pickup scheduled`). The Status word `Drop-off/pickup scheduled` does not change.
- 4b heading, exactly: `4b  Volunteers to call: follow-ups, open shifts, away`.
- A follow-up ends only when Follow up on is cleared or moved later. A new Last contact does not end it.
- Unreported shift: held Status `Confirmed with sheets` or `Confirmed, sheets scheduled`, ended 2 or more days ago, not before the reports start date. Its flag chip on Shifts Emails sent is exactly `No report`.

## Review Focus

- **Away until in the past or blank:** the person is treated exactly as before (Task 1 test `away date passed counts as Y`; Task 3 test on band 3).
- **Away until today:** still away today, back tomorrow (Task 1 test `away until today is still away`).
- **Staff (N) with a follow-up date:** shows in band 1, never in bands 2 or 3 (Task 3 test).
- **A Sheet log that has one new header and one old one** (rename half done): every reader still finds both columns (Task 1 test `mixed old and new Sheet log headers`).
- **Dennis clears a script-set follow-up, the shift is still unreported:** it does not come back on the next run (Task 3a test `cleared flag stays cleared`).
- **The volunteer already has a follow-up date Dennis set:** the script leaves it, adds the chip, paints nothing (Task 3a test `existing date untouched`).
- **Online promotion typed as yes or YES, or with spaces:** counts as answered (Task 3 test; trim and ignore case, as the other Yes/No columns are read).

---

### Task 1: The app reads Away until and both Sheet log names (worker `contact-app`)

**Files:**
- Modify: `src/lib/workbook/shape.ts` (add `'Away until'` to `TABS.people.optional`; `HEADER_ALIASES.sheetLog` with a dated TODO to remove after the Live rename)
- Modify: `src/lib/workbook/tabs/people.ts` (`awayUntil: string | null`, read with `r.quietDate('Away until')`, like Last contact)
- Modify: `src/lib/server/db/schema.ts` (`away_until: date('away_until', { mode: 'string' })` on person, nullable)
- Create: `drizzle/0049_*.sql` with `drizzle-kit generate` (one nullable column, nothing else)
- Modify: `src/lib/server/mirror/store.ts` (map `away_until: p.awayUntil` beside `volunteer_prospect`)
- Modify: `src/lib/server/app/callList.ts` (skip a person whose `away_until >= today`, next to the staff skip, comment "Away counts as staff until the date passes, as on the Home tab.")
- Modify: `apps-script/audit-builder/Rows.js` (made-up People rows get the four new columns, some filled; Sheet log uses the two new header names)
- Modify: `docs/handbook.md` (People columns; Sheet log headers), `docs/decisions.md` (one dated row: away read as N; Sheet log aliases; and a dated row noting the 2026-12-14 circulator checklist was built in #143, since its heading still says designed, not built)
- Test: `tests/app/people.test.ts`, `tests/app/callList.test.ts`, `tests/app/scheduledOnSheetLog.test.ts`, `tests/appsScript/auditBuilder.test.ts`

**Interfaces:**
- Produces: `HEADER_ALIASES.sheetLog = { 'Blank sheets needed': ['Sheets'], 'Blank sheets handoff date': ['Drop-off/pickup scheduled'] }`. `SCHEDULED_HEADER` and the literal `'Sheets'` stay as they are; every lookup already goes through `headerNames`. Where one does not (check `src/lib/server/mirror/peopleSortGuard.ts`, `src/lib/server/mirror/sheetOverrides.ts`, `src/lib/server/sync/sheetLog.ts`), route it through `headerNames`.
- Produces: person column `away_until` (ISO date string or null).

- [ ] **Step 1: Failing tests.** `people.test.ts`: a People grid with `Away until` = `2026-12-20` gives `awayUntil: '2026-12-20'`; without the header gives `null`. `callList.test.ts` with today `2026-12-15`: `away until 2026-12-20 is left out`; `away until today is still away` (2026-12-15 left out); `away date passed counts as Y` (2026-12-14 included); `staff stay out` unchanged. `scheduledOnSheetLog.test.ts`: `new Sheet log headers read like the old ones` (same grid under `Blank sheets needed` / `Blank sheets handoff date` gives the same result as `Sheets` / `Drop-off/pickup scheduled`); `mixed old and new Sheet log headers` (one of each) gives the same result.
- [ ] **Step 2: Run** `npx vitest run tests/app/people.test.ts tests/app/callList.test.ts tests/app/scheduledOnSheetLog.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** the file changes above. Generate the migration; read it and confirm it only adds the nullable column.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then `npx vitest run tests/appsScript/auditBuilder.test.ts` after the Rows.js change: PASS.
- [ ] **Step 5: Gate** `npm test && npm run check && npm run build` on the branch rebased on `origin/main`. Expected: all pass, docs check 0 findings.
- [ ] **Step 6: Commit** on `claude/agy-contact-app`.

### Task 2: Scripts accept both Sheet log names (this session, after the formatted-emails code merges)

**Files:**
- Modify: `apps-script/emails/Core.js` `EMAILS_HEADERS.sheetLog`: `sheets: ['Blank sheets needed', 'Sheets']`, `plan: ['Blank sheets handoff date', 'Drop-off/pickup scheduled']` (lists are supported: new name first).
- Modify (not in this repo): Code.js in `~/Backups/volunteer-hq/script` and in the Sandbox copy-script folder: `vhqCol_(sh, 'Blank sheets handoff date') ||` before the old name in `sheetLogScheduled_`; and remove the `'Lost link (personal)'` and `'Lost link'` entries from the Jump to map (the email was removed 2026-12-11; the Live dropdown option went 2026-12-15).
- Test: `tests/appsScript/emails.test.ts`

- [ ] **Step 1: Failing test** `sheet log with the new header names gives the same sheets line` (a made-up stack row under the new names renders the same `{sheets line}` as under the old).
- [ ] **Step 2: Run** `npx vitest run tests/appsScript/emails.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the two lists and the Code.js line.
- [ ] **Step 4: Run** again. Expected: PASS. Gate as in Task 1, Step 5.
- [ ] **Step 5: Commit** (repo on its branch; Code.js in each script folder's own git).

### Task 3: Sandbox sheet tool (worker `contact-sheet`, in `~/Backups/volunteer-hq/tools`)

**Files:**
- Create: `~/Backups/volunteer-hq/tools/apply_people_followup.py`, `~/Backups/volunteer-hq/tools/test_apply_people_followup.py`. Style and helpers: `apply_home_start_here.py` and `vhq.py` in that folder. Flags: `--sheet-id`, `--key`, one of `--dry-run | --verify-only | --apply`, and `--part people|home|sheetlog|all`. Refuses the Live ID always.

**What `--apply` does, by part:**
- `people`: move Last contact to sit left of Next step; insert Interaction notes right of Last contact; insert Follow up on and Away until right of Next step; add Online promotion right of Can deliver with the same Yes/No dropdown, white body and dark blue header as the other hand-filled columns; date validation on Follow up on and Away until; a conditional format turning the whole row gold when Follow up on is a date on or before `TODAY()` (gold: the workbook's existing gold or priority fill, read from the sheet, no new hex); grow the basic filter to every column; extend the header row's warning protection; Developer Decoded rows for the four new columns. Use `moveDimension` and `insertDimension` so references follow.
- `home`: rewrite 4b as three bands in one formula: band 1 follow-ups due (Follow up on ≤ today, most overdue first, best-spot column `Follow up: <Next step> (due <ddd, mmm d>)`, or `No report: <place>, <ddd mmm d>` for the person's oldest unreported shift when they have one, staff included); band 2 away and Online promotion blank (`Away until <ddd, mmm d>, ask about online promotion`, staff excluded); band 3 as today, excluding staff and anyone away. Still capped at 30 rows; bands 1 and 2 come first. Heading and its description line (`Follow-ups due first, then people away, then everyone else on People except staff (N people) · ...`). Sections 3 and 4 treat Away until ≥ today like Volunteer prospect N. Grey styling for band 2 rows, gold for band 1, by conditional format on the 4b range.
- `sheetlog`: rename D and E headers; Home C13's link text names `Blank sheets handoff date`; Developer Decoded rows for D and E.

- [ ] **Step 1: Failing tests** in `test_apply_people_followup.py`: the plan refuses the Live ID; the `people` plan puts the five contact headers in the order Last contact, Interaction notes, Next step, Follow up on, Away until; the band formula, evaluated by the tool's own pure Python model of the rule against made-up rows with today `2026-12-15`, orders: overdue follow-up (12-10) before due-today follow-up (12-15) before away-unasked before others; away-answered (`yes`, `NO `) and away-with-past-date (12-14) are not in band 2; staff with a follow-up is in band 1; staff without one appears nowhere.
- [ ] **Step 2: Run** `python3 -m pytest test_apply_people_followup.py -q`. Expected: FAIL.
- [ ] **Step 3: Implement** the tool. `--verify-only` checks: header order; no `#REF!`, `#N/A`, `#ERROR!`, `#VALUE!` on Home or People; Home card counts and section 3 and 4 counts unchanged on made-up data with no new dates filled; the filter covers every column.
- [ ] **Step 4: Run** the tests. Expected: PASS. `--dry-run` against the Sandbox prints the planned requests (read only; no lock needed).
- [ ] **Step 5: Commit** in the worker's folder copy.

### Task 3a: Unreported shifts start a follow-up (worker `contact-emails`, after formatted-emails Task 3, same branch)

Same worker and branch as the formatted-emails plan, because it touches the same script files; never a second worker on them.

**Files:**
- Modify: `apps-script/emails/Core.js`: a pure `emailsNoReportSteps(ctx, people, now) → step[]` beside the run plan, using `emailsHeld_`, `emailsChipOn_` and `EMAILS_REPORTS_FROM`; a `noReport` entry in `EMAILS_KINDS` with `shiftChip: 'No report'` and no template; People read by header name `Follow up on` (missing header: no steps, one logged problem).
- Modify: `apps-script/emails/Main.js`: carry out `flag` (write today's date, paint the pink, add the chip) and `unflag` (clear date and pink) steps on every timed run, whatever the email modes; the edit handler clears the pink when a person edits a `Follow up on` cell on People.
- Test: `tests/appsScript/emails.test.ts`

**Interfaces:**
- Produces: steps `{ act: 'flag' | 'unflag' | 'chip', shiftRow, personRow, date }`.

- [ ] **Step 1: Failing tests:** `confirmed shift ended 2 days ago flags a blank follow-up`; `ended 1 day ago does nothing`; `Tentative, Went, No-show or Cancelled does nothing`; `existing date untouched` (chip added, no flag); `cleared flag stays cleared` (chip present, blank cell, no flag); `report in clears a pink untouched date`; `report in leaves a date Dennis changed`; `before the reports start date does nothing`; `runs with every email mode Off`; `no Follow up on header: no steps`.
- [ ] **Step 2: Run** `npx vitest run tests/appsScript/emails.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** again, then the full gate. Expected: PASS.
- [ ] **Step 5: Commit** on `claude/agy-contact-emails`; report `RESULT: done`.

### Task 4: Sandbox end to end (worker `contact-sandbox`, under the lock)

Starts after Tasks 1 to 3 are merged or ready. Follows `docs/runbooks/audit-copy.md` and the Sandbox deploy rules in `~/Backups/volunteer-hq/audit-builds.md`.

- [ ] **Step 1:** Take the lock. Snapshot Sandbox People, Home, Sheet log (JSON next to the tool).
- [ ] **Step 2:** Migrate the Sandbox Neon branch (0049), deploy the Task 1 branch to the Sandbox app from a clean copy, lock the deploy. Push the Task 2 script change to the Sandbox copy script only (confirm its script ID is not Live's). Email modes stay Off.
- [ ] **Step 3:** `--apply --part people`, then `--part home`, then `--part sheetlog`; `--verify-only` after each. Expected: pass each time.
- [ ] **Step 4:** Proof: fill made-up dates on three People rows (follow-up overdue, away unasked, away answered No) and read 4b back; give a made-up Confirmed shift an end 3 days ago, run the email script's timed function once with modes Off, and check that person's Follow up on is today and pink, the shift has the `No report` chip, and 4b band 1 shows `No report: ...`; set the shift to Went, run again, and check the date and pink are gone; Sandbox app sync shows no banner and the call list leaves the away row out; type a date in Blank sheets handoff date and check the edit handler still moves that stack's Tentative shift; put the rows back.
- [ ] **Step 5:** Reset what Step 4 touched, return the lock with a History line, report with the proof lines.

### Task 5: Live (this session; Dom's go-ahead for the merge)

- [ ] **Step 1:** Drive backup copies of People, Home and Sheet log on the Live sheet.
- [ ] **Step 2:** Merge Task 1 to `main` (Netlify deploys), run the Live Neon migration, check the Live app reads the sheet with no banner.
- [ ] **Step 3:** `clasp pull`, commit, apply Task 2's Code.js and Core.js change, `clasp push` to Live. No manifest change.
- [ ] **Step 4:** People, then Home, through the Sheets connector, copying the Sandbox's proven formulas and formats (long formulas in their own `update_formulas` call). Then the Sheet log rename, last.
- [ ] **Step 5:** Read back: header order, 4b heading and bands, no error cells, card counts unchanged, filter covers every column.

### Task 6: Clean up the aliases (this session, after Live is renamed and read once)

- [ ] Remove the `HEADER_ALIASES.sheetLog` entry, set `SCHEDULED_HEADER` and the `'Sheets'` literals to the new names, drop the old names from `EMAILS_HEADERS` and Code.js; gate; commit.
