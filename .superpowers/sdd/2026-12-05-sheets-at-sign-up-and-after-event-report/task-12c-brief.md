### Task 12c: When a delivery does not come, or plans change (G14, S11, W12 in moved)

Runs before Task 12b, which reads its "I got them" (PF22).

**Files:**
- Modify: src/lib/server/app/runner.ts (Task 12a), src/lib/server/app/sheetPlan.ts (Task 5; `markAssigned` sets `replaced`, PF29), `src/lib/server/app/petition.ts` (`cancelRun` flags; `petition-late` gives way), `src/lib/server/app/book.ts` (a cancel or a move flags the person's runs), `src/routes/(public)/v/[token]/+page.server.ts`, `src/routes/(public)/v/[token]/+page.svelte`, `src/lib/server/app/needs.ts`
- Test: tests/app/runner.test.ts, `tests/routes/personLinks.test.ts`, `tests/app/book.test.ts`

**Interfaces:**
- Produces: on the volunteer's own link, once a runner is named for a delivery: "Your sheets for <day>" with the runner's first name as a giver chip, the badge "40 sheets, Thu Dec 10 to 12 Sample St NE", "I got them" and, from the run's date, the link "They haven't come".
- Produces: `gotBlank(db, orgId, personKey, runId)`: logs Blank sheets delivered and closes the run through `logDelivered` (Task 12, PF28) (P1); the runner's Done does the same, through the same helper, when the volunteer never presses it.
- Produces: `notCome(db, orgId, personKey, runId)`: flag `not_come`, no sheets moved; `cameAfterAll(...)` clears the flag; choosing a new giver (`markAssigned`, in sheetPlan.ts) sets the old run's flag `replaced` and closes it.
- Produces: `cantDo(db, orgId, runnerKey, runId)`: clears the runner; the run goes back to the open list; red item `run-dropped:<run>`.
- Produces: `cancelRun` sets `flag` `cancelled` and deletes nothing; a cancelled booking flags its runs ("Rowan cancelled. Keep the 40 sheets for another run."), a moved shift flags `moved:<date>`, and a delivery dated on or after the shift day is flagged too; item `run-flagged:<run>`. A cancelled booking whose drop-off request has no run yet raises the same kind of item, keyed `run-flagged:request:<request id>`, with the words of spec 13: "Rowan cancelled. A drop-off is still waiting." (PF27).
- Produces: item `run-not-come:<run>` at once on "They haven't come", and the day after the run's date with no press from either side: "Rowan's 40 sheets haven't come. Alex was due Thu Dec 10.", keys "Call Alex" and "Choose who drops them off"; it replaces `petition-late` for the same run (G20).

- [ ] **Step 1: Write the failing tests**

```ts
test('I got them logs the handoff and closes the run', …);
test('They haven\'t come moves no sheets and is red on Updates at once', …);
test('with no press, run-not-come comes the day after the run\'s date and petition-late does not', …);
test('choosing a new giver closes the flagged run as replaced', …);
test('They came after all clears the flag', …);
test('I can\'t do it puts the run back in the open list', …);
test('a cancelled shift flags its run and deletes nothing', …);
test('a cancel whose drop-off has no run yet says a drop-off is still waiting', …); // "Rowan cancelled. A drop-off is still waiting." (PF27)
test('a moved shift flags its run and a delivery now on or after the shift day', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/runner.test.ts tests/routes/personLinks.test.ts tests/app/book.test.ts` → FAIL.
- [ ] **Step 3: Implement.** Moved only (`appEdits`).
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Runs: I got them, They haven't come, I can't do it, and flags instead of deletes"`

