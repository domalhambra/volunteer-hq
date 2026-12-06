### Task 12h: Keeping the Sheet log honest after edits, cancels and Undo (W5, W11, W12)

**Files:**
- Modify: src/lib/server/sync/sheetLog.ts (`undoWithSheetLog`, PF21), `src/lib/server/app/history.ts` (`undo` takes an optional hook run inside its transaction; it imports nothing from `src/lib/server/sync/`, PF21), `src/lib/server/app/needs.ts`, `src/routes/(app)/people/[key]/+page.server.ts` (Link again), `src/routes/(app)/updates/+page.server.ts`, `src/routes/(app)/changes/+page.server.ts` (calls `undoWithSheetLog` in place of `undo`)
- Test: tests/sync/sheetLog.test.ts, `tests/app/updates.test.ts`, `tests/routes/updates.test.ts`

**Interfaces:**
- Produces: `linkAgain(db, orgId, by, stackId)`: clears `unlinked_at` and runs `syncStack` (links or claims as in Task 4b).
- Produces: `clearStackCells(db, orgId, by, bookingKey)` ("Clear the app's cells": `syncStack` with nothing planned for that booking, guarded; the plan leaves the stack) and `keepStack(db, orgId, by, bookingKey)` ("Keep it": the plan leaves the stack, the row stays). Both tracked with Undo.
- Produces: `undo` (Task 1, batch-aware) takes an optional `afterUndo?: (t: Db, lines: ChangeRow[]) => Promise<void>`, run inside its transaction with the lines it reversed; history.ts stays free of sync (PF21).
- Produces: `undoWithSheetLog(db, orgId, changeId, by): Promise<UndoResult>` in sheetLog.ts (PF21), which `/changes` calls: it runs `undo` with a hook that, in a synced group, runs `syncStack` for each stack the undone lines touched (`sheet_plan`, `sheet_stack`, `shift_report`); when any cell is skipped `typed-by-hand`, `frozen` or `on-filled`, the Undo's own line gets `sheet_log_kept` true and the flash reads "Undone. The Sheet log kept Dennis's words." In moved and mirror it is plain `undo`.
- Produces: items `stack-changed:<stack>` ("Rowan's stack on the Sheet log changed. The app stopped writing to it.", "Link again"), `stack-cancelled:<booking>` ("Rowan cancelled Saturday. Their stack on the Sheet log (40 sheets, Alex) is still planned.", "Clear the app's cells" and "Keep it"; a moved shift flags it too), `sheetlog-kept:<line>` ("Undone in the app. The Sheet log kept Dennis's words.", "See it on the workbook"), and `sheetlog-words:<stack>:<header>` ("The Sheet log has other words for Rowan's stack: Who delivers reads Morgan, the app planned Alex.").

- [ ] **Step 1: Write the failing tests**

```ts
test('a stack whose row changed is an item until Link again', …);
test('Link again links or claims and writes again', …);
test('a synced cancel never clears the Sheet log by itself', …); // zero writes after cancel; stack-cancelled item
test('Clear the app\'s cells blanks only the app\'s values', …);
test('Keep it leaves the row and drops the item', …);
test('Undo of naming the giver writes the earlier value or a blank', …); // through undoWithSheetLog, every plan of the batch (PF9, PF21)
test('Undo the guards refuse still reverts the app and says the Sheet log kept Dennis\'s words', …);
test('other words on the Sheet log are an item', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/sync/sheetLog.test.ts tests/app/updates.test.ts tests/routes/updates.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Sheet log upkeep: Link again, a cancel offers to clear, Undo reverses the app's cells"`

