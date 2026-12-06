### Task 5: Saving a sheets plan, and its stack

**Files:**
- Create: src/lib/server/app/sheetPlan.ts, tests/app/sheetPlan.test.ts
- Modify: `src/lib/server/app/petition.ts` (`petitionState` and `petitionNeedsFrom` accept a run with no runner: "No runner yet"), `src/lib/server/app/book.ts` (export `flush`, PF29)
- Test: `tests/app/petition.test.ts`

**Interfaces:**
- Consumes: `returnDefault`, `sheetLine`, `returnLine` (Task 2); `syncStack` (Task 4c); `newBatch` (Task 1).
- Produces: `saveSheetPlan(db, orgId, by: string, bookingKeys: string[], a: { has: SheetHas; sheets: number | null; deliverTo: string | null; wantBy: string | null; pickupAt: string | null; addressLater?: true }): Promise<{ ok: true; words: string; change: string } | { ok: false; why: string }>`. One `sheet_plan` per booking (insert or replace, `answered_at` now, `answered_by` `by`), the return default when the plan has none, and one stack for the answer: the person's open stack (no `closed_at`; Tasks 4c, 9 and 12 say when a stack closes, PF8) when there is one, else a new `sheet_stack` with the count. Every tracked write of the save (the plans, the stack, the request, the run) shares one `change.batch`, so one Undo reverses the whole answer (PF9). Refuses `dropoff` with a blank `deliverTo` ("We need an address to bring them to.") unless `addressLater` is set (PF14): only the sign-up page passes it, for a person matched by email or phone (S18); the plan then saves with `deliver_to` null, its tag reads red "No address", and S2's gaps still refuse planning the delivery until the organizer adds one. It also refuses `print` when `org.print_own` is false, a booking that holds no spot or is not this group's, and mirror. In moved, `pickup` and `dropoff` reuse the person's undelivered `sheet_request` (any key) or add `app:plan:<person key>` (sheets needed, deliver to, who delivers "Volunteer picks up" for pickup), and `dropoff` adds an open delivery `sheet_run` (runner null, date `wantBy`, C4) when the person has no open one. In synced, every save calls `syncStack` for its stack; that writes nothing until a giver is named, because `stackCells` stays null until then (PF5, Task 5b).
- Produces: `saveReturn(db, orgId, by, bookingKeys, r: { how: ReturnHow; where: string | null })`: refuses `pickup` with no where and no address on People ("We need an address to come to."). Like `saveSheetPlan`, it shares one batch per save (PF9) and calls `syncStack` in synced (PF5).
- Produces: `plansFor(db, orgId, personKey): Promise<SheetPlanRow[]>`, `planFor(db, orgId, bookingKey)`, `stackOf(db, orgId, bookingKey)`.
- Produces: `moveBookingKey(t: Db, orgId: string, from: string, to: string): Promise<void>`: moves `sheet_plan` and `shift_report` rows (used by Task 5a).

- [ ] **Step 1: Write the failing tests**

```ts
test('one answer saves a plan on each booking taken together, on one stack', …); // two keys → two plans, one sheet_stack, both stack_id equal
test('a new booking for someone with an open stack joins it', …);
test('a second answer replaces the first, with Undo', …);
test('a drop-off needs an address', …);
test('printing your own is refused unless the group allows it', …);
test('the return default is filled in from how the sheets come', …);
test('the day wanted defaults to the shift day', …); // wantBy null → want_by = shift date
test('moved: a drop-off joins the waiting list once and makes one open delivery run', …);
// two bookings → one sheet_request, one sheet_run runner null date = want_by; petitionState lists it as "No runner yet"
test('moved: an undelivered request from before the move is reused', …); // a 'sheetlog:S0007' request → no app:plan request
test('synced: the answer alone writes nothing to the workbook', …); // zero sheet_write, though syncStack ran (PF5)
test('a matched person\'s drop-off with the address to come saves with no address', …); // addressLater → deliver_to null; tag 'No address', act (PF14)
test('Undo of an answer on two bookings removes both plans and the new stack', …); // one batch (PF9)
test('a closed stack is not joined', …); // closed_at set → a new stack (PF8)
test('mirror refuses', …);
test('no handoff is written by a plan', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/sheetPlan.test.ts tests/app/petition.test.ts` → FAIL.
- [ ] **Step 3: Implement** inside `inGroup`; flush the outbox after commit as `placePerson` does (export `flush` from `src/lib/server/app/book.ts`).
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Sheet plans: save the answer and the way back on one stack, per mode"`

