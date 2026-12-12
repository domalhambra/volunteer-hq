# Workbook changes from the Dec 6 review: implementation plan

_Historical record (2026-12-07): the workbook `Problems` tab was renamed `Needs Attention` on 2026-12-11 (see `docs/decisions.md`)._

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the live Volunteer HQ workbook match the Dec 7 design (decisions D1 to D17) before Dom hands ownership to Dennis.

**Architecture:** Two code bases and one live file. The workbook's bound Apps Script lives in `~/Backups/volunteer-hq/script` (its own git repo, clasp, Node tests with a fake Sheets in `tests/fakeSheets.mjs`). Formula, header, format and validation changes go to the live workbook through the Google Sheets connector (`update_formulas`, `update_spreadsheet`, `insert_dimension`) or the Sheets UI where the API has no call. App changes (spec section 8) are a separate plan in this repo; Task 6 waits on one of them.

**Tech Stack:** Google Sheets formulas (LET, MAP, FILTER, XLOOKUP), Apps Script (ES5 style, as `Code.js` is), clasp, `node --test`, `vhq-snapshot`.

**Spec:** `docs/superpowers/specs/2026-12-07-workbook-review-changes-design.md`

## Global Constraints

- Workbook id `1jRDgf9F0boA4XD3sHuxhazGT_DTUxQVR7Mlu4k3Aqj8`. The model is the Drive file "Volunteer HQ (model)".
- Before every live task: `vhq-snapshot save "before <task>"` and a Drive copy named "Volunteer HQ BACKUP before <change>, <date>". After it: `vhq-snapshot diff` on every Home section and Problems.
- Never copy a cell value into a repo, a log, a commit message or chat. Read headers and formulas only; check numbers by diff, not by quoting them.
- Color key: green = type here, blue = fills itself, yellow with orange border = setting. Shades come from cells already in the workbook; no new hex is invented.
- New columns go at the end of a tab, then move; columns move with Sheets' own move, never cut and paste.
- Script commits in `~/Backups/volunteer-hq/script`: `clasp pull` and commit before any push, `clasp create-version "before <task>"` before `clasp push`.
- No model name, Co-Authored-By or "Generated with" line in any commit or file in either repo. No em dashes in workbook text.
- Words in the workbook follow its voice: short, plain, "Fills itself. Look, don't type." on blue notes.

## Review Focus

1. **A re-sorted Home list keeps each tick on its own row.** Ticking a priority, then a new open spot arriving earlier in the list, must not move the ★ to another place. Pinned in Task 7.
2. **A form answer with the availability grid left blank** writes nothing to Usual days or Usual times and empties no cell. Pinned in Task 4.
3. **A place name typed with a trailing space or different case on Shifts** still counts toward Volunteers say and What volunteers said. Pinned in Task 6.
4. **A stack whose circulator has two shifts after drop-off** is due the day after the later one; a Cancelled later shift does not count. Pinned in Task 8.
5. **A suggestion with no address or no name** (an incomplete page) is not written to Places and is logged as a Check row. Pinned in Task 5.

---

### Task 0: Check the model matches the live workbook

**Files:** none (Drive and the workbook).

- [ ] **Step 1:** List both files' tabs and row-1 headers with `get_spreadsheet` (fields `sheets.properties.title`, and row 1 of every tab). Expected: the same tabs and headers.
- [ ] **Step 2:** Compare the formulas in Home column A to I and Problems row 4 (fields `userEnteredValue.formulaValue` only). Expected: identical text.
- [ ] **Step 3:** Compare `clasp pull` output of the model's script project with `~/Backups/volunteer-hq/script`. Expected: no diff.
- [ ] **Step 4:** If anything differs, make a fresh Drive copy of the live workbook, clear every typed row on People, Shifts, Availability, Sheet log, Places and Signups, fill each with 5 to 10 made-up rows under the same headers, and point the model script at it. Record the new model id in `~/Backups/volunteer-hq/script/HOME_LINE.md`.

### Task 1: Rewrite position lookups (D4)

**Files:** live workbook, Home rows of sections 6a and 6c, Problems!H4.

- [ ] **Step 1:** Find every formula that reads People by column number: search Home and Problems formulas for `People!A1:D`, `People!A1:V` and `People!A2:S`. Expected: the five listed in D4, no others. Any other hit is added to this task.
- [ ] **Step 2:** On the model, replace each `VLOOKUP(x, People!A2:S, n, FALSE)` with `XLOOKUP(x, People!$A$2:$A, People!<col>$2:<col>, "")`, where `<col>` is K for 11, R for 18, S for 19; in Problems, `VLOOKUP(sv,People!A1:D,4,FALSE)` becomes `XLOOKUP(sv,People!A1:A,People!D1:D,"")` and `VLOOKUP(xc,People!A1:V,22,FALSE)` becomes `XLOOKUP(xc,People!A1:A,People!V1:V,"")`.
- [ ] **Step 3:** On the model, move People column K one place right and back again. Expected: every Home and Problems number unchanged (`vhq-snapshot diff` style compare, or a before and after export of the model).
- [ ] **Step 4:** Snapshot, apply Step 2 to the live workbook, diff Home and Problems. Expected: no differences.

### Task 2: Code.js finds Places and Shifts columns by header

**Files:**
- Modify: `~/Backups/volunteer-hq/script/Code.js` (`sendVolunteers_`, `reopenCancelledSpot_`, `newShiftsRow_`, `logCountChange_` where they use column numbers)
- Test: `~/Backups/volunteer-hq/script/tests/code.test.mjs` (new; uses `tests/fakeSheets.mjs` and `tests/load.mjs`)

**Interfaces:**
- Produces: `vhqCol_(sheet, header) -> number` (1-based column of the first row-1 cell whose trimmed text equals `header`; 0 when missing). Tasks 6 and 7 use it.

- [ ] **Step 1: Write the failing tests:** `sendVolunteers adds a Shifts row when Send volunteers is not column V` (fake Places with Send volunteers moved to column 3; ticking it adds one Shifts row whose Location is the place name) and `sendVolunteers does nothing when the header is missing`.
- [ ] **Step 2:** `node --test tests/code.test.mjs`. Expected: FAIL (column 22 is hard-coded).
- [ ] **Step 3:** Implement `vhqCol_` and replace every column number in the four functions with a header lookup (Places: Name, Type, Date (events), Send volunteers; Shifts: Date, Location, Volunteer, Status).
- [ ] **Step 4:** `node --test tests/`. Expected: all pass.
- [ ] **Step 5:** Commit `Code.js finds Places and Shifts columns by header`; `clasp create-version "before header lookups"`; `clasp push`; on the live workbook tick one Send volunteers box on a made-up test place, see the Shifts row, delete both.

### Task 3: People columns and order (D2, D3)

**Files:** live workbook, People tab.

- [ ] **Step 1:** On the model: add OK to text, Registered to vote in DC, How often, How they'd like to help (green, plain text) and Runner (green checkbox) at the end.
- [ ] **Step 2:** Move columns into the D3 order, Name staying in A. Hide ID, Ankit's category, Ward, List year, VAN ID, Collect next. Literature stays visible after Notes.
- [ ] **Step 3:** Add the header note "Filled by the Setup form. A newer form answer replaces what you type here." to every column the copy writes (section 7 of the spec).
- [ ] **Step 4:** Check on the model: Home, Problems and Shifts I and J read the same as before the move; the app's reader in this repo, run against the model's headers in a test (`npm test`), reports no missing header.
- [ ] **Step 5:** Snapshot, repeat Steps 1 to 3 live, diff Home and Problems. Expected: no differences. Note the change in Developer Decoded (Task 9 collects the wording).

### Task 4: Remap the Setup form copy to Lea's form (D1, D5, D6)

**Files:**
- Modify: `~/Backups/volunteer-hq/script/SetupCopy.js` (`SC_FORM`, `SC_REQUIRED`, `scReadAnswer`, `scPlan`, `scNotesLine_`, new `scGridDays`, `scGridTimes`)
- Test: `tests/readAnswer.test.mjs`, `tests/plan.test.mjs`

**Interfaces:**
- Consumes: Lea's final question titles (read from her form in Chrome; Task 4 waits until she says the wording is final).
- Produces: `scGridDays(answer) -> string` ("Mon, Sat", days in week order, "" when none) and `scGridTimes(answer) -> string` ("Sat morning; Sun afternoon, evening", or "Mornings, afternoons" when every ticked day has the same parts, "" when none). Answer keys `canText`, `registered`, `howOften`, `help`, `grid` (an object day → array of parts), `neighborhoods`, `orgs`, `comments`.

- [ ] **Step 1: Write the failing tests:** `reads Lea's headers by prefix` (a made-up header row in her wording; every key filled), `grid Saturday morning and Sunday afternoon and evening` → days `"Sat, Sun"`, times `"Sat morning; Sun afternoon, evening"`; `same parts every day` → `"Mornings, afternoons"`; `blank grid writes nothing` (no write for Usual days or Usual times; Review Focus 2); `new person is Not called` (`newRow.Status === 'Not called'`); `OK to text, Registered, How often and How they'd like to help land in their columns`; `organizations and comments go in the Notes line`; `Drop-off instructions and Collect next are never written`.
- [ ] **Step 2:** `node --test tests/`. Expected: the new tests FAIL.
- [ ] **Step 3:** Update `SC_FORM` prefixes and the mapping table to section 7 of the spec; implement `scGridDays` and `scGridTimes`; set a new row's Status to `Not called`.
- [ ] **Step 4:** `node --test tests/`. Expected: all pass.
- [ ] **Step 5:** On the model with a throwaway copy of Lea's form linked: submit three made-up answers (new person, same person with a changed grid, blank grid). Run **Check all answers (no changes)**, then **Copy all answers now**. Expected: the log and People rows match the tests.
- [ ] **Step 6:** Commit `Setup form copy reads Lea's Onboarding Form`; version; push. Lea links her real form; rename the tab Setup form responses, hide it, warning-only protection. The copy stays off.

### Task 5: Suggested places from the form (D7)

**Files:**
- Modify: `SetupCopy.js` (new `scSuggestions(headers, row) -> Suggestion[]`, `scPlacesRow(s, personName) -> object`), `SetupCopyRun.js` (append Places rows)
- Test: `tests/suggestions.test.mjs` (new)

**Interfaces:**
- Consumes: Task 4's header reading.
- Produces: `Suggestion = { name, kind: 'Event'|'Location', address, date, days, hours, web, wouldGo }`.

- [ ] **Step 1: Write the failing tests:** `three pages read in order` (repeated titles matched by their order in the row); `stops at the first empty page`; `an event gets Date (events), a spot gets Days (locations)`; `Status is Suggested and Notes says From the form`; `Who's going (lead) only when wouldGo is Yes`; `a page with no name or no address is skipped and returns a Check reason` (Review Focus 5); `an edited answer adds no second row for the same suggestion` (rows keyed by response row and page number, recorded in the log).
- [ ] **Step 2:** `node --test tests/`. Expected: FAIL.
- [ ] **Step 3:** Implement; `SetupCopyRun.js` appends each new Suggested row to Places by header and logs `New place` with the responses row and page.
- [ ] **Step 4:** `node --test tests/`. Expected: all pass. Model run as in Task 4 Step 5 with two suggestions and one incomplete page.
- [ ] **Step 5:** Commit `Setup form copy adds suggested places`; version; push. Do not turn the copy on until Task 6's gate is met.

### Task 6: Places (D8)

**Files:** live workbook, Places; `Code.js` already reads by header (Task 2).

**Gate:** the app reads Status Suggested as not bookable (separate app plan, spec section 8) and is deployed. Until then, Steps 1 to 6 may land but the copy stays off.

- [ ] **Step 0:** Shifts (D9): add Went (dropdown Yes, No), Worth going back (Yes, Maybe, No) and Report note at the end, green. Steps 3 and 4 read them.
- [ ] **Step 1:** Add Suggested to the Status (type to override) dropdown. In "Place list for Shifts (automatic)", add `*(N2:N<>"Suggested")` to the FILTER condition. Check: a made-up Suggested Location on the model is missing from the Shifts place dropdown and from Priority choices.
- [ ] **Step 2:** Conditional formatting on the Name and Type cells only: Suggested (Status = "Suggested") first, tan; then Type = "Location" lavender; Type = "Event" rose. Shades taken from existing workbook cells.
- [ ] **Step 3:** Add **Volunteers say** (blue): per place, counts of Shifts' Worth going back by Yes, Maybe, No and the latest date, written like `3 yes, 1 maybe · last Dec 13`, empty when none. Match places with `TRIM(LOWER())` on both sides (Review Focus 3).
- [ ] **Step 4:** Add **What volunteers said** (blue, wrap): per place, `TEXTJOIN(CHAR(10), …)` of `TEXT(date,"mmm d")&": "&note` from Shifts rows with a Report note, newest first, same trimmed match. Test on the model with a place typed with a trailing space on Shifts.
- [ ] **Step 5:** Reorder: Name frozen; typed columns first in the order Name, Type, Status (type to override), Area, Quadrant, Address, Days (locations), Date (events), Hours, People wanted per shift, Who's going (lead), Est. crowd, Est. DC residents, Confidential, Notes, Send volunteers; blue columns after. Group Days (locations) and Date (events) so each can collapse. Create filter views Locations (Type = Location, Status ≠ Suggested), Events (Type = Event, Status ≠ Suggested), Suggested (Status = Suggested).
- [ ] **Step 6:** Diff every Home section, Problems, Calendar and Priority choices against the snapshot. Expected: no differences other than the new columns.

### Task 7: Priorities on Home (D11)

**Files:**
- Modify: `Code.js` (`onEdit` routes Home column of the tick to `togglePriority_(e)`)
- Test: `tests/priority.test.mjs` (new)
- Live: Home section 4, new hidden tab Priority data (Place, Date, Ticked on, Ticked by)

**Interfaces:**
- Consumes: `vhqCol_` (Task 2).
- Produces: Priority data rows; Home's ★ reads them with `COUNTIFS('Priority data'!A:A, place, 'Priority data'!B:B, date)>0`.

- [ ] **Step 1: Write the failing tests:** `ticking adds Place and Date and restores the formula`; `unticking removes the row and restores the formula`; `ticking a row whose list re-sorted stars the row's own place` (the handler reads place and date from the edited row at the time of the edit, never a cached index; Review Focus 1); `edits outside the tick column do nothing`; `a multi-cell paste over the column restores every formula and changes no data`.
- [ ] **Step 2:** `node --test tests/`. Expected: FAIL.
- [ ] **Step 3:** Implement `togglePriority_(e)` in `Code.js`. The tick cell formula is `=COUNTIFS('Priority data'!$A:$A,<place cell>,'Priority data'!$B:$B,<date cell>)>0`, one per row, checkbox-formatted green.
- [ ] **Step 4:** `node --test tests/`. Expected: all pass. Commit, version, push.
- [ ] **Step 5:** On the model: add the column and Priority data; section 4 sorts ticked rows first with ★ before the date; tick, re-sort by adding an earlier open spot, check the ★ stays on its place; tick from the Sheets phone app. Warning-only protection on the tick column.
- [ ] **Step 6:** Live: snapshot; copy current-week Priorities rows into Priority data as place and date for each open spot that week; add the column; hide Priorities and Priority choices; update Home's section 4 note to "Tick ★ to make one a priority; ticked rows come first. A ★ drops off once its date has passed."

### Task 8: Home sections 2 and 6 (D12, D13)

**Files:** live workbook, Home section 2 and 6a, Sheet log.

- [ ] **Step 1:** Section 2: remove the "signatures still with volunteers" count and its label; correct the open-spots note to "Fills itself. Look, don't type. Open rows on Shifts (no Volunteer) in the next 14 days, not Cancelled or Moved."
- [ ] **Step 2:** Sheet log: a blue **Due for pickup** column: `Due back` if typed; else the day after `MAXIFS(Shifts!A:A, Shifts!G:G, circulator, Shifts!A:A, ">="&dropped, Shifts!H:H, "<>Cancelled", Shifts!H:H, "<>Moved")` when that is above 0; else `Delivered on + VHQ_OverdueDays`. `dropped` is Delivered on, or Plan to deliver when not delivered. Test on the model: two shifts after drop-off gives the later one plus a day; a Cancelled later shift is ignored (Review Focus 4); a typed Due back wins.
- [ ] **Step 3:** Rebuild 6a: one row per stack still out, overdue first, columns Circulator, Sheets, Dropped off ("Planned <ddd>" until Delivered on), For shift (date and place of that last shift), Due for pickup, Who picks up (red Not assigned when empty), Where, Phone. Header row 119.
- [ ] **Step 4:** Diff Home and Problems. Expected: only sections 2 and 6a changed.

### Task 9: Problems wording and Developer Decoded (D17)

**Files:** live workbook, Problems!H4, Developer Decoded.

- [ ] **Step 1:** Problems: "get Dennis's form filled in" becomes "get the Onboarding Form filled in".
- [ ] **Step 2:** Developer Decoded: one short entry per change in Tasks 1 to 9, in its existing format.

### Task 10: Highlights (D14), after the Dec 7 meeting

**Files:** live workbook, new tab Highlights.

- [ ] **Step 1:** Blocked until Dennis and Lea name its contents. Then: a tab of formulas that mirror the chosen Home sections, no green cells, no "type here" notes, protected so only the owner can edit.

### Task 11: Note for Dennis and the handover

- [ ] **Step 1:** Write a one-page note (Google Doc in Lea's Volunteers folder, Dom shares it) of what changed and what to do after the transfer: turn the Setup form copy on for himself; leave the service account shared; the copy is off until then.
- [ ] **Step 2:** Session log entry and Basecamp to-dos (Highlights, handover) updated.
