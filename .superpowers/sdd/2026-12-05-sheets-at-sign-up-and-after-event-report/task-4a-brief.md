### Task 4a: The reader keeps open Sheet log rows and lists copied IDs

**Files:**
- Modify: `src/lib/workbook/read.ts`, `src/lib/server/mirror/store.ts`
- Test: `tests/workbook/read.test.ts`, `tests/mirror/store.test.ts`

**Interfaces:**
- Produces: `ReadResult` (ok) gains `openSheetLogIds: { sheetId: string; row: number }[]`: Sheet log rows with an ID and every other read column blank (Status aside). They stay blank rows (not counted, not listed).
- Produces: `same-id-twice` listed on the Sheet log, as on Shifts and People; never a restamp (`restampIds` stays Shifts only; Q37).
- Produces: `applyRead` replaces the group's `sheet_log_open` rows with `openSheetLogIds`, leaving out IDs that appear twice.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/workbook/read.test.ts, made-up Sheet log with two ID-only rows
test('a Sheet log row with only an ID is listed as open, not as a stack', …); // openSheetLogIds length 2; sheetRequests unchanged; counts unchanged
test('a Sheet log ID on two rows is same-id-twice and never restamped', …);
// tests/mirror/store.test.ts
test('a good read replaces the open Sheet log rows', …); // second read with one open row → one sheet_log_open row
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/workbook/read.test.ts tests/mirror/store.test.ts` → FAIL.
- [ ] **Step 3: Implement.** The open rows come from the raw Sheet log grid with the located columns.
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Reader: open Sheet log rows, and copied Sheet log IDs listed"`

