### Task 5b: Naming who gets the sheets to the volunteer (G8)

**Files:**
- Modify: src/lib/server/app/sheetPlan.ts (Task 5), `src/lib/server/app/petition.ts` (`planRun` fills an open run; `logHandoff` for "Yes, Avery has 20"), `src/routes/(app)/petition/plan/+page.server.ts` and `src/routes/(app)/petition/plan/+page.svelte` (`?fill=` for an open run, PF13)
- Test: tests/app/sheetPlan.test.ts, `tests/app/petition.test.ts`, `tests/routes/app.test.ts`

**Interfaces:**
- Produces: `markAssigned(db, orgId, by, bookingKey, giver: { kind: GiverKind; who: string | null; day: string | null }): Promise<{ ok: true; words: string; change: string } | { ok: false; why: string }>`: sets `assigned_at`, `assigned_by`, `giver_kind`, `giver`, `giver_day` on every plan of the stack, every change in one `change.batch` (PF9), so Undo clears the giver on each; refuses a missing giver ("Choose who gets Jules the sheets."), a runner key of someone not marked `can_run_sheets`, and mirror. History "Sample Tenants Union hands Jules the sheets." Synced: `syncStack` (a runner key names Who delivers with no run, F9); `own` never makes a row (W9).
- Produces: `confirmOwn(db, orgId, by, personKey, count: number)`: "Yes, Avery has 20" and "Yes, Quinn prints their own". Moved: one Blank sheets delivered handoff (other "Already had them", the count), with Undo. Synced: `markAssigned` with `own`, app only.
- Produces: `planRun` takes `runId?: string`: with the person's open run, fills its runner, runner key and date instead of adding a run; the plans of that person's stack get giver `runner`, in one batch (PF9).
- Produces: `/petition/plan?fill=<runId>` (PF13): the plan form for an open run, prefilled with its person, kind and date; the form posts `runId` to `planRun`. `?run=<id>` keeps its meaning, the words for the runner after a save, so the two never collide.

- [ ] **Step 1: Write the failing tests**

```ts
test('every key to stop 3 names a giver', …); // markAssigned with who null → refused
test('synced: naming a drop spot starts the stack on the Sheet log', …);
// spot 'Sample Tenants Union', day 2026-12-10 → Sheet log write: Circulator, Sheets '40', Plan to deliver '2026-12-10', Who delivers 'Sample Tenants Union', Deliver to
test('synced: a runner\'s person key is a giver with no run', …); // Who delivers 'Alex Sample'; zero sheet_run
test('synced: Sheets are ready for Jules writes Volunteer picks up and the place', …);
test('synced: Yes, Quinn prints their own sets the giver own and writes nothing', …);
test('moved: Yes, Avery has 20 writes one Blank sheets delivered handoff, with Undo', …);
test('moved: planning the drop-off fills the open run', …); // posted from /petition/plan?fill=<runId>; one sheet_run, runner 'Alex Sample'; plans giver_kind 'runner'
test('Undo of naming the giver clears it', …); // a two-booking stack: both plans lose the giver (one batch, PF9)
// tests/routes/app.test.ts
test('fill= opens the plan form prefilled from the open run; run= still shows the words for the runner', …); // PF13
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/sheetPlan.test.ts tests/app/petition.test.ts tests/routes/app.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Naming the giver: a runner, a drop spot, a member, or their own sheets"`

