# Task 9 report: Saving a report

Worktree: /home/user/volunteer-hq/.claude/worktrees/agent-a7f008a8f823839d4
Branch: worktree-agent-a7f008a8f823839d4 (reset to BASE 3b98e25 first)
Commit: f23fe29 Reports: went, the counts and the place, saved step by step
(This report sits at the worktree root and is not committed. The shared folder refused the write.)

## What was built

`src/lib/server/app/report.ts` (new):
- `saveReport(db, orgId, by, bookingKey, step, values, opts?)`, steps `went | count | none | place | places`. Untracked updates of `shift_report` and the booking inside `inGroup`, no history line per step (PF10).
  - `went` makes the row (`started_at`, `answered_by`) and sets `booking.attendance` (no-show, or showed; an organizer's `late` stands).
  - `count` / `none` (0 and 0) save `signatures` and `sheets` (R3), whole numbers only ("Type a number of signatures." / "Type a number of sheets."). Moved: `booking.signatures` and `with_circulator`. Synced: kept on the report (R7), `queueOwnRow` (W2), `w2_skipped` true on a `typed-by-hand` or `retrieved` skip (W10, PF7), then `syncStack` on the booking's plan stack, then `flush` after commit.
  - `place` with nothing is "Skip this" and saves nothing. `places` saves the thank-you suggestion.
  - After every step: `finishIfDone`, then the answer is `reportNext(..., after)` with the step just posted (PF16; `none` maps to `count`, `places` to none).
  - Refused in mirror ("Change it in the workbook.") and once `reportLocked` (R6).
- `finishIfDone(t, orgId, by, bookingKey, after?, now?)`, exported for 9a. On `thanks` and not yet finished: sets `finished_at`, `booking.after_done` (R2), one `logChange` line on `shift_report` (before null, after the finished row, by the caller's `by`), "Finley reported 34 signatures from Sample Farmers Market.". In moved only (PF8 places this close under moved; synced closes on a read of Picked up on), closes the plan's stack when nothing is to come back.
- `reportDue(db, group, personKey, now)`: HOLDS_SPOT bookings whose shift ended within `LATE.reportOfferDays`, no finished report, oldest first, with `PublicShift` and `started`.
- `holdsSheets(db, orgId, personKey)`: ledger sheets out (rows where the person is the runner are left out, C3/PF11) or a plan on an open stack with `have`/`print` or a named giver.

`src/lib/server/app/petition.ts`: `petitionState` reads `signaturesOf(booking, report)` for `collected`, the per-shift average and by place (R7).

Controller ruling: `queueOwnRow` returns `{ queued: [], skipped: [{ header, why: 'cleared' }] }` for a booking in a cleared state. `CLEARED` moved from `book.ts` to `src/lib/server/db/schema.ts` beside `HOLDS_SPOT` (a leaf); `book.ts` imports it from there. No new cycle: grep shows nothing imports `app/report`, and outbox imports only schema for it.

## Tests (focused, as instructed for a worktree lane)

- `npx vitest run tests/app/petition.test.ts tests/app/report.test.ts` → 2 files, 76 passed.
- `npx vitest run tests/app/outbox.test.ts tests/sync/outbox.test.ts tests/app/book-synced.test.ts` → 3 files, 86 passed.
- `npm run check`: 288 errors, all `Cannot find module './$types'` and the implicit-any errors that follow from it in `src/routes/**` (worktree setup; `svelte-kit sync` does not fix it here). None in any file this task touched.
- Not run: full `npm test`, `npm run build` (controller runs them after merging).

## TDD evidence

- Outbox, RED: `npx vitest run tests/sync/outbox.test.ts -t "cleared"` → 1 failed: received `{ queued: ["With circulator"], skipped: [] }`. GREEN after the change: outbox.test.ts 40 passed.
- Report, RED: `npx vitest run tests/app/report.test.ts` with report.ts absent → suite fails to import `../../src/lib/server/app/report`.
- R7, RED: `-t "Petition figures"` → `expected 20 to be 54`; petition.test.ts `-t "R7"` → `expected 20 to be 54`. GREEN after the petition.ts change (76 passed).
- Along the way: the synced read test first failed with `with_circulator: null` after the read (the outbox keeps the app's copy of the row, which had no count). Fix: in synced, the app's copy of With circulator is set with the count, and put back when the write is skipped (Dennis's 30 stays 30). This matches spec 6.3's "(and with_circulator)".

## Files changed

- src/lib/server/app/report.ts (new)
- tests/app/report.test.ts (new, 19 tests)
- src/lib/server/app/petition.ts
- tests/app/petition.test.ts (one test)
- src/lib/server/sync/outbox.ts (`cleared` skip)
- tests/sync/outbox.test.ts (one test)
- src/lib/server/db/schema.ts (`CLEARED`)
- src/lib/server/app/book.ts (imports `CLEARED`)

## Self-review and concerns

1. Lock words: the brief's "Picked up on Sunday. Thank you." needs a day. The day comes from Picked up on, Keeper received on, a receipt handoff or a done pickup run. A Retriever, In field hands or Validated alone has no date, so the words are "Picked up. Thank you." The test checks both.
2. Moved keeper receipt for R6: no `keeperReceived` exists yet (Task 12), so a moved receipt is a `back` handoff for the person dated on or after the shift; a done run is a pickup run with `done_at` on or after the shift day.
3. `nothingToBring` for closing a stack: `return_how === 'none'`, or no way back with nothing held and (went no or a count of 0). The pipeline's S13 version ignores sheets held. Here a person holding blank sheets keeps the stack open, since those sheets go to the next shift or come back.
4. History words for other cases: "Finley reported not going to <place>." and "Finley reported on <place>." when there is no count (petition off). The brief names only the count form.
5. Signatures differ slightly from the brief. `saveReport` takes an optional `opts { now, writer }` as its last argument, like `saveSheetPlan`. `finishIfDone` takes `after` optional (the `places` step has no `after`; passing `thanks` would make `reportNext` ask for the place again) and an optional `now`.
6. The finished line's Undo removes the report only. `after_done`, attendance and counts stay (PF10), and a stack closed by the finish stays closed.
7. In a test, "a resumed report does not ask it again" is shown with the petition off: Skip this finishes the report and the resume reads `thanks`. With the petition on, the next step after Skip this is `back`, but a resume from the record alone (`reportNext` without `after`) still asks for the place until a way back is set. That is PF16's rule as written.

## Fix round 1 (commit 30d0df1)

1. Undo (PF10): the finished line's `after` is now `{ id, finished_at }` only, so `places` or a re-posted step after the finish does not block Undo. The test "Undo of a finished report..." now posts `places` after the finish and then undoes. The history-line test expects `after` to equal `{ id, finished_at }`.
2. Stack close (PF8, S13): I removed report.ts's own `nothingToBring`. `nothingToBring` is now a pure export in `src/lib/schedule/custody.ts` (no-show, With circulator 0, went no, signatures 0, way back none). `pipeline.ts` calls it through its LineBooking wrapper, with the same behavior. `finishIfDone` closes the plan's stack on it in moved and synced, with no holds-sheets condition. New tests: "a got-none report closes the stack" (moved), and "synced: no Status is written for a no-show, and the stack closes". In the synced test, Casey's handoffs are deleted and the plan's giver is cleared first. Otherwise Casey holds sheets, `reportNext` asks the blank step, and the report does not finish in this task.
3. `saveReport` refuses a booking that holds no spot ("That shift is not one of the bookings on your list."). It refuses a `volunteer:<key>` caller whose key is not the booking's person ("That shift is not yours."). An organizer `by` may enter anyone's report. New test covers all three.
4. Synced W2: any skip other than `not-synced` (including `cleared` and `no-row-id`) sets `w2_skipped` true. New test: a booking with no row ID → `w2_skipped` true. A `cleared` booking is already refused by item 3, so it cannot reach this point through `saveReport`.
5. Renamed the test to "synced: after a read the Petition figures still count Casey's 34".

Tests (focused): report + petition, 79 passed. sync/outbox + app/outbox, 46 passed. schedule/pipeline, 25 passed. `npm run check`: still 288 errors, all `./$types` and implicit-any errors in `src/routes/**` from the worktree setup. None in `src/lib` or `tests`.
