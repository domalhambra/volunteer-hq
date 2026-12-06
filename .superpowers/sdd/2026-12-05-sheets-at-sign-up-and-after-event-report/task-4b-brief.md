### Task 4b: The guarded Sheet log writer (W3 rules, W5, W6, W7)

**Files:**
- Create: src/lib/server/sync/sheetLog.ts, tests/sync/sheetLog.test.ts
- Modify: `src/lib/server/sync/outbox.ts` (`releaseLink` lives here, PF21; the drain releases a Sheet log link; Problems; parity skips)

**Interfaces:**
- Consumes: `knownCell`, `lastAppValue` (both count pending writes, PF1), `replaceUntried` (merges, PF4), `same`, `queueWrite` (Task 4); `sheet_log_open` (Task 4a).
- Produces: `SHEET_LOG_WRITES = ['Circulator', 'Sheets', 'Plan to deliver', 'Who delivers', 'Deliver to', 'Delivered on', 'Due back', 'Who picks up', 'Pick up at', 'Picked up on', 'Signatures reported', 'Reported on', 'Petition Keeper', 'Keeper received on'] as const`, `type SheetLogHeader`, `SHEET_LOG_ON = ['Delivered on', 'Picked up on', 'Keeper received on'] as const`, and `FREEZES: Record<SheetLogHeader, (typeof SHEET_LOG_ON)[number] | null>`: Plan to deliver, Who delivers, Deliver to → Delivered on; Due back, Who picks up, Pick up at, Signatures reported, Reported on → Picked up on; Petition Keeper → Keeper received on; the "on" columns, Circulator and Sheets → null.
- Produces: `queueSheetLog(t: Db, orgId: string, stackId: string, cells: Partial<Record<SheetLogHeader, string>>, opts?: { clear?: boolean }): Promise<{ sheetId: string | null; queued: SheetLogHeader[]; skipped: { header: SheetLogHeader | null; why: 'not-synced' | 'unlinked' | 'no-circulator' | 'no-open-row' | 'typed-by-hand' | 'frozen' | 'on-filled' }[] }>`. In the caller's transaction:
  - not synced → `not-synced`; `unlinked_at` set → `unlinked`, nothing queued;
  - no `sheet_log_id`: link first (the person's newest mirrored `sheet_request` whose `sheet_id` is set, with no `:back` handoff, held by no other stack); else claim the lowest `sheet_log_open` row held by no stack, only when `cells` has Circulator and Sheets (else `no-circulator`); none open → `no-open-row`, nothing queued (W6);
  - per header: its "on" column known non-blank → `frozen`; known non-blank and not `same` as `lastAppValue` → `typed-by-hand`; known already `same` as the value → nothing; with `clear`, Circulator and Sheets are never blanked once any "on" column is filled (`on-filled`), and only cells still holding the app's last value are blanked;
  - every write expects Circulator as the stack person's name (blank on a claim), Delivered on, Picked up on and Keeper received on as known, and each written cell as known; one write per row per change through `replaceUntried`, else `queueWrite` (tab `Sheet log`, record key `stack:<id>`, `about` "Rowan's stack, 40 sheets");
  - setting `sheet_log_id` on a link or a claim is system state, written untracked (PF10);
  - after a clear, a row that holds nothing the app did not write gets its link cleared.
- Produces: `releaseLink(t, orgId, sheetId: string, at: Date): Promise<void>` in `src/lib/server/sync/outbox.ts` (PF21: the drain calls it, and the Sheet log writer imports the outbox, never the reverse): the stack holding that ID loses `sheet_log_id` and gets `unlinked_at`, untracked (PF10).
- Produces: in `drainLeased`, the release rule of W5 (PF2): a Sheet log write answered `no-row` or `duplicate` is held (`no-row` is not retried) and calls `releaseLink`; a claiming write (the one that puts Circulator and Sheets on an open row) that is held or given up, for any answer, calls `releaseLink`; any other Sheet log write answered `changed` is held only, and the next read's `checkStackLinks` (Task 4c) decides whether the link stays. So Dennis typing Delivered on, as G24 asks, never drops a link by itself.
- Produces: `writeProblems` adds kind `no-row-left` with `WRITE_PROBLEM_WORDS['no-row-left'] = 'Add Sheet log rows with IDs (no open row left)'`, one per stack waiting for a row (`stacksWaitingForRow(db, orgId)`: synced, not closed, not unlinked, no `sheet_log_id`, a plan with `assigned_at` set and a giver other than `own`; the same rule as `stackCells`, PF5).
- Produces: parity skips a Sheet log row whose last app write was a clear, and any Sheet log cell whose read value is non-blank and differs from the app's (that cell is an "other words" item, Task 4c).

- [ ] **Step 1: Write the failing tests**

```ts
// a made-up synced workbook whose Sheet log has Morgan's open stack (row 3) and two ID-only rows
test('a new stack links the person\'s open Sheet log row before claiming one', …); // Morgan's stack → sheet_log_id = row 3's ID; no claim
test('with no open stack row, the lowest open row is claimed with Circulator and Sheets together', …);
// cells Circulator 'Rowan Example', Sheets '40', Who delivers 'Alex Sample' → one update, expect Circulator ''
test('a claim without Circulator is refused', …); // skipped no-circulator, sheet_log_id null
test('a second stack never takes a row another stack holds', …);
test('no open row left: nothing is appended and Problems says so', …);
// zero sheet_write with kind 'append'; writeProblems has words 'Add Sheet log rows with IDs (no open row left)'
test('each write expects the person\'s Circulator and the three on columns as last read', …);
test('a cell Dennis typed is never written over', …); // read Who delivers 'Casey Mock' → typed-by-hand, no write
test('planned columns freeze at their on date', …); // Delivered on read → Who delivers 'frozen'; Picked up on → Signatures reported 'frozen'
test('a clear blanks only the app\'s values and never Circulator or Sheets once delivered', …);
test('a clear that leaves the row empty frees it', …); // sheet_log_id null; row is open again after the next read
test('a no-row or duplicate answer releases the link', …); // fake answers 'no-row' → held_at, stack.sheet_log_id null, unlinked_at set (PF2)
test('a claim held or given up for any answer releases the link', …); // fake answers 'changed' to the claim → released
test('a changed answer on a linked row is held and keeps the link', …); // Dennis typed Delivered on; the next write is held; sheet_log_id kept, no stack-changed item (PF2)
test('an unlinked stack claims nothing until linked again', …);
test('a pending untried write for the row is replaced, a taken one is not', …);
test('ID, Status, Signatures counted, Signatures verified and Notes are refused', …); // type error; a runtime call with them throws
test('parity skips a cleared row and a cell Dennis retyped', …);
test('moved and mirror groups queue nothing', …);
test('no cell value is logged', …); // spy console; no made-up name appears
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/sync/sheetLog.test.ts tests/sync/outbox.test.ts` → FAIL.
- [ ] **Step 3: Implement** with `forOrg` on every query.
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Sync: the guarded Sheet log writer, linked before claimed, never appended, never over Dennis"`

