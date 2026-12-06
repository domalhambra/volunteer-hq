# Task 9a report: the way back in a report

Worktree: /home/user/volunteer-hq/.claude/worktrees/agent-aa15d76ef849b89e5
Branch: worktree-agent-aa15d76ef849b89e5 (reset to BASE 8c96717 first)
Commit: 6a3cf75 Reports: the way back, kept sheets, a member's handover, blank sheets back
(This file is not committed: the shared sdd folder refused the write.)

## What was built (src/lib/server/app/report.ts)

- `type WayBack = { how: ReportReturn; where; when; whoKey; laterBooking }`, exported.
- `opened(t, orgId, by, bookingKey)`: the shared checks, pulled out of `saveReport` and now used by all three saves. It refuses mirror ("Change it in the workbook."), a booking that holds no spot, another volunteer's booking ("That shift is not yours.") and a report whose custody has moved (R6). `saveReport` behaves as before.
- `wayBackRow` checks a way back and maps it to the report columns:
  - **pickup**: the address given, else People's `home_address` plus `unit`. With neither it refuses: "We need an address to come to."
  - **dropoff**: must match one of the group's drop spots (case-insensitive). It stores the spot's own name, so the Sheet log writer's `keeperOf` finds it. Otherwise it refuses: "Choose where you will drop them."
  - **handover**: a `whoKey` that is a member id (checked against a UUID pattern before the query) goes in `return_who_key`, with the member's display name in `return_where`, and counts for S7. A `whoKey` that is a person key also goes in `return_who_key`, with the name. A typed name stays in `return_where` and `return_who_key` stays null. An unknown key refuses with "Choose who has them."; no key and no name refuses with "Type who has them."
  - **keep**: `laterBooking` must be the person's own booking that holds a spot, on a later shift. Otherwise it refuses: "Choose a later shift of yours." The booking's key goes in `return_where`.
  - **unsure**: no where and no when.
- `putWayBack` saves the way back untracked (PF10). Moved: a pickup adds an open pickup `sheet_run` (runner null) dated today in the group's zone, with "<place>, <when>" in `where_text` (PF15). If the person already has an open run with no runner, it updates that run instead, so there is only ever one. Synced: `syncStack` on the plan's stack, then `flush` after the transaction.
- `saveWayBack(db, orgId, by, bookingKey, w, opts?)`: refuses until the first answer is in ("Answer the first question first."), saves the way back, calls `finishIfDone(..., 'back')` and returns `reportNext(..., 'back')`.
- `saveBlank(db, orgId, by, bookingKey, a, w?, opts?)`:
  - **keep**: `return_how` keep, with `return_where` the next later booking or null. The record is left as it is.
  - **give-back with w**: the way back is saved through the same checks.
  - **give-back without w**: saves nothing. It calls `finishIfDone` with no `after`, so the report does not finish, and the next step is `back` (`giveBack` is passed to `reportNext`).
  - **none**: `return_how` none. This is what the later `blank-mismatch` item reads against sheets out. No handoff is touched (P1).
  - It refuses a report that has signatures: "Tell us how the signed sheets get back." It also refuses an unknown answer: "Choose one."
- Also in this commit: the coordinator's import fix. `handoffEffect` and `sheetsOutFrom` now come from `../../schedule/handoffs`.

## Tests (tests/app/report.test.ts), TDD

RED: `npx vitest run tests/app/report.test.ts` gave "Tests 11 failed | 22 passed (33)", each failure "TypeError: saveWayBack is not a function" (or saveBlank).

GREEN: `npx vitest run tests/app/report.test.ts tests/schedule/sheets.test.ts tests/schedule/custody.test.ts` gave "Test Files 3 passed (3), Tests 68 passed (68)".

The 11 new tests are the brief's 8 plus 3 more:
- pickup needs an address
- member vs typed name (`returnPlanned` true and false)
- keep needs a later booking (also refuses an earlier booking and another person's booking)
- moved: one open pickup run (dated the report's day, where_text with the volunteer's time; another way back makes no run)
- synced: a drop spot with a keeper writes "Volunteer drops off", Pick up at and "Dana Organizer" with no press
- the last step finishes the report: back last, then blank last, each with one history line
- got none then give back makes a blank return (two steps, then one step), with no handoff written
- says none while the record shows 40 out (`return_how` none, the record still shows 40, `holdsSheets` still true)
- extra: the blank question is refused with signatures
- extra: the way back's guards (first answer, not yours, locked, cancelled)
- extra: synced, a drop spot must be one of the group's

`npm run check`: no errors in report.ts or its test. The 296 errors that remain are all route files missing `./$types` in the worktree, or follow-on `implicit any` and `unknown` errors from that.

PF21: no new imports into sync/outbox.ts or app/history.ts. report.ts already imports `syncStack` from sync/sheetLog, and nothing in sync/ or schedule/ imports app/report.

Full `npm test` and `npm run build` were not run (parallel lane; the controller runs them).

## Self-review and concerns

1. Refusal words the brief did not give: "Choose where you will drop them.", "Choose who has them.", "Type who has them.", "Choose a later shift of yours.", "Choose how the sheets get back.", "Tell us how the signed sheets get back.", "Choose one." Task 10's screens may want to reword them.
2. Changing the way back from pickup to something else does not delete the open pickup run made earlier. A run has no booking key, so I could not tell a report-made run from one the organizer made. A stale "nobody to pick up" run could stay.
3. Five tests set up two groups each and hit the 5 s default timeout on the shared CPU. I gave four of the new ones 20 s. The existing test "Skip this on the place step..." timed out once under load and then passed. It was not changed.
4. `saveBlank('keep')` with no later booking stores keep with `return_where` null. The spec's "Yes, I'll keep them for my next shift" has no condition, so it is not refused.

## Fix round 1 (commit 83e64a7)

What changed in src/lib/server/app/report.ts:
1. **Stale pickup run (C4, S11).** In a moved group, a way back that is not pickup now sets `flag: 'cancelled'` on the person's live open pickup run: no runner, not done, no flag. The run is flagged, not deleted. This applies through `saveWayBack` and through `saveBlank` keep, none and give-back with a way back. A flagged run no longer counts as the open run, so a pickup chosen again makes a new live run.
   - Note: at this base `cancelRun` in petition.ts still deletes the run. I followed the ruling and flag it here.
2. **Handover to a person with no name.** It now stores `return_where` null, never the raw key.
3. **`laterBookingOf`.** It compares the shift's date and start time, so a shift later the same day counts and an earlier one the same day does not. With no shift row for the report's booking, nothing counts as later; a candidate booking with no shift row is skipped.
4. **`saveBlank` give-back with how `keep`** now refuses: "Choose how the sheets get back."

New tests in tests/app/report.test.ts:
- The test "changing the way back from pickup leaves no live open run": pickup then unsure leaves no live open run, the old run is flagged cancelled, and pickup again makes a new live run.
- Additions to existing tests: a nameless person handover, a same-day morning shift refused, a same-day evening shift accepted, a booking with no shift row refused, and give-back with keep refused.

These assertions were written alongside the fixes; I did not run them separately to see them fail first.

Command: `npx vitest run tests/app/report.test.ts tests/schedule/sheets.test.ts tests/schedule/custody.test.ts` gave "Test Files 3 passed (3), Tests 69 passed (69)".
`npm run check`: no errors in report.ts or its test; the same 296 worktree `./$types` errors as before.

Concern 2 above is resolved. The others stand; the refusal words get sign-off with the screens.

## Fix round 2 (commit 297e14b)

The cancelled flag on a run is now honored everywhere a run is read as open:
- **`isLiveRun(r)`** in src/lib/schedule/custody.ts, a leaf module that imports only schema types: a run that is not `cancelled` and not `replaced`.
- **pipeline.ts** calls it in place of its local `live` rule, which is removed.
- **petition.ts** has an exported `openRun(run)`, meaning not done and `isLiveRun`. It is used for:
  - the holders' pickup
  - the waiting requests' delivery
  - the `runs` and `late` lists
  - `planRun`'s fill guard
- **src/routes/(app)/petition/plan/+page.server.ts**: the `fill=` guard uses `openRun`, so a cancelled run answers 404 like a done one.
- Imports stay one-way: custody.ts imports nothing from the app, and petition.ts and pipeline.ts import custody.

Tests:
- In the report test "changing the way back from pickup leaves no live open run": while the pickup stands, `petitionState` lists it. After the change to unsure, Finley has no run in `runs` or `late`, `planRun` with that `runId` returns null, and the run keeps no runner.
- In tests/routes/app.test.ts, the `fill=` test now also checks that a cancelled run gives 404.
- I did not run these first to see them fail.

Command: `npx vitest run tests/app/report.test.ts tests/app/petition.test.ts tests/schedule/pipeline.test.ts tests/schedule/custody.test.ts tests/routes/app.test.ts --no-file-parallelism` gave "Test Files 5 passed (5), Tests 307 passed (307)".
- The same five files run in parallel failed 12 report tests, all on the 5 s timeout, on the shared CPU. Run one file at a time, all pass.

`npm run check`: no new errors. The plan page's 3 errors are its existing `./$types` ones, and the total is still 296.
