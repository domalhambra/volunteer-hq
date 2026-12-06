# Task 12i report: mode changes and the export (5.7, W13)

Status: DONE_WITH_CONCERNS (uncommitted, as asked; the controller commits)

## What was built
- `src/lib/server/app/settings.ts`
  - `turnOnSync(db, orgId, by, now = new Date())` sets `org.sync_since = now`, so earlier `sheet_write` values stop counting as the app's (`lastAppValue`) until a new write lands.
  - `moveOver` calls a new private `foldRequests`: each undelivered `sheetlog:` request becomes a `sheet_stack` (person, sheets rounded from `sheets_needed`, `sheet_log_id` = the request's `sheet_id`, `opened_at` = the move time). A row already held by a stack is skipped, so a second move folds nothing twice. Untracked system state, like the move's shifts. `saveSheetPlan` then finds that open stack, and as before makes no `app:plan:` request because an undelivered request exists.
  - `turnOffSync`: behavior unchanged (it already kept links and records); its doc now states that plans, reports and stack links stay, and held or given-up writes stay on Problems.
- `src/lib/server/app/exportBook.ts`
  - `SheetLogLine` gains `planToDeliver`; the Plan to deliver column is no longer blank.
  - New private `planLines`: in a moved group only (`appEdits`), each stack and each live run (`isLiveRun`; cancelled or replaced runs skipped) writes Plan to deliver, Who delivers, Deliver to, Who picks up, Pick up at, Signatures reported and Reported on, with the cells from `stackCells` (PF28). Runs become `StackPlan`s ranked below every saved plan, so they only fill what no plan names. A run joins the person's open stack, else the newest; a run with no stack is its own unit. A stack goes on the row its `sheet_log_id` names; any other unit goes on the person's newest row not yet picked up that no stack holds (an app-made row first), else a new row when it has planned cells. The row as read is added as the oldest giver, so a pickup or report alone still reaches a workbook row and leaves its delivery cells as read.
  - In mirror and synced groups the export keeps what the workbook read (S14).
- `src/lib/server/sync/sheetLog.ts`: one word: `stackFacts` is now exported, so the export reads a stack's facts the same way `syncStack` does. This file was not in the brief's list; it is the only line touched there (not the undo hook area).
- Plan and report screens: no change needed. In mirror the person page's sheets panel already shows plans with no keys and "Change it in the workbook." (existing test 'mirror: the panel has no keys...'), `saveSheetPlan`/`markAssigned` refuse, and the volunteer report pages 404.

## Tests
New in `tests/app/mode.test.ts` (describe 'mode changes keep every record (5.7, W13)'):
- sync off keeps plans and reports, read only, and writes nothing
- the move folds an undelivered Sheet log request into the person's stack
- turning sync on again: a cell the app wrote before is not the app's
New in `tests/routes/app.test.ts` (describe 'export'):
- the export writes each stack's planned and reported cells (S0004: Plan to deliver '2026-12-10', Who delivers 'Volunteer picks up', Deliver to and Pick up at 'Office front desk', Who picks up 'Volunteer drops off', Signatures reported 12, Reported on '2025-12-04'; Devon's run-only row; a cancelled run writes nothing; a synced export keeps Plan to deliver as read)

### TDD evidence
RED (settings.ts stashed): `npx vitest run tests/app/mode.test.ts -t "mode changes keep"`
- the move folds...: `expected [] to deeply equal [ [ 'email:blake@example.org', 'S0004', 8 ] ]`
- sync on again: `expected null to deeply equal 2025-12-07T12:10:00.000Z` (sync_since)
- sync off: passed already (turnOffSync already kept everything; the test pins the behavior)
RED: `npx vitest run tests/routes/app.test.ts -t "export"`: S0004 row had Plan to deliver, Deliver to, Who picks up, Pick up at, Signatures reported, Reported on all blank.
GREEN:
- `npx vitest run tests/app/mode.test.ts`: 21 passed
- `npx vitest run tests/routes/app.test.ts`: 196 passed
- One file at a time, also passing: homeNumbers (10), after (19), people (52), petition (73), personLinks (69), updates (15), petitionStages (2), sync/sheetLog (49), app/sheetPlan (36)
- `npm run check`: 0 errors, 0 warnings
- `npm run build`: done
Full `npm test` not run, as instructed.

## Import direction (PF21)
outbox.ts imports only app/mode and app/signupNote (no book.ts, no Sheet log writer); history.ts imports nothing from sync. New edge: app/exportBook -> sync/sheetLog; sheetLog does not import exportBook (no cycle).

## Concerns
1. `sheetLog.ts` touched (export of `stackFacts`), outside the brief's file list; a one-word change that may need a trivial merge with the undo-hook lane.
2. `moveBack` does not remove the stacks folded at the move. They stay linked, unused in mirror; a later move skips them (tested), and turning sync on would use them under the usual link check.
3. Matching an unlinked stack or a run-only unit to a Sheet log row is a heuristic (newest row of the person not yet picked up, held by no stack, app-made first); a run-only delivery and pickup for the same person with no stack can land on two rows.
4. Export applies stack and run cells only in a moved group; in mirror and synced the workbook's read cells stand (S14). If the spec intends synced exports to show the app's plans too, drop the `appEdits` gate.
5. `docs/decisions.md` still says the export leaves Plan to deliver blank (spec section 14 lists that note); not in this task's files.

## Fix round 1 (commit e6f7520, worktree /tmp/claude-0/s/395716377580/scratchpad/wt12i, detached from 7a06231)

What changed:
1. exportBook.ts `planLines`: a run joins the person's newest stack opened (in the group's zone) on or before the run's day and not finished before it (its row's Picked up on or Keeper received on, or `closed_at`); otherwise it is a unit of its own. Stacks are matched to rows first, then runs are placed.
2. settings.ts: `foldRequests` skips a request a stack already holds. A row with an ID is matched by `sheet_log_id`. For a row with no ID (`sheetlog:row:N`), one of the person's open stacks with no Sheet log ID counts as holding it, one stack per request. A stack keeps no request key, and adding one would need a migration, so this rule stands in for a match by key. `moveBack` now deletes the stacks opened at `moved_at` that no plan joined.
3. The cancelled run in the export test now has a later date and another runner (Called-off Runner, 2025-12-11). Without the `isLiveRun` filter the test fails: Who delivers 'Called-off Runner', Deliver to 'Called off St'.
4. A synced export runs `planLines` with `fill: 'planToDeliver'`: it fills a blank Plan to deliver from the stack, keeps every read cell and adds no row. A mirror export keeps what was read. The test now checks both.
5. The export's open-row rule uses `finishedOn` (Picked up on, else Keeper received on), the writer's `finished` rule.
6. `runRank` now orders runs by their place in the run list (`new Date(1 + order)`), with the named `READ_RANK = new Date(0)` for the row as read. Both stay below every saved plan's real time.

Tests:
- tests/app/mode.test.ts: new 'a Sheet log row with no ID is folded once, even on a second move' and 'moving back removes the stacks the move folded that no plan joined'. Both fail without the settings.ts change: 3 stacks instead of 2, and 3 instead of 1. File: 23 passed.
- tests/routes/app.test.ts: new 'the export puts an old pickup on the stack it collected, never on a returning volunteer's new stack'. It fails with the round-0 exportBook. Updated: the cancelled run, and the synced and mirror checks. File: 197 passed.
- Also passing: tests/app/people.test.ts (52) and tests/app/petition.test.ts (73).
- `npm run check` in the worktree: 322 errors, all `$types` or implicit `any` in route files the worktree has not generated. None are in exportBook.ts, settings.ts, sheetLog.ts, mode.test.ts or app.test.ts.

Concerns:
- In the old-pickup test the pickup run is dated November 27. With a run on December 5, the run would join S0002 (opened November 28, still out), which the rule allows: S0002 is newer and not finished.
- Rows with no ID are matched per person, not per request key. See item 2.
