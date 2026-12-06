### Task 12g: Naming the collector in a synced group, and the words to type (G24)

**Files:**
- Modify: src/lib/server/app/report.ts (`nameCollector`), `src/routes/(app)/petition/sheets/+page.server.ts`, `src/routes/(app)/petition/sheets/+page.svelte`, `src/lib/server/app/needs.ts` (`count-differs`)
- Create: src/routes/(app)/petition/collector/+page.server.ts and +page.svelte (the job page for "Name who picks up", "Choose who receives them", "Choose who picks up" and "Add the time"; guarded by `answerer`, PF29)
- Test: tests/app/report.test.ts, `tests/routes/app.test.ts`

**Interfaces:**
- Produces: `nameCollector(db, orgId, by, bookingKey, c: { who: string; whoKind: 'member' | 'runner' | 'name'; where: string | null; day: string | null; when: string | null })`: sets `collector` and `collect_on` on every plan of the booking's stack, as `markAssigned` does, in one batch (PF30, PF9), since the stack's one Sheet log row has one Who picks up and `stackCells` writes the newest plan's collector (and the report's `return_when` for Add the time); synced `syncStack` writes Who picks up, Pick up at and Due back (only from `day`); moved fills the open pickup run for a runner. Counts for stop 6 (S10).
- Produces: synced collect rows show "The app wrote this on the Sheet log: Finley Mock, Dec 12" for app cells, and words to type only for cells the app never writes: "When someone has them, type Picked up on on Finley's Sheet log row, or a Retriever on Finley's Shifts row."; Keeper received on, Signatures counted and the stage moves likewise. No Got them, no Plan the pickup.
- Produces: item `count-differs:<booking>` "Two counts for Finley on Saturday: 30 in the workbook, 34 from Finley." with "See it on the workbook".
- Produces: a synced booking with no row ID: "Type 34 in With circulator on Finley's Shifts row."

- [ ] **Step 1: Write the failing tests**

```ts
test('synced: Name who picks up moves the person to stop 6 and writes Who picks up, Pick up at and Due back', …);
test('synced: Add the time sets the way back\'s time with no Due back', …);
test('naming the collector sets it on every plan of the stack', …); // two bookings, one stack → both plans carry it; one Who picks up (PF30)
test('synced: no press writes Delivered on, Picked up on or Keeper received on', …);
test('synced: words to type only for cells the app never writes', …);
test('synced: Dennis\'s different count is a count-differs item', …);
test('moved: Choose who picks up fills the open pickup run', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/report.test.ts tests/routes/app.test.ts -t "Name who picks up|Add the time|words to type|count-differs|Choose who picks up"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Synced: name who picks up; words to type only for cells the app never writes"`

