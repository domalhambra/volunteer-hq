### Task 12b: One filled key on the own link, and the old runner link (G21, G22)

Runs after Task 12c: its test needs "I got them" (PF22).

**Files:**
- Modify: `src/routes/(public)/v/[token]/+page.server.ts`, `src/routes/(public)/v/[token]/+page.svelte`, `src/routes/(public)/r/[token]/+page.server.ts`, `src/lib/schedule/messages.ts` (`runnerRequest`), the plan form's message (`src/routes/(app)/petition/plan/+page.server.ts`)
- Test: `tests/routes/personLinks.test.ts`, `tests/schedule/messages.test.ts`

**Interfaces:**
- Consumes: "I got them" and `gotBlank` (Task 12c, PF22).
- Produces: `primaryKey(i: { reportDue: boolean; deliveryDue: boolean; runDue: boolean }): 'report' | 'got-them' | 'done' | 'spots'` (G21), and the own link fills that key only; every other key is outlined.
- Produces: `/r/<token>` answers 303 to the runner's own link `/v/<person token>`; a revoked or unknown token, or a run with no `runner_key`, keeps `linkProblem` ("Ask your organizer for your link"). Its actions are gone; nothing on the old page deletes a run.
- Produces: `runnerRequest` carries the runner's own link. The plan page keeps `?run=` for these words and `?fill=` for an open run (PF13).

- [ ] **Step 1: Write the failing tests**

```ts
test('a report due leads, then I got them, then Done, then the open spots', …); // one primary in each case
test('the old runner link goes to the runner\'s own link', …); // 303 /v/<token>
test('the runner message carries the runner\'s own link', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/routes/personLinks.test.ts tests/schedule/messages.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Own link: one filled key; the old runner link goes to the own link"`

