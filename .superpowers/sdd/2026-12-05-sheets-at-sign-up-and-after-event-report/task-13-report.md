# Task 13 report: Which stop a person is at (pure)

Status: DONE_WITH_CONCERNS

Worktree: /home/user/volunteer-hq/.claude/worktrees/agent-a3f8a038192f2ced2
Branch: claude/task-13-pipeline, cut from claude/pipeline-priority-order at 8e1802c.
Commits: a6eb01f (the task), abc9363 (review fixes).

(This file sits at the worktree root because worktree isolation refused writes to the shared workspace. It is not committed.)

## What I built

`src/lib/schedule/pipeline.ts` is pure. It imports only types from the schema and `mode`, plus custody, dates and sheets.

- `STOPS`: the seven stops, word for word from the brief. `stopsFor(petitionOn)` returns `STOPS`, or with the petition off five stops numbered by position (S8): Volunteer signed up, Volunteer assigned (Check in), Volunteer committed, After action report (Their report), Report in (Book them again).
- Types: `LineRun`, `LinePlan`, `LineReport`, `LineBooking`, `PersonLine`, `StopResult`. The caller (Task 13a) resolves `report.spotTaker`, `report.toMember`, `report.wayBackAt`, `booking.workbookGiver` (after W11) and `booking.receiptAt`.
- `stopOf(p, today, now)` applies the rules of 10.2:
  - Rule 1: signatures not back come first, with no day limit. The person is at 5 until the report is in and the way back names a collector with a time; then 6. A runner's Done keeps them at 6 "With Alex". A shift kept for later follows the later shift's report.
  - Rule 2: the next shift ahead, pencilled included, gives 2, 3 or 4. A member's handover at the shift goes from 3 to 5.
  - Rule 3: stop 7 is held for `STOP7_DAYS`. A person with only cancelled bookings, never booked, or New with no contact is at 1.
  - Rule 4: off the line.
  - The late rules come from `LATE`, including `deliveredLateDays` for stop 3 (PF28).
- `timeAtStop(stop, booking, run)` gives the time at each stop, per 10.2.

## Tests

- RED: the module was missing. GREEN: 22 passed.
- `tests/schedule/`: 157 passed.
- `npm run check`: 288 errors, none in my files. They are all routes that cannot find `./$types`, which comes from the worktree setup.

## Concerns

1. No "next" text is given for the petition-off stop "Volunteer committed". I used "They're going to the shift; we need their after-shift report".
2. I chose several tag and late words that the spec does not fix: stop 3's three tags, stop 4 "Has sheets", stop 7 "Signatures back", the petition-off tags, and the late strings.
3. A no-show, or With circulator 0, counts as nothing to bring. A member giver hands over at the shift. With the petition off, a shift with no report holds the person at "After action report" with no day limit.
4. Task 13a must fill `receiptAt` for a Retriever with no date. Without it, stop 7's 30 days count from the shift end.

## Fix report (review round 1)

What changed (`src/lib/schedule/pipeline.ts`, `tests/schedule/pipeline.test.ts`):

1. Matching runs to shifts is now bounded.
   - `deliveryFor` takes only delivery runs dated after the person's previous held shift and on or before this shift. An earlier shift's run, done or not, no longer names a giver for a later shift. This also fixes `alsoNeedsSheets`, which uses the same check.
   - `pickupFor` takes only pickup runs dated on or after this shift and before the next held shift. A later shift's pickup is no longer an earlier shift's way back or receipt.
   - Both now take the `PersonLine`.
2. Stop 5's "no time" and "nobody to collect" late rule (1 day after the report) now applies in every mode, mirror included (10.1). In mirror the shift's end stands in for the report time. Only the no-report rule stays limited to synced and moved.
3. The tautological count check in 'each person is at exactly one stop' is gone. In its place, each result must be a stop number in `STOPS` or null.

New tests:
- "an earlier shift's delivery run names no giver for a later shift". It covers the reviewer's scenario: an Oct 1 shift with signatures back, a done Sep 29 delivery run, a Dec 20 booking, today Dec 10, which must give stop 2 and not late. It also checks the fold case, and that a run between the two shifts is the later shift's (stop 3).
- "a later shift's pickup run is not an earlier shift's way back": the earlier shift stays at 5; with its own pickup run the person is at 6.
- "mirror: no collector a day after With circulator is filled is late".

RED: `npx vitest run tests/schedule/pipeline.test.ts` gave 3 failed, 22 passed:
- expected { stop: 3, … } to match { stop: 2, late: null }
- expected 6 to be 5
- the mirror late was null

GREEN: the same command gives 25 passed. `npx vitest run tests/schedule/` gives 12 files, 160 passed. `npm run check` still has the same 288 route `./$types` errors as before and none in pipeline or schedule.
