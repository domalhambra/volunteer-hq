### Task 12: Receipts in a moved group (C1, C2)

**Files:**
- Modify: `src/lib/server/app/petition.ts` (`HANDOFF_KINDS` and `EFFECT` gain "Signed sheets with runner" (record only, PF12) and "Own shift, from stock"; `EFFECT` gains "Filled sheets turned in" (PF12); `finishRun` pickup; new `receiveSigned`, `keeperReceived`, `logDelivered`), `src/lib/server/app/after.ts`, `src/routes/(app)/after/+page.server.ts`, `src/routes/(app)/after/+page.svelte`
- Test: `tests/app/petition.test.ts`, `tests/app/after.test.ts`

**Interfaces:**
- Produces: the runner path's `EFFECT`s (PF12). "Signed sheets with runner" is a record only, with no effect: it carries `runner_key` and makes What you're carrying (Task 12a), and the signatures are not turned in. "Filled sheets turned in" (spec C2) gets the effect `back` on the volunteer's ledger: the sheets come back and the signatures count as turned in at the keeper (C1), the same effect "Filled sheets dropped off" has for `receiveSigned`.
- Produces: `receiveSigned(db, orgId, by, bookingKeys: string[], counted: number | null)`: the organizer's per-booking Got them; sets `retriever` to the member's name, moves each booking's `with_circulator` to `in_field_hands`, logs "Filled sheets dropped off" (or "Filled sheets picked up" for a handover) with the count, and closes the stack (`closed_at`, PF8). Every booking it moves shares one `change.batch` (PF9).
- Produces: `keeperReceived(db, orgId, by, runnerKey: string, items: { bookingKey: string; sheets: number | null }[])`: "Got them from Alex"; sets the Retriever, moves the counts to In field hands, logs "Filled sheets turned in", and closes each stack (PF8), all in one batch (PF9); the person reaches stop 7.
- Produces: `finishRun` on a pickup logs "Signed sheets with runner" with `runner_key`, sets no Retriever and moves no count; the person stays at stop 6 "with Alex" (C1).
- Produces: `logDelivered(t: Db, orgId: string, by: string, runId: string, batch: string): Promise<string>` (PF28): logs Blank sheets delivered for a delivery run, with its `runner_key`, and closes the run. `finishRun` on a delivery calls it; Task 12c's `gotBlank` calls it too, so the one handoff is written in one place.
- Produces: `/after` cards show "Finley's signature collection report: went, 34 signatures, pick up from 12 Sample St NE after 5 pm" and prefill attendance and signatures; "Handed to you" and "Left at a drop spot" also set the Retriever, move the count and close the stack (8.5, PF8). `saveAfter` and `/after` stay moved only (`changer`).

- [ ] **Step 1: Write the failing tests**

```ts
test('Got them moves the count to In field hands and keeps the total', …); // homeNumbers total unchanged; stillOut drops it
test('a runner\'s Done on a pickup is custody to the runner, not a receipt', …); // handoff 'Signed sheets with runner'; retriever null; stillOut keeps it
test('Got them from Alex sets the Retriever and moves every grouped count', …);
test('Got them and Got them from Alex give equal totals', …); // like bookings through receiveSigned and through the runner then keeperReceived → same homeNumbers and turned-in tally (PF12)
test('Signed sheets with runner moves nothing on the ledgers', …); // PF12
test('a receipt closes the stack; the next booking starts a new one', …); // PF8
test('Undo of Got them from Alex reverses every booking it moved', …); // one batch (PF9)
test('/after is prefilled from the volunteer\'s report, and Handed to you is a receipt', …);
test('only an organizer, a runner or a keeper writes a handoff or a Retriever', …); // Review Focus 3, across saveSheetPlan, saveReport, saveWayBack
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/petition.test.ts tests/app/after.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Receipts: the organizer, the Petition Keeper, and a runner's pickup held as custody"`

