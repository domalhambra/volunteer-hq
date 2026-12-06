# Task 4 report

Status: DONE_WITH_CONCERNS (two small changes beyond the brief's letter, both needed for its own tests or W7; see Concerns)
Commit: a2fc340 Outbox: compare, expect and replace as the app last knew the cell; With circulator on a booking's own row

## Built
- `src/lib/server/sync/sheets.ts`: `same(cell, written)` exported, the one rule; `holds` calls it. The old misplaced `asTyped` doc comment now sits on `asTyped`.
- `src/lib/server/sync/shiftCells.ts`: `rowIdOf(b: Pick<Booking,'sheet_id'|'source_key'>)` moved here unchanged (PF21). `book.ts` imports it; outbox imports it; outbox imports nothing from book.ts.
- `src/lib/server/sync/outbox.ts`:
  - imports and re-exports `same` (private copy removed).
  - `knownCells` (the old body of `identityOf`, generalized to any headers); `identityOf` calls it with `IDENTITY` unchanged. `knownCell` = last good read's cell, then non-held, non-given-up writes since that read began (landed or pending), oldest first; '' when unknown (PF1).
  - `lastAppValue`: newest landed or pending write for the cell, excluding held, given-up and writes created before `org.sync_since`; null when none.
  - `replaceUntried`: newest pending write for the row; must be `kind = 'update'`; one conditional `update ... where pending and next_try_at is null and tries = 0 returning id`. Merges per PF4: cells old+new (new wins); expect = old expect plus new expect for headers the old write neither writes nor expects. Also refreshes `record` (the app's copy of the booking) so `reapplyPending` does not put back a stale count.
  - `queueWrite` takes optional `about` (overrides the computed booking about; never logged).
  - `queueOwnRow(t, orgId, bookingKey, { 'With circulator' })`: not-synced / no-row-id / retrieved (booking's retriever filled, or in_field_hands or validated non-null, same rule as custody.ts `receipt`) / typed-by-hand (knownCell non-blank and not `same` as lastAppValue) / else replaceUntried or a Shifts update expecting the known value.
- `tests/helpers/syncedWorkbook.ts`: the synced made-up workbook and its formula fake, moved out of `tests/app/book-synced.test.ts` (which now imports them) so outbox tests can share it.

## Concerns (decisions to check)
1. `same` also treats the *text* of a number as a date serial when the written value is an ISO date (`same('46366','2026-12-10')` is true). Needed because `knownCell` returns a string (brief's signature), so the W7 date test (`same(knownCell, lastAppValue)`) would otherwise fail and Task 4b's Plan to deliver would read as typed by hand. Effect on the writer (`holds`): a FORMULA-read text cell of digits now matches an ISO date; negligible.
2. The drain's take now uses `.returning({ id, cells, expect })` and sends those cells, not the ones from its earlier list. Without it, a write replaced between the drain's list and its take went out with the old cells while being recorded with the new ones (W7's exact failure). Order, lease and writer unchanged. Test "a write replaced after a drain listed it goes out with its new cells" fails without this (got 34, expected 36).
3. Touched `tests/app/book-synced.test.ts` (fixture moved to helper; no test changed).

## Tests
New in tests/sync/outbox.test.ts (describe "With circulator on the booking's own row", 19 tests): all 14 from the brief plus: a replace refreshes the app's copy of the booking; replaced-after-list drain race; queueWrite keeps `about`; a booking with no row ID; no cell value or about logged. New in tests/sync/sheets.test.ts: `same` rule cases.

RED: `npx vitest run tests/sync/outbox.test.ts` -> 19 failed | 20 passed (TypeError: queueOwnRow is not a function, etc.). `npx vitest run tests/sync/sheets.test.ts` -> 1 failed | 29 passed (same not exported).
GREEN: `npx vitest run tests/sync/outbox.test.ts tests/sync/sheets.test.ts` -> 69 passed.
Full: `npm test` -> 74 files, 1409 passed, exit 0. `npm run check` -> 0 errors 0 warnings. `npm run build` -> done.

## Self-review
No em dashes added; no cell values or `about` logged (tested); every group-table query through `forOrg` except the conditional update, which follows the drain's existing pattern (`eq(sw.org_id, orgId)` with `.returning`). `IDENTITY` and the drain order untouched. Decisions for PF1/PF4 are left to Task 16 as the plan says.
