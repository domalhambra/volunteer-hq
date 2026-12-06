# Whole-branch review: 8d3e79a..584d569 (sheets at sign-up, after-event report, Sheet log writer)

Read-only review of the merged state (584d569). Scope: src, scripts, drizzle 0018, against the spec (2026-12-05 design), CLAUDE.md, the global constraints and the ledger. The four known open findings (12f Got them keys, blank-only report keeps petition-held, readWayBack duplicated, 12i export restating the finished rule) are not repeated.

## What was checked, with no finding

- **Workbook writes.** The only queue points are `queueWrite` (book.ts, pre-existing Shifts writes), `queueOwnRow` (With circulator only, W2) and `queueSheetLog` (only the 14 `SHEET_LOG_WRITES` columns; it throws on anything else). Every update finds its row by hidden ID (`writeRow`), carries `expect` (identity cells, Circulator, the three "on" columns and each written cell as last known), and `writeRow` refuses a formula cell (`isFormula` on a `valueRenderOption=FORMULA` read). Status, ID, Signatures counted/verified and Notes are never in a write. No new row, tab or column. Dennis-typed cells are skipped through `lastAppValue`; frozen columns through `FREEZES`.
- **Scoped helper.** Every new group-table read and write goes through `forOrg`. The only raw statements on group tables are `replaceUntried`'s conditional `t.update(sw)` (outbox.ts:224) and the drain's lease (outbox.ts:416), both with an explicit `eq(sw.org_id, orgId)`, following the pre-existing `dismissWrite` pattern (see Minor M7). `org` reads are by id, as allowed. All five new tables carry `org_id` with an FK.
- **Logs.** New log lines: migrate.mjs (counts, error code or name only), run.ts `sheet log rows taken/not taken: group <id>, <n>`, outbox `write held: group, write id, tab, reason`. No cell value, no `about`, no URL.
- **Import cycles.** Traced every value import in src at 584d569 with a Tarjan pass over the import graph (type-only imports excluded): no cycles. PF21 holds: outbox.ts imports nothing from book.ts or sheetLog.ts; history.ts imports nothing from sync.
- **Migration 0018.** Additive only: five new tables, nullable columns (`change.batch`, `handoff.runner_key`, `org.sync_since`, `sheet_run.taken`, `sheet_run.flag`), NOT NULL columns only with defaults (`change.sheet_log_kept`, `org.drop_spots`, `org.print_own`), one `DROP NOT NULL` (`sheet_run.runner`). The unique indexes are on new, empty tables (the `sheet_stack` one partial). Safe on a live database with rows; old code keeps working against the new schema during the deploy. `scripts/migrate.mjs` runs only for Netlify production (or `MIGRATE=1`), prefers `DATABASE_URL_DIRECT`, never logs the URL; Node 22 has a global WebSocket for the Neon pool.
- **Forms without JavaScript.** Every new `<form>` is `method="POST"` with a real action; no `use:enhance`, no `onclick`/`fetch`. Steps redirect with 303.
- **Interface text.** No em dash and no gendered pronoun in added lines; no hex color outside `tokens.css` in the diff.
- **Mode gates.** `/after` is `changer` (moved only), so `takeReceipt` from `saveAfter` cannot run in synced. `receiveSigned`/`keeperReceived` check `movedGroup`. Volunteer pages go through `fromPersonLink` (`canChange`), so they 404 in mirror. The synced join fallback asks nothing about sheets (S1). The join page drops a matched person's drop-off address (S18).

## Critical

None found.

## Important

### I1. The giver page's default day flags every same-day plan as "still planned" on Updates in synced groups, and pressing "Keep it" on that false item detaches the plan from its stack

- `src/routes/(app)/petition/giver/+page.server.ts:56` sets the default day to `plan.giver_day ?? plan.want_by ?? shift?.date`. For a pickup (`want_by` is null) and for a member handing sheets over at the shift, the prefilled day is the shift day.
- `src/lib/server/sync/sheetLog.ts:898` flags a plan whenever `giver_day >= shiftDate`, so `cancelledOnLog` lists it and `needs.ts` (around line 277) shows "The sheets for Finley's Saturday shift are planned for Saturday. Their stack on the Sheet log ... is still planned." with "Clear the app's cells" and "Keep it". The item stays until the stack closes (the ledger's 12h minor, "late plan item persists past shift").
- **Failure scenario (synced):** the organizer names "Dana (member), Saturday" or "Office front desk, Saturday" for Finley's Saturday shift, the normal case for S16. Updates now shows a Sheet log alarm for every such person. Both keys run `leaveStack` (sheetLog.ts:765), which sets the plan's `stack_id` to null. After that:
  - Finley's report no longer feeds Signatures reported. `stackFacts` reads only the plans on the stack, and `saveReport`/`putWayBack` skip `syncStack` because `plan.stack_id` is null.
  - `assignedRows` drops the stack, so `workbookGivers` stops counting the Who delivers the app wrote (W11 rule). Finley falls back to pipeline stop 2, "no giver".
  - The next `syncStack` on that stack (another booking, an Undo) finds no giver plan and clears every cell the app wrote.
  - `lockedWords` stops seeing the stack's Picked up on.

  So an organizer who presses either key on a false alarm loses the plan's link to the Sheet log.
- The ledger noted this for the final review (12h, "S16 member-at-shift giver_day = shift day may flag late"). The spec line (W12, "on or after the shift day") was written for delivery runs, and S16 makes the same-day handover normal.
- **Fix:** flag only when `giver_day > shiftDate`, or when `giver_day === shiftDate` and the giver is a runner (a delivery). Better still, flag only when the shift date changed after the plan was named. Also drop the item once the shift is past. Add a test that a member/spot giver on the shift day is not listed.

## Minor

### M1. A Sheet log claim that fails leaves the row in `sheet_log_open`, so each later claim on that row before the next read also fails and unlinks its stack
- **Where:** `src/lib/server/sync/outbox.ts:453` (releaseLink on claim failure), `src/lib/server/sync/sheetLog.ts` `openRow`.
- **Scenario:** Dennis types into a pre-stamped open row after a read. The first claim on it is held `changed`, and its stack is unlinked, which is correct. `sheet_log_open` still lists the row until the next read, so the next stack that claims (a `markAssigned`, `syncWaitingStacks`) picks the same lowest row, fails the same way and is unlinked too. Each such stack then needs "Link again", and Updates says "Rowan's stack on the Sheet log changed", which is untrue.
- **Fix:** when a claim fails (any reason), delete that `sheet_id` from `sheet_log_open` in the same update.

### M2. The join page's sheets answer fails for someone re-booking a shift they had cancelled
- **Where:** `src/routes/(public)/join/[slug]/+page.server.ts:175`. The select takes every `source='signup'` booking of the person on the booked shifts, including the old cancelled one (`placeIn` always makes a new `app:<uuid>` booking).
- **Effect:** `saveSheetPlan`'s `bookingsFor` refuses ("not one of the bookings on your list"), and the volunteer sees "Your sheets answer was not saved."
- **Fix:** add `HOLDS_SPOT.includes(b.state)`, as `/v/[token]`'s take does.

### M3. A volunteer can report on a booking whose shift has not happened yet
- **Where:** `src/routes/(public)/v/[token]/report/+page.server.ts` `ownBooking`, and `src/lib/server/app/report.ts:190` `opened`. Neither checks that the shift has ended. `reportDue` only decides what is offered.
- **Effect:** a hand-edited `?booking=` for a future booking accepts "went: no" (attendance no-show) and, in synced, queues With circulator on that future Shifts row.
- **Fix:** in `opened`, refuse a volunteer (`by` starting `volunteer:`) when `zonedInstant(shift.date, shiftEnd(...)) > now`. Organizers may keep entering early.

### M4. Undo of a sheets answer is refused once its stack is linked
- **Where:** `src/lib/server/app/sheetPlan.ts:123`. `insertTracked` for the new `sheet_stack` logs the whole row as `after`, including `sheet_log_id: null` and `closed_at: null`.
- **Effect:** after a giver is named and `syncStack` links or claims a row (system state, PF10), Undo of the answer's batch fails `whyNot` with "It has changed again since". This holds even after the giver line is undone.
- **Fix:** have `whyNot` ignore the PF10 system columns (`sheet_log_id`, `unlinked_at`, `closed_at`) on `sheet_stack`, or log the insert's `after` without them.

### M5. Drop spot names are not checked for duplicates
- **Where:** `src/lib/server/app/settings.ts:293` (`saveSheetSettings`).
- **Effect:** two rows with the same name (any case) resolve to the first in `wayBackRow`, `nameGiver` and `keeperOf`, so the second spot's keeper is never named on the Sheet log.
- **Fix:** refuse duplicates under `trim().toLowerCase()`.

### M6. Reports for a person's other bookings drop out when a plan leaves its stack
- **Where:** `src/lib/server/sync/sheetLog.ts:765` (`leaveStack`). This is the general form of I1: Keep it/Clear on a genuinely cancelled booking is fine.
- **Effect:** a booking that is still held but whose plan left the stack has its report counted nowhere on the Sheet log.
- **Fix:** document this in decisions.md, or make Keep it leave `stack_id` and set a "kept" marker instead.

### M7. Two raw updates on `sheet_write` bypass `forOrg`
- **Where:** `src/lib/server/sync/outbox.ts:224` (`replaceUntried`). The conditional update needs `returning`, which `forOrg.update` does not offer. The filter is correct, but CLAUDE.md says every group-table query goes through the scoped helper.
- **Fix:** add `updateReturning` to `OrgDb` and move these, the drain's take and `dismissWrite` onto it.

### M8. The person page computes `sheetLogDiffers` for the whole group and then filters to one person
- **Where:** `src/routes/(app)/people/[key]/+page.server.ts`, `sheetsPanel`.
- **Effect:** an N+1 over every linked stack (`knownCells`, then `lastAppValue` per header) on each person page view in a synced group. It is correct but slow on Neon as stacks grow.
- **Fix:** pass a person key into `sheetLogDiffers`.

## Ledger deferred minors: fix soon

1. **Task 4b: `stacksWaitingForRow` lists stacks that never tried, or that cannot claim (no count).**
   - **Where:** outbox.ts:333 and `writeProblems`.
   - **Why soon:** a synced stack with a giver but no sheet count never claims (`queueSheetLog` needs Circulator and Sheets together). The count is optional at sign-up and on Answer for. Problems then shows "Add Sheet log rows with IDs (no open row left)" permanently, even when rows exist, and nothing reaches the Sheet log. Dom would add rows that do not help.
   - **Fix:** list only stacks whose last `queueSheetLog` answered `no-open-row`. Give the no-count case its own words ("Type a sheet count for Rowan").
2. **Task 4c: one throw stops `syncWaitingStacks`.**
   - **Where:** sheetLog.ts:532.
   - **Why soon:** one bad stack blocks every waiting stack on every read, and the only trace is `sheet log rows not taken`.
   - **Fix:** wrap each `inGroup` in try/catch and log the stack id.
3. **Task 9: a re-post of "No" leaves the counts in moved.**
   - **Why soon:** a volunteer who corrects "Yes, 30" to "No, I didn't go" keeps `booking.signatures` and `with_circulator` at 30. In moved the tally and the still-out list count signatures that do not exist.
   - **Fix:** clear both on `went: 'no'` when the report set them.
4. **Task 12h: the late plan item persists past the shift.**
   - **Why soon:** together with I1 it makes the Sheet log group of Updates noisy for good.
   - **Fix:** fold it into the I1 fix.
5. **Task 7: `sheetTags` runs `workbookGivers` on every `describeShifts` call.**
   - **Why soon:** in synced groups `workbookGivers` loops `lastAppValue` per open row, and `describeShifts` runs for schedule, places, outbox and report pages. This is the most likely page-latency problem as the Sheet log grows.
   - **Fix:** compute it once per request, or batch `lastAppValue`.
6. **Task 5: a mixed pickup and drop-off overwrites the shared request's address (moved).**
   - **Why soon:** low urgency, since the run keeps the right address. But the waiting list shows a drop spot name as the address.
   - **Fix:** fix it when the waiting list is touched next.
7. **Carry: the `reportEntry` steps are not atomic.**
   - **Why soon:** a refusal mid-way (custody moved between steps) leaves a half-entered report with no history line. It is rare but confusing.
   - **Fix:** one `inGroup` around the steps, or re-check the lock first.

The rest of the deferred minors are wording, tests, file size or duplication and can wait for Task 16. They include Task 1's run words, Task 2's capitalisation, Task 3's email in the taker select (organizer-only), Task 4a's store recompute, Task 8's N+1 reads, Task 12's petition.ts size, and the Task 13 bounds.
