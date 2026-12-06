# Task 8 report: Who has sheets starts with sheets to arrange; the delivery gate; Updates

Status: DONE_WITH_CONCERNS
Worktree: /home/user/volunteer-hq/.claude/worktrees/agent-a2bf49dedc512c1a8
Branch: worktree-agent-a2bf49dedc512c1a8 (reset onto BASE 78e38d8)
Commit: d85e119 Who has sheets starts with sheets to arrange; no delivery without Lea's record
(The shared sdd folder refused the write, so this report sits at the worktree root and is not committed.)

## What was built

- `petitionState(...).toArrange` (src/lib/server/app/petition.ts): the bookings that hold a spot (pencilled included, S17) on a shift that has not started, dated today to today + `LATE.arrangeDays` (inclusive, the same "within N" reading as `sheetTag`'s 3-day rule), whose sheets are not assigned by `sheetsAssigned`. Soonest first. Each row is `{ bookingKey, personKey, name, shift ("Tuesday at Example Market"), at, has, sheets, openRun, tag, returnLine, gaps, late, wrote }`. `late` is within `LATE.sheetsSoonDays`. `gaps` is `sheetsGaps` for a drop-off only. `wrote` is set in synced: "Robin Example, Dec 1", the Circulator and day of the app's newest write for the stack (G24). One `shiftsBetween` read now covers the week and the window.
- The workbook giver counts only where the group still reads the workbook (`keepsReading`, S14). Without this, Blake's fixture "Volunteer picks up" marked people as assigned in a moved group.
- The `planRun` gate (S2): a delivery returns `{ ok: false, why: 'Not yet: Robin has no address on file. Add it, or ask Robin.' }` and names the first gap. The count comes from the run, then the open run, then the waiting request, then the plan. The address comes from the run, the open run, the request, the plan, then People. Success now returns `{ ok: true, id, words, change }`, and not-found still returns null. Pickups are never gated, and neither is `logHandoff`. The plan form shows the refusal with a 400.
- New exports in petition.ts: `notYet`, `arrangeKey`, `answerFor`, `arrangeNeeds`, `gaveWithGap`.
- Updates: `NeedKind` gains `'sheets'`. `ARRANGE_HEADING = 'Sheets to arrange (next 7 days)'` lives in src/lib/schedule/needs.ts, and both pages use it. `NeedItem.late` turns the words red. The heading comes after "Answers to record" and is counted.
  - `sheets-none:<booking>`: "Robin has no sheets assigned for Monday at Example Market." Unanswered: keys "Ask Robin about sheets" (`/messages?only=sheets:<booking>&from=...`) and "Answer for Robin" (`/people/<key>/sheets?booking=&from=`).
  - `sheets-unlogged:<person>` (has = have, once per person): "Avery says they have about 20 sheets. None are on the record." Keys "Yes, Avery has 20" (a post to `/petition/giver?/own`) and "See Avery's details".
  - G20: `petition-deliver` is dropped for a person with a booking that holds a spot on a shift today or later. In synced, a waiting request with Who delivers filled, or Plan to deliver known from the last read (`knownCell`), counts as planned.
- Who has sheets: the "Sheets to arrange (next 7 days) · n" section sits above the holders (petition on). Each row has the name, the shift (red within 3 days), the tag, the return line or amber "No return plan yet", any gaps in red, and one key. In synced it also shows "The app wrote this on the Sheet log: ..." and "When the sheets reach Robin, type Delivered on on Robin's Sheet log row." Mirror shows no keys and "Change it in the workbook." The NeedsCard on this page now holds only `petition` items. The planned deliveries list shows amber "No return plan yet".
- Keys by mode:
  - moved drop-off: "Plan the drop-off", linking to `/petition/plan?fill=<runId>` when an open run exists (never `run=`), else `?kind=delivery&person=`.
  - moved pickup: "Choose who hands Jules the sheets".
  - synced: "Sheets are assigned" and "Sheets are ready for Jules", both to the giver page.
  - have and print: "Yes, Avery has 20" and "Yes, Quinn prints their own" (`confirmOwn`). With no count, the key falls back to "Answer for".
- New `/petition/giver?booking=&from=` (guarded by `answerer`). It offers runners (synced only), drop spots, members and a day, posts to `markAssigned`, and redirects to `safeBack(from, '/petition/sheets')`. Its `own` action posts to `confirmOwn`; a refusal is flashed and goes back.
- Person page: a red "Gave sheets with no address on file" (or "... no phone or email on file") when sheets are out and the record lacks it.

## Tests (focused, plus check; the full suite was not run, per the lane rule)

- tests/app/petition.test.ts: 8 new tests. Three existing `planRun` call sites now narrow on `ok`.
- tests/routes/app.test.ts: 5 new tests. They cover: the window named alike; mirror shows no keys; synced shows "app wrote" and "Sheets are assigned"; the synced giver page with a drop spot, `from`, `//evil` and mirror 403; moved `fill=`.
- tests/schedule/needs.test.ts: 2 new tests and 2 new assertions: `needKind` for `sheets-`, sheets items never fold, the heading constant.
- tests/components/petition.test.ts: the page fixture gains `arrange`, `arrangeHeading` and `synced`.

RED: `npx vitest run tests/app/petition.test.ts tests/schedule/needs.test.ts tests/routes/app.test.ts -t "sheets to arrange|window is named|kind comes from"` against BASE src. Result: "Cannot find module .../petition/giver/+page.server" (both route test files), needs.test "expected 'fallback' to be 'sheets'" and "expected undefined to be 'Sheets to arrange (next 7 days)'".

GREEN:
- Ten files were run together: components/petition, app/updates, app/petition, app/sheetPlan, schedule/needs, routes/petitionStages, routes/join, routes/personLinks, routes/updates and routes/app.
- The only failures were timeouts in sheetPlan and personLinks (10 to 12 s under a shared CPU) plus the components fixture, which was then fixed.
- Re-run alone, sheetPlan and personLinks pass (88/88), and components passes (32/32).

`npm run check`: 0 errors in the files I touched. The remaining 301 are `./$types` errors and their knock-ons from worktree setup, all in untouched files.

Import direction: petition.ts now imports `sync/sheetLog` and `sync/outbox`. Neither of those, nor anything they import, imports petition, sheetPlan or app/needs. Checked with grep.

## Concerns, and judgments for review

1. Updates `sheets-none` keys: the spec's "Ask Robin about sheets · Answer for Robin" is used for an unanswered row. For an answered row the first key is the row's own key (Plan the drop-off, Sheets are assigned, ...), then "Answer for". Otherwise G20 would drop the moved "Plan a delivery" key.
2. "Ask Robin about sheets" and "Answer for Robin" link to routes that Task 11 and Task 7a build. Until those land, both links 404.
3. "Yes, Avery has 20" posts to the giver page's `own` action. Task 7a plans `confirm-own` on the person page, so the controller may want to keep one of them.
4. The person page gap line is a minimal stand-in for Task 7a's panel. It can conflict in `people/[key]/+page.svelte` and `+page.server.ts`.
5. "The app wrote this on the Sheet log" only shows on a row in `toArrange` (not assigned). A synced stack is written only once a giver is named (PF5), so in practice this shows after a giver was cleared. The test sets up that state directly. Task 12f's sections will want the same line.
6. Window: today to today + 7 inclusive. A shift that already started today is left out.
7. Outside this task, src/lib/server/app/schedule.ts `sheetTags` still counts `workbookGivers` in a moved group, so a tag could say assigned where Sheets to arrange does not.
8. `src/lib/server/app/needs.ts` needed no change: `needsFor` passes the new items through.

## Fix round 1

Commit 17fea2f on worktree-agent-a2bf49dedc512c1a8.

1. G20: `petitionNeedsFrom` skips petition-runner for anyone with a Sheets to arrange row. Test: a moved drop-off with an open run gives only `sheets-none:<booking>`.
2. 5.4: `confirmOwn` takes `count: number | null`. A given count must be a whole number of 1 or more; null passes only when every plan is `print`. "Yes, X prints their own" posts with `count=''`. Actions pass through `distinct` (one per label). Tests: print with no count offers `['Yes, Robin prints their own', 'Answer for Robin']`, the own post redirects 303 and writes no handoff; a `have` plan still refuses null and 0.
3. New pure leaf `src/lib/schedule/bookingSheets.ts` (imports custody, sheets, schema types only), used by `schedule.ts` sheetTags and `petition.ts` arrangeRows. Workbook giver gated on `keepsReading` on both sides; address = deliver_to if filled, else home with unit; any open run with a runner is planned; delivered = sheets out or a delivery done at or after `answered_at`. Tests: `tests/schedule/bookingSheets.test.ts` (4), and a DB test where `describeShiftByKey` tags equal Sheets to arrange tags for the same bookings (empty deliver_to; Blake's workbook giver in a moved group).
4. Giver page: a pickup gets no runners (load), and a runner post for a pickup is refused with "Choose a drop spot or a member." Test in synced mode; a drop-off still offers the runner.
5. `noReturnRuns`: an open delivery serves the person's first shift on or after its date (else their next); amber reads only that booking's plan. Test: a missing way back on the other booking does not flag it.
6. `firstName` exported from petition.ts, used by the sheets and giver pages.

Also: the two Task 8 describes in tests/app/petition.test.ts now hold the clock at NOW (fake Date), because the routes read `new Date()`.

Commands and results (run one file at a time):
- petition 70/70, bookingSheets 4/4, needs 18/18, sheets 19/19, custody 16/16, sheetPlan 36/36, app/schedule 13/13, components/petition 32/32, routes/app 180/180, personLinks 52/52, routes/updates 15/15, app/updates 19/19, messages 10/10, pipeline 25/25, sync/sheetLog 49/49.
- `npm run check`: 0 errors in my files once the worktree's `./$types` errors (implicit any, unknown) are set aside.

## Rebase and live-run rule

Rebased onto 86c0d02 (46880ac, 1540e1a). In petition.ts both sides' reads are kept (shift_report and sheet_plan), along with `openRun` for runs and late, `isRunId`, and `!openRun(open)` beside the delivery gate in planRun. Then commit 6e98c63 applies the live-run rule:
- bookingSheets filters with `isLiveRun`, and `BookingSheetsRun` carries `flag`.
- In petition.ts these use `openRun`: arrangeRows' fill link, noReturnRuns, finishRun and cancelRun.
- In sheetPlan.ts the two open-delivery reads (~185, ~245) add `isLiveRun`.
- Already live or not applicable: the waiting run (already `openRun`), planRun's open run feeding deliveryGap (already `openRun`), and schedule.ts sheetTags (goes through bookingSheets). outbox.ts has no sheet_run read. report.ts ~90 looks for a done pickup, not an open run, so it is left as is; report.ts ~403 already requires a null flag.
- Tests: a cancelled or a replaced run cannot be finished or cancelled and is not listed (petition); bookingSheets ignores off-plan runs.
- Focused runs, one file at a time, all pass: petition 73, bookingSheets 5, app/schedule 13, sheetPlan 36, report 34, pipeline 25, routes/app 187, personLinks 69, routes/updates 15, app/updates 20, sync/outbox 40, components/petition 32, needs 18.
- `npm run check`: 0 errors in my files once the worktree's `./$types` errors are set aside.
