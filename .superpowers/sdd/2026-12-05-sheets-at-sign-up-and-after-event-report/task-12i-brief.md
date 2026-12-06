### Task 12i: Mode changes and the export (5.7, W13)

**Files:**
- Modify: `src/lib/server/app/settings.ts` (`turnOnSync` sets `sync_since`; `turnOffSync` keeps links; `moveOver` folds requests into stacks), `src/lib/server/app/exportBook.ts` (calls `stackCells`, PF28), the plan and report screens (read only in mirror)
- Test: `tests/app/mode.test.ts`, `tests/routes/app.test.ts`

**Interfaces:**
- Produces: sync off: plans and reports stay, shown read only; stack links kept and unused; held and given-up writes stay on Problems.
- Produces: `moveOver` makes a `sheet_stack` for each undelivered `sheetlog:` request (person, sheets, `sheet_log_id` its ID) so `saveSheetPlan` makes no second `app:plan` request.
- Produces: turning sync on again sets `org.sync_since`, so earlier `sheet_write` values no longer count as the app's (`lastAppValue`, Task 4).
- Produces: `exportWorkbook` writes each stack and run into the Sheet log sheet's Plan to deliver, Who delivers, Deliver to, Who picks up, Pick up at, Signatures reported and Reported on, taking the cells from `stackCells` (Task 4c, PF28), so W8's words live in one function; Plan to deliver is no longer blank.

- [ ] **Step 1: Write the failing tests**

```ts
test('sync off keeps plans and reports, read only, and writes nothing', …);
test('the move folds an undelivered Sheet log request into the person\'s stack', …);
test('turning sync on again: a cell the app wrote before is not the app\'s', …); // typed-by-hand until a new write lands
test('the export writes each stack\'s planned and reported cells', …); // Plan to deliver '2026-12-10', Who delivers 'Volunteer picks up'
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/mode.test.ts tests/routes/app.test.ts -t "sync off|the move folds|sync on again|export"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Mode changes keep every record; the export writes stacks and runs"`

---

## Phase D: The Pipeline

