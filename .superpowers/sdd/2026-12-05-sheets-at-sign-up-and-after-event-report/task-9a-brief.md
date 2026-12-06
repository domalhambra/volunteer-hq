### Task 9a: The way back in a report

**Files:**
- Modify: src/lib/server/app/report.ts (Task 9)
- Test: tests/app/report.test.ts

**Interfaces:**
- Produces: `type WayBack = { how: ReportReturn; where: string | null; when: string | null; whoKey: string | null; laterBooking: string | null }`, exported from report.ts.
- Produces: `saveWayBack(db, orgId, by, bookingKey, w: WayBack)`. Like a report step, it updates untracked (PF10) and ends with `finishIfDone` (Task 9, PF17). `pickup` with no where and no People address → "We need an address to come to."; `handover` with a `whoKey` that is a member id counts for S7 (R5), a typed name stays in `return_where`; `keep` needs a later booking of the person's (R4) and stores its key in `return_where`. Moved: a pickup way back adds an open pickup `sheet_run` (runner null, C4) dated the report's day, today in the group's zone, with the place and the volunteer's `return_when` words in its `where_text`; the organizer sets the real date when naming the runner, and `sheet_run.date` stays NOT NULL (PF15). Synced: when the return is planned at the report itself (a drop spot with a keeper, a member handover, S7, C6), `syncStack` writes Who picks up and the rest with no press, since `stackCells` reads the latest report's way back over the sign-up plan's (PF6, Task 4c).
- Produces: `saveBlank(db, orgId, by, bookingKey, a: 'keep' | 'give-back' | 'none', w?: WayBack)` (C5): `keep` leaves the sheets out on the record; `give-back` makes a blank-sheets return (return_how from the way-back rows); `none` against a record of sheets out marks a mismatch for `blank-mismatch`. It ends with `finishIfDone` (PF17).

- [ ] **Step 1: Write the failing tests**

```ts
test('a pickup way back needs an address', …);
test('a member chosen from the list is a collector at once; a typed name is not', …); // returnPlanned true / false
test('keep for a later shift needs a later booking', …);
test('moved: a pickup way back makes one open pickup run', …); // dated the report's day, the volunteer's time in its where_text (PF15)
test('synced: a drop spot with a keeper writes the collector cells with no press', …); // Who picks up 'Volunteer drops off', Petition Keeper 'Dana Organizer' (PF6)
test('the last step of a report finishes it, whichever step that is', …); // back or blank last → finished_at, after_done, one history line (PF17)
test('got none and giving the blank sheets back makes a blank return', …);
test('says none while the record shows 40 out raises the mismatch', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/report.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Reports: the way back, kept sheets, a member's handover, blank sheets back"`

