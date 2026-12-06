# Task 12h report: keeping the Sheet log honest after edits, cancels and Undo (W5, W11, W12)

Status: DONE_WITH_CONCERNS (small concerns, listed below)
Worktree: /home/user/volunteer-hq/.claude/worktrees/agent-acc263bca38a35eb2
Branch: worktree-agent-acc263bca38a35eb2 (reset to BASE ec026e1 first)
Commit: 0d25f08 Sheet log upkeep: Link again, a cancel offers to clear, Undo reverses the app's cells
(This report is uncommitted at the worktree root: the shared folder refused the write.)

## What was built

- `src/lib/server/app/history.ts`: `undo(db, orgId, changeId, by, afterUndo?)`. The hook runs inside the Undo transaction after every line is reversed, and gets the reversed lines (newest first). New exported type `ChangeRow`. history.ts still imports nothing from `src/lib/server/sync/` (PF21).
- `src/lib/server/sync/sheetLog.ts`:
  - `linkAgain(db, orgId, by, stackId)`: clears `unlinked_at`, runs `syncStack` (links the person's open row or claims the lowest open one, as in 4b), and writes one history line on `sheet_stack` (before and after), so it has Undo. Refuses a non-uuid id, a missing stack and a stack that is already linked.
  - `clearStackCells(db, orgId, by, bookingKey)` and `keepStack(...)`: the plan leaves the stack (`updateTracked` sheet_plan `stack_id: null`, with Undo). Clear then runs `syncStack`, so the stack's cells are rewritten from the other plans or blanked, guarded. Keep writes nothing. Result: `{ ok, words, change, queued }`.
  - `undoWithSheetLog(db, orgId, changeId, by)`: `undo` with a hook that, in a synced group, runs `syncStack` for each stack the undone lines touched (`sheet_plan` before and after `stack_id`, `sheet_stack` record key, `shift_report` booking to plan to stack). A `typed-by-hand`, `frozen` or `on-filled` skip sets `sheet_log_kept` on the Undo's own line (`undoes = changeId`) and the words become `KEPT_WORDS` ("Undone. The Sheet log kept Dennis's words."). Moved and mirror: plain `undo`.
  - Data for Updates: `droppedStacks`, `cancelledOnLog` (a plan still on a linked open stack whose booking no longer holds its spot, or whose delivery day is on or after the shift day), `keptUndos`.
  - Refactor: the naming helpers of `stackFacts` moved into `namer()` (with `giverOf`), so the cancelled item names the giver the same way. No behavior change.
- `src/lib/server/app/needs.ts`: `sheetLogNeeds(db, group, now)` builds the four items (synced only) and `needsFor` adds them:
  - `stack-changed:<stack>`: "Rowan's stack on the Sheet log changed. The app stopped writing to it." Key: Link again (POST `/updates?/linkagain`, field `stack`).
  - `stack-cancelled:<booking>`: "Rowan cancelled Saturday. Their stack on the Sheet log (40 sheets, Alex) is still planned." Keys: Clear the app's cells (`/updates?/clearcells`), Keep it (`/updates?/keepstack`), field `booking`.
  - `sheetlog-kept:<line>`: "Undone in the app. The Sheet log kept Dennis's words." Key: See it on the workbook (the workbook link). Shown for 7 days.
  - `sheetlog-words:<stack>:<header>`: "The Sheet log has other words for Rowan's stack: Who delivers reads Morgan Fixture, the app planned Alex Sample." Key: See Rowan's details.
- `src/lib/schedule/needs.ts`: new `NeedKind` `'sheetlog'`; `needKind` maps `stack-` and `sheetlog-` ids to it. (A one-line edit outside the brief's file list; without it the items fell under "Booked without their link".)
- `src/routes/(app)/updates/+page.server.ts`: a "The Sheet log" group (counted) and three actions `linkagain`, `clearcells`, `keepstack`: organizer, synced only (403 otherwise), 400 with words on a refusal, flush after commit when something was queued, flash with Undo, back through `safeBack`.
- `src/routes/(app)/changes/+page.server.ts`: calls `undoWithSheetLog` in place of `undo`, and flushes in a synced group.
- `src/routes/(app)/people/[key]/+page.server.ts`: new action `linkagain` that links again each of the person's open dropped stacks, flushes, flashes with Undo and returns to the person page.

**The relink action path for Task 7a's key: POST `/people/<key>?/linkagain` (no fields).** The svelte key still links to `/updates`; I did not change the .svelte file. The Updates row posts `/updates?/linkagain` with field `stack`.

## Tests (TDD)

RED: `npx vitest run tests/sync/sheetLog.test.ts -t "keeping the Sheet log honest"` -> `Tests 8 failed | 49 skipped (57)` (the new functions did not exist; items missing).

GREEN, each file run alone:
- `npx vitest run tests/sync/sheetLog.test.ts` -> 57 passed (the 8 brief tests are in "keeping the Sheet log honest (W5, W11, W12)")
- `npx vitest run tests/app/updates.test.ts` -> 21 passed (new: the Sheet log items are a kind of their own, synced only)
- `npx vitest run tests/routes/updates.test.ts` -> 18 passed (new: Link again row and action with Undo; Clear and Keep take the plan off and /changes Undo puts it back; keys are synced only, viewer 403). These route tests were written after the action code, not before.
- Other files touched by the change, run for regressions: tests/app/people.test.ts, tests/routes/personLinks.test.ts, tests/routes/app.test.ts, tests/schedule/needs.test.ts (334 passed); tests/app/sheetPlan.test.ts, tests/app/report.test.ts, tests/app/petition.test.ts (143 passed); tests/app/book.test.ts, tests/app/outbox.test.ts, tests/sync/outbox.test.ts, tests/routes/join.test.ts (113 passed).
- Not run: the full `npm test`, `npm run build` (controller runs them after merge).

`npm run check`: 326 errors, all from `./$types` not resolving in the worktree (node_modules is a symlink to the main checkout, so `$app/tsconfig` points at the main checkout's `.svelte-kit`), and the implicit-any or unknown `event` errors that follow from it. No other error in my files (sheetLog.ts, needs.ts, history.ts, schedule/needs.ts, the three tests).

Import direction (PF21), checked with grep: history.ts imports nothing from sync; outbox.ts imports neither book.ts nor sheetLog.ts; sheetLog.ts imports only app/mode, app/history, app/signupNote from app (no book, no watch). needs.ts now imports sheetLog.ts; sheetLog's import tree does not reach needs.ts.

## Self-review and concerns

1. Group heading "The Sheet log" is my wording: the spec names no heading for these rows.
2. `sheetlog-words` shows the cell values in full ("reads Morgan Fixture, the app planned Alex Sample"), not first names as in the brief's example, because the same item covers Deliver to, Pick up at and dates, where a first word would be wrong. The person page (7a) does the same.
3. "A moved shift flags it too": no record says a shift moved, so the item also appears for a booking still holding its spot whose plan's delivery day is on or after the shift day (spec 9.2 / W12), worded "Rowan's shift is now Saturday, and the sheets are planned for Saturday." A booking in state `moved` reads "Rowan moved off Saturday." Neither wording is given in the brief. Concern: a synced plan delivered on the shift day itself is flagged, as "on or after" says.
4. `linkAgain`'s history line is on `sheet_stack` with the stack as it was and became. Its Undo restores `unlinked_at` and drops the link; a claim write already sent stays on the row.
5. The flush in `/changes` runs for every successful Undo in a synced group, via `flush` from book.ts (it marks pending and drains, catching errors), matching the other synced saves.
6. `sheetlog-kept` items show for 7 days, or until set aside. Nothing else clears them.

## Fix round 1 (commit 767c00e)

1. `queueSheetLog`: a cell whose known value already equals the wanted value (and Circulator equal under `norm`) is skipped before the frozen and on-filled checks, so those skips are reported only when the cell would change. `undoWithSheetLog` and `leaveStack` now see only real refusals.
   - I found and fixed something else while testing this. A finished report's history line holds only `{ id, finished_at }` (Task 9), with no booking_key, and the Undo deletes the report, so the hook could not find its stack. `undoWithSheetLog` now reads the batch's report ids before the Undo (`reportStacks`): report, then booking, then plan, then stack. Those stacks are synced as well.
   - Test "Undo of a finished report on a delivered stack is a plain Undo": the words are "Undone. Blake reported 34 signatures.", no `sheet_log_kept` is set, and the reverse blanks only Signatures reported and Reported on. RED with the old guard order: `expected { ok: true, …(1) } to deeply equal { ok: true, …(1) }` (the KEPT words came back). GREEN after.
2. `leaveStack`: adds "The Sheet log kept Dennis's words." only for a `typed-by-hand` skip. A frozen cell still holds the app's own value, so Clear does not claim it as Dennis's. Test "Clear on a delivered stack keeps the frozen cells and claims no words of Dennis's": the plain words, `queued: false`, and Who delivers and Circulator stay.
3. needs.ts wording: a delivery day equal to the shift day reads "The sheets for Blake's <Day> shift are planned for <Day>." The words "<first>'s shift is now <Day>, and the sheets are planned for <Day2>." are only for a delivery day after the shift day. Test "a delivery day on the shift day is flagged in its own words" covers both.
4. Person page: the "Link again" key in `src/routes/(app)/people/[key]/+page.svelte` is now a POST form to `?/linkagain`. The action links each dropped stack in its own transaction and flushes after each one that queued. The flash is the single line with Undo for one stack, or "Linked N stacks on the Sheet log again." for several. It returns 400 when nothing is left to link, and 403 when the group is not synced. Route test in tests/routes/updates.test.ts: "Link again on the person page links each dropped stack and comes back to the person".
5. `linkAgain` history line: before is `{ unlinked_at: <was> }` and after is `{ unlinked_at: null }`, only the field it set. Test "Link again logs only what it set, so a later link does not block its Undo": after the claim lands and a read, Undo still succeeds and sets `unlinked_at` again.

Tests run, one file at a time:
- tests/sync/sheetLog.test.ts: 61 passed
- tests/routes/updates.test.ts: 19 passed
- tests/app/updates.test.ts and tests/routes/app.test.ts: 216 passed
- tests/app/sheetPlan.test.ts, report.test.ts, petition.test.ts and people.test.ts: 195 passed

`npm run check`: no errors in my files apart from the worktree `$types` errors and the errors that follow from them.
