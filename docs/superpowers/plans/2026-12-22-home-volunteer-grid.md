# Home volunteer grid: build plan (Sandbox)

> **For agentic workers:** follow this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the approved volunteer grid on the Sandbox sheet's Home tab, proven against made-up cases, ready for Dom to look at.

**Architecture:** A hidden tab, `Volunteer steps`, works out each person's step, words and order with one array formula per column. Home has two formulas that only pick, order and stack those rows. Colours are conditional rules that read codes in Home's hidden columns J to O. The workbook script gains one word so the Show everyone box hides and shows rows.

**Tech stack:** Google Sheets formulas, written by Python through the Sheets API (`~/Backups/volunteer-hq/tools/`, run with `run.sh`); Apps Script pushed with clasp.

**Spec:** `docs/superpowers/specs/2026-12-22-home-volunteer-grid-design.md`. Mockup: `docs/superpowers/mockups/2026-12-22-home-volunteer-grid/s/proposed-home-volunteer-grid.html`.

## Global constraints

- Sandbox only. Nothing in this plan writes to Live. The build tool refuses the Live sheet's ID.
- Every Sandbox write happens under `~/Backups/volunteer-hq/sandbox-lock.md`.
- Home rows 3 to 8 (Signatures collected) are the same before and after: values, formatting, notes, colour rules, row heights and column widths A to O.
- Columns are found by header. People's order differs between the Sandbox and Live.
- Made-up people only, in the repo, in tests and on the Sandbox. Never print a value from Live.
- No email mode is switched on. Test rows go in temporary tabs, so no script or app read sees them.

## Who does what

| Work | Who | Why |
|---|---|---|
| Formulas, Home layout, script push, Chrome check | This session | It needs the live connection, the lock and a browser. |
| A second, separate reading of the rules in Python, with made-up cases | A separate worker (`home-grid-model`) | Self-contained. Someone who has not seen the formulas catches a misread rule. |

## Settled while planning

The spec leaves these open. The formulas and the worker's model both follow this table.

| Point | Settled as |
|---|---|
| Matching a person to shifts and sheets | By name, trimmed, ignoring capitals. Two people with the same name each get a row, and both show the same shift. |
| Which shift a row is about | For a shift rule, that shift (the oldest). For a sheets rule: the shift linked by **Stack ID** or **For shift** (latest), else the next live shift, else the last one that went or still needs a result. To call and To book rows leave the later steps blank, as in the mockup. |
| ✓ in Needs sheets | The linked set, else the person's oldest set that is out. Verified and Counted sets count as back. |
| A set with Drop-off/pickup scheduled and no date | Treated as Need sheets. |
| Several open at one step | Need After-Shift Report: `2 with no result`. Other steps: the oldest, then ` +1 more`. |
| No sheet count typed | `Needs sheets`, `Has sheets`. One sheet is `1 sheet`. |
| Day names in Do next | `today`, `tomorrow`, the weekday up to 6 days ahead, then `Dec 30`. |
| A follow-up due today | `Call: follow-up is due today`. |
| Follow-up due, no phone | `Email: follow-up was due Dec 20`. With neither: `Add a phone or email on People`. |
| Follow-up due while waiting on the volunteer (rule 5) | The step's cell turns yellow, since it is now the organizer's move. |
| Priority, link already sent | `Priority 1: offer help booking`. By text: `Priority 1: text booking link`. By phone: `Priority 1: call and book for them`. |
| Status says they filled out the form, or **Onboarding form on file** is Yes, but no response matches | `Filled out form, no date`. Saying "no form" would be false. |
| Has a shift booked but no onboarding call recorded | To call stays blank. Only a past shift counts as "has had a shift". |
| Last contact before 2026-01-01 | Read as blank, as Home does today. |
| A set of sheets whose shift was cancelled | To book stays blank: a cancelled shift is not a booking. The shift's date still sets the order. |
| A set with no date in its cell | Ordered by its shift's date, else **Due for pickup**, else last. |
| Link already sent, and no email now | `Link sent: offer help booking`, as the spec's table has it. With no phone either: `Add a phone or email on People`. |
| Priority, To call, no phone | `Priority 1: email for a phone number`. |
| Phone | `202-555-0100`. Anything that is not ten digits shows as typed, in red. Missing: `No phone`. |
| A long note | Shown in full on one line until the edge of the screen area; not cut. |
| More people under Show everyone than its 90 rows hold | The last row says how many are not shown. |
| Row heights | 36 pixels for every grid row, group headings too, because the headings move. Heading text is on two lines: who they are, then what to do. |

## Review focus

1. **Nobody in a group, or nobody at all:** the heading says so, with no error.
2. **A name with odd spacing or capitals on Shifts or Sheet log:** still matches.
3. **A bad date, a number typed as text, or an error cell on People:** that row still shows; the rest are not affected.
4. **More people than a list holds:** the heading or last row says how many are missing.
5. **Someone inserts a column on People or Shifts:** every reference moves with it.

---

### Task 1: The rules, as formulas

**Files:** Create `~/Backups/volunteer-hq/tools/home_grid_formulas.py`, `~/Backups/volunteer-hq/tools/home_grid_case_test.py`.

**Produces:** `steps_columns(tabs: dict, headers: dict) -> list[tuple[str, str]]` (column heading, formula) for any set of tab names, so the same formulas run on temporary tabs and on the real ones. `home_formulas(...) -> dict` with the grid, Everyone else, counts and links.

- [x] Write the shift, sheets and person columns.
- [x] Load a first hand-made set of cases into temporary tabs `tmp People`, `tmp Shifts`, `tmp Sheet log`, `tmp Forms`, and read the result back.
- [x] Every row of the spec's tables "What each row says", "Booking" and "Done steps" gives the exact words in the table.

### Task 2: A second reading of the rules (worker)

**Files:** Create `model.py`, `cases.json`, `test_model.py` in the worker's own folder; the accepted copy goes to `~/Backups/volunteer-hq/tools/home_grid_model/`.

**Produces:** `evaluate(tables: dict, today: date) -> dict` with one result per person (group, step, the six cells and their colours, Do next, place in the list), and at least one made-up case for every table row and every Review focus line.

- [x] The worker's own tests pass: `python3 -m unittest -v`.
- [x] Load its cases into the temporary tabs. Every person matches the model on every field. For each difference, read the spec, fix the side that is wrong, and note it.
- [x] Delete the temporary tabs.

### Task 3: Build it on the Sandbox

**Files:** Create `~/Backups/volunteer-hq/tools/apply_home_grid.py <sbx> [apply]`. Dry run without `apply`.

- [x] Take the lock. Save a full backup of the Sandbox: values, formulas, formats, notes, rules, row heights.
- [x] Create `Volunteer steps` (hidden), with a note on each heading that says what it works out.
- [x] In one batch: insert the rows before New volunteers to call, add columns P to V, write headings, box, formulas, colours, `VHQ_Show_Everyone` and `VHQ_Rows_Everyone`.
- [x] Rewrite the links in row 1 so they close up, and point the open shifts list's `↓ Call list` link at To book.
- [x] Untick and hide To do today, New volunteers to call, Volunteers to call, Petition sheets and This week.
- [x] Update every Home row number in Developer Decoded, and add the grid and its colours.
- [x] Check: Home rows 3 to 8 identical, no new formula errors on any tab, the six counts plus Helping another way equal the people listed, nobody listed twice.

### Task 4: Show everyone in the script

**Files:** Modify `Code.js` and `tests/homeSections.test.mjs` in the workbook script's private repo, on a branch.

- [x] Add `Everyone` to the test's list of sections; run `npm test`; it fails.
- [x] Add `'Everyone'` to `VHQ_HOME_SECTIONS`; the tests pass.
- [x] Pull the Sandbox's script first, change only `Code.js`, push, pull again, and compare.

### Task 5: Prove it on screen

- [x] In Chrome on the Sandbox, beside the mockup: layout, colours, two-line cells, heading text not cut off.
- [x] Tick and untick Show everyone. Done as the sheet's owner. Not checked as an editor who isn't the owner.
- [x] Type a Last contact date for someone in To call: they turn grey and the next person appears. Move it back three days: they go to the back. Type a future Follow up on: nothing moves. Put the values back.
- [x] Release the lock with a History line, and log the build in `audit-builds.md`.
- [x] Update `docs/handbook.md`, `docs/decisions.md` and `docs/README.md`. `npm test` passes.

## Not in this plan

Live. After Dom has looked at the Sandbox, Live gets the same tool behind its own go-ahead, a fresh backup, and a count check against that backup.
