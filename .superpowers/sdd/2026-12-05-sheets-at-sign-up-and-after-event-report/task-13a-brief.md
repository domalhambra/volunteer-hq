### Task 13a: The Pipeline's rows and keys (server)

**Files:**
- Create: src/lib/server/app/pipeline.ts, tests/app/pipeline.test.ts

**Interfaces:**
- Consumes: `stopOf` (Task 13); `workbookGivers`, `workbookCollectors` (Task 4c); `recommendedFor` (Task 12e); `runnerStock` (Task 12a).
- Produces: `pipeline(db, group, now, scope: 'week' | 'everyone'): Promise<{ total: number; late: number; stops: PipelineStop[]; people: Map<number, PipelineRow[]>; alsoAt2: PipelineRow[]; loop: number }>`, each table read once (`Promise.all`). `PipelineStop` carries `n`, `name`, `next`, `count`, `late`, `sheets` (G2's words per stop: stop 1 "Sheets: none out yet.", stop 2 sheets needed, 3 assigned and in hand, 4 out with volunteers, 5 in the field and signatures reported, 6 to collect by way back, 7 back and signatures in), `fix` (G7: stop 1 no phone or email, no part of town; stop 2 the S2 gates; stop 6 a pickup with no address; null elsewhere), and the three longest waits. `PipelineRow` carries the name, the shift ("Sat Dec 12 · Fixture Park"), the tag and detail, where and when they told us ("Rowan chose \"Please drop some off\" when signing up, Mon Dec 7", "on their own link", "on the phone with Dana"), how long, the giver chip (G9: kind person or place or none, initials, name, what they are), stop 3's steps (Assigned, On the way, In hand; "Set aside at the desk Wed"), "Alex recommends Morgan", and one key per the mode table (10.4) and 10.1's rows, with `job: boolean` and a `from` of `/pipeline?stop=<n>`.
- Produces: rows ordered by a shift at the week's priority place (★, as `src/lib/server/app/callList.ts` reads `schema.priority`) first, then the soonest shift (G3). Stop 1 under `week` holds sign-ups from the last `LATE.signupWindowDays` days. The fold `alsoAt2` lists people at 5 or 6 whose next shift needs sheets; a red fold row counts in stop 2's late count (S17).

- [ ] **Step 1: Write the failing tests**

```ts
test('the stops carry their counts, late counts and own paper', …);
test('a stop names the records missing what its next step needs', …); // stop 1: "To fix before you call: 3 records. 2 have no phone or email. 1 has no part of town."
test('priority-place shifts come first, then the soonest', …);
test('the fold lists later shifts needing sheets and its red rows count late at stop 2', …);
test('the giver chip is a person, a place, or No runner yet', …);
test('a recommended runner shows on the row', …);
test('mirror rows carry no keys; synced rows carry the keys that write the Sheet log', …);
test('job keys carry from=/pipeline?stop=n and are marked as jobs; Open stop and names are not', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/pipeline.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Pipeline: rows, paper, gaps and one key per row"`

