# Task 4c report

Status: DONE_WITH_CONCERNS (small judgment calls listed under Concerns)
Commit: c357b71 Sync: a stack's Sheet log cells from the records, the link check, and the workbook's giver

## Built
`src/lib/server/sync/sheetLog.ts`:
- `StackPlan`, `StackReport`, `StackFacts` types; `stackCells(s)` (pure). Null until a plan has `assigned_at` with a giver other than `own` (PF5, W9). Circulator, Sheets; Plan to deliver (`giver_day`), Who delivers ("Volunteer picks up" for `has = pickup`, with the place in Deliver to: `pickup_at`, else the spot giver; otherwise the giver's display name and `deliver_to`) from the newest assigned plan. Collector cells from the latest report when it names a collector (drop-off at a spot with a keeper: "Volunteer drops off", place, keeper; handover to a member: the member's name), else from the newest plan by collector-set time that names one (drop-off with a keeper or a named collector: "Volunteer drops off", place, keeper; else collector name and place) (PF6, PF30). Due back only from `collect_on`. Signatures reported = sum of reports with a count, not `w2Skipped`, on shifts dated on or after Delivered on; Reported on = latest of those reports' dates.
- `syncStack(t, orgId, stackId)`: reads facts (display names: member by email, person by key, typed name; a drop spot's keeper by member display name, never an email; collector-set time from the `change` lines of the plan; report date in the group's zone; Delivered on from `knownCell`, serial or ISO), `stackCells`, then `queueSheetLog`; every non-"on" header with an app last value not in the planned cells is sent blank with `clear` (W11). Null when nothing to do.
- `syncWaitingStacks(db, orgId)`: `syncStack` for each `stacksWaitingForRow`, one `inGroup` each; answers how many took a row.
- `sheetLogRowsInFlight(t, orgId, since)` (the `reapplyPending` rule) and `checkStackLinks(t, orgId, at)`: linked open stacks; skips rows in flight (PF3); releases when no read Sheet log row with that ID belongs to the person (person key and Circulator equal under `norm`); closes (untracked) when the row has Picked up on (PF8). Returns the released stack ids.
- `workbookGivers` (booking key -> Who delivers on the person's open row, else `booking.deliverer`; a Who delivers equal to the app's last value on a row whose stack has no giver-naming plan is left out, W11), `workbookCollectors` (person key -> Who picks up on the open row). Open row: the open linked stack's row, else newest with no Picked up on and no Keeper received on.
- `sheetLogDiffers(db, orgId)`: per linked stack, each planned header (not Circulator, not the "on" columns) whose known cell is non-blank and not `same` as the app's last value; dates shown as ISO.
- Rulings from 4b's review: (a) every write expects Circulator as the row's known Circulator when it names the person under `norm`, else the name; a Circulator equal under `norm` is not rewritten; the link check uses `norm`. (b) `linkable` also skips a row with Keeper received on. (c) a claim is refused (`no-circulator`) unless Circulator names the person under `norm`. (d) `clear` on a stack with no `sheet_log_id` returns `{ sheetId: null, queued: [], skipped: [] }`.
`src/lib/server/sync/outbox.ts`: (e) `HELD_NO_ROW_WORDS = 'Held: the row is gone from the Sheet log'`, used by `writeProblems` for a held Sheet log write whose last error is `no-row`.
`src/lib/server/mirror/store.ts`: `sheet_log_open` leaves out rows in flight; `checkStackLinks` after `reapplyPending` for a synced group.
`src/lib/server/mirror/run.ts`: `syncWaitingStacks` in `afterSyncedRead` (logs a count only; a failure never fails the read).

## Tests
`tests/sync/sheetLog.test.ts`, 23 new tests (47 in the file): every test named in the brief, plus: a drop spot's keeper by display name, never an email; a stack with no giver named takes no row; one test per ruling a to e (a: "rowan example" links, the write lands, the read keeps the link).

RED: `npx vitest run tests/sync/sheetLog.test.ts` -> 23 failed | 24 passed (the new exports did not exist; e.g. "× stack cells are written in the workbook's own words", "× a claim racing a read keeps its link", "× a Sheet log write held for a gone row has its own words").
GREEN: `npx vitest run tests/sync tests/mirror` -> 9 files, 181 passed.
Full: `npm test` -> 75 files, 1461 passed. `npm run check` -> 0 errors, 0 warnings. `npm run build` -> done.

## Self-review
- All group-table queries via `forOrg`; `org` read by id. Link, claim, close and release are untracked system state (PF10).
- Logs: one count line in `afterSyncedRead`; no value, name or about.
- No em dashes; no new migration; outbox still imports nothing from the writer or book.ts. The writer now imports `inGroup` from `app/history.ts` (history imports nothing from sync, PF21 holds).

## Concerns
1. The brief names `tests/mirror/run.test.ts`; the read-path tests (link check, race, close, waiting stack) live in `tests/sync/sheetLog.test.ts`, which already has the Sheet log workbook and fake Sheets. They drive `runRead`, so `store` and `afterSyncedRead` are covered end to end.
2. `memberName` is copied as a one-line `teamName` in the writer, because `app/settings.ts` imports `book.ts`, which Task 5 will make import the writer (a cycle, PF21).
3. Signatures reported sums `shift_report.signatures`, as the brief says; `count_final` (G13) is not used. If the organizer's chosen count should win, swap in `count_final ?? signatures` in `stackFacts`.
4. Readings I chose: Plan to deliver is `giver_day`; a report with a handover writes no Pick up at; "latest report" is by report date then shift date; Reported on is the latest of the counted reports; a plan drop-off with no keeper and no collector writes no collector cells (nothing until a collector is named).
5. Pre-existing (4b): `holdsNothingElse`'s comment says ID and Status are left out, but only ID is; a Status formula that shows words on an emptied row would keep the link after a full clear. Not changed here.
