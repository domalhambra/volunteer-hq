# Task 4b report

Status: DONE_WITH_CONCERNS (one change outside the brief's Files, needed for the link rule; see Concerns 1)
Commit: 51ad0ed Sync: the guarded Sheet log writer, linked before claimed, never appended, never over Dennis

## Built
- `src/lib/server/sync/sheetLog.ts` (new): `SHEET_LOG_WRITES`, `SheetLogHeader`, `SHEET_LOG_ON`, `FREEZES` (values as the brief), `SheetLogSkip`, `queueSheetLog(t, orgId, stackId, cells, { clear })`.
  - Refuses any header outside `SHEET_LOG_WRITES` (type error; runtime throw, message names no value).
  - not synced -> `not-synced`; `unlinked_at` -> `unlinked`; nothing queued.
  - No `sheet_log_id`: link the person's newest `sheet_request` (by `source_row` desc) with `sheet_id` set, no `<key>:back` handoff, held by no other stack; else claim the lowest `sheet_log_open` row held by no stack, only when Circulator and Sheets are both non-blank (`no-circulator` otherwise); none -> `no-open-row`. `sheet_log_id` set with a plain scoped update (untracked, PF10).
  - Per header, in order: its on column known non-blank -> `frozen`; a blank value without `clear` is ignored (a plain call never blanks); with `clear`, blank Circulator/Sheets once any on column is filled -> `on-filled`; known already `same` as the value -> nothing; known non-blank and not `same` as `lastAppValue` -> `typed-by-hand`.
  - Expect: Circulator = stack person's `name` ('' on a claim), the three on columns as known, each written cell as known. `replaceUntried`, else `queueWrite` (tab `Sheet log`, update, record key `stack:<id>`, about "Rowan's stack, 40 sheets").
  - With `clear`: when every Sheet log column but ID is blank as the app knows it (its queued clears counted), `sheet_log_id` is cleared (no `unlinked_at`).
- `src/lib/server/sync/outbox.ts`:
  - `knownCells` exported (the writer reads all on columns and the row in one call).
  - `SHEET_LOG_TAB`, `stackAbout(name, sheets)`, `releaseLink(t, orgId, sheetId, at)` (stack loses `sheet_log_id`, gets `unlinked_at`, untracked), `stacksWaitingForRow(db, orgId)` (synced; not closed, not unlinked, no row; a plan with `assigned_at` and `giver_kind` other than `own`).
  - `drainLeased`: a Sheet log write answered `no-row` is held (not retried) like `duplicate`; `no-row`/`duplicate` on the Sheet log release the link; a claim (Sheet log, Circulator in cells, expect Circulator '') held for any answer or given up releases the link; a non-claim `changed` is held only. Other tabs unchanged (tested).
  - `writeProblems`: kind `no-row-left`, words 'Add Sheet log rows with IDs (no open row left)', one per waiting stack, `recordKey: stack:<id>`, `about` the stack in words, no id (not dismissable; it clears when a row is linked).
  - `parity`: skips a Sheet log row whose last landed app write in the window was a clear (every cell blank), and any Sheet log cell read non-blank and different from the app's.
- `src/lib/workbook/read.ts`: each Sheet log sheet request now carries its row's `sheetId` (one line). See Concerns 1.
- `tests/mirror/store.test.ts`: "no ID column stores null sheet_id everywhere" now leaves out sheet requests (the Sheet log always has its own IDs); new test "a Sheet log row carries its own ID".

## Tests
`tests/sync/sheetLog.test.ts`, 24 tests: every test named in the brief, plus: the headers and FREEZES table; a picked-up row is not linked again; a cell already holding the value is not written again; a plain call never blanks a cell; a failure on another tab is still retried.

RED: `npx vitest run tests/sync/sheetLog.test.ts` -> "Failed to load ... src/lib/server/sync/sheetLog" (no tests ran). After the first implementation, 8 failed (link found no row: `sheet_request.sheet_id` was null for every Sheet log row; see Concerns 1), 16 passed.
GREEN: `npx vitest run tests/sync tests/mirror/store.test.ts` -> sync 115 passed; store 17 passed.
Full: `npm test` -> 75 files, 1438 passed. `npm run check` -> 0 errors, 0 warnings (tests are type checked, so the `@ts-expect-error` on Notes is enforced). `npm run build` -> done.

## Self-review
- Every group-table query through `forOrg`; `org` read by id (no org_id), as `groupOf` does.
- Logs: drain lines carry group, write id, tab and a reason only; a test spies console and finds no name, address or about.
- No em dashes; outbox imports nothing from the Sheet log writer or book.ts (it imports `firstOf` from `app/signupNote.ts`, a pure helper).

## Concerns
1. The brief's link rule needs `sheet_request.sheet_id`, but the reader never set it for Sheet log rows (the ID only lived in `source_key`). I added `sheetId: row.id` to the Sheet log record in `read.ts` (store already maps it) and adjusted one store test whose premise ("no ID column") ignored the Sheet log. Task 4c's `checkStackLinks` also needs this mapping. A copied ID gives two requests with one `sheet_id`; the held-by-other check keeps one stack per ID.
2. "Last app write was a clear" has no column to mark it (no new migration); a clear is recognised as a write whose every cell is blank, which is what a clear that frees the row writes. A mixed write (some blanks, some values) is not a clear for parity.
3. A held `no-row` Sheet log write shows the existing held words "Held: the row changed in the workbook first"; Problems words for a gone row were not in the brief.
4. Circulator is expected as `person.name` exactly, per the brief and spec; a row Dennis typed with different spacing or case is held as changed (spec W5 accepts this cost).
