### Task 12d: Choosing between two sheet counts (G13)

**Files:**
- Modify: src/lib/server/app/runner.ts, `src/lib/server/app/petition.ts` (`finishRun` takes `taken`), `src/lib/server/app/needs.ts`, `src/routes/(app)/people/[key]/+page.svelte`
- Create: src/routes/(app)/petition/count/+page.server.ts and +page.svelte ("A different number": "How many sheets came back?"; guarded by `changer`, PF29)
- Test: tests/app/runner.test.ts, `tests/routes/app.test.ts`

**Interfaces:**
- Produces: Done on a pickup asks "How many signed sheets did you get?", prefilled with the report's sheet count; `finishRun(..., done: { ...; taken: number | null })` stores `sheet_run.taken`.
- Produces: `chooseCount(db, orgId, by, bookingKey, from: 'report' | 'run' | 'other', n?: number)`: sets `count_final` and `count_from`, with Undo; until chosen, sheets back use the lower count; signatures stay as reported.
- Produces: item `sheet-counts-differ:<booking>` "Two sheet counts for Shay: 6 reported, 5 picked up by Alex." with "Alex's 5 is right", "Shay's 6 is right", "A different number"; once chosen, one person-page line: the chosen badge, "chosen by you <when>", the other count, and Undo.

- [ ] **Step 1: Write the failing tests**

```ts
test('a different sheet count raises sheet-counts-differ and totals use the lower', …); // 6 reported, 5 taken → 5
test('choosing a count clears the item and drives sheets back; Undo restores', …);
test('A different number saves that count from other', …);
test('the signature count stays as the volunteer reported it', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/runner.test.ts tests/routes/app.test.ts -t "sheet count"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Pickups: a sheet count on Done, and the organizer chooses when two differ"`

