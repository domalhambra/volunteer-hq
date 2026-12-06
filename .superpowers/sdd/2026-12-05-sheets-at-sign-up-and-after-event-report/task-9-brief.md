### Task 9: Saving a report

**Files:**
- Create: src/lib/server/app/report.ts, tests/app/report.test.ts
- Modify: `src/lib/server/app/petition.ts` (the Petition figures read `signaturesOf`, R7)
- Test: `tests/app/petition.test.ts`

**Interfaces:**
- Consumes: `queueOwnRow` (Task 4), `syncStack` (Task 4c), `reportLocked`, `signaturesOf` (Task 2a), `reportNext` and `ReportStep` (Task 2).
- Produces: `reportDue(db, group, personKey, now): Promise<{ bookingKey; shift: PublicShift; started: boolean }[]>`: this person's bookings that held a spot, from the shift's end until `LATE.reportOfferDays` after, with no finished report, oldest first (the offer only, S12).
- Produces: `saveReport(db, orgId, by, bookingKey, step: 'went' | 'count' | 'none' | 'place' | 'places', values): Promise<{ ok: true; next: ReportStep } | { ok: false; why: string }>`. Each step updates `shift_report` and the booking untracked inside `inGroup` and writes no history line (PF10; so PF9's batch is not needed here). `went` makes the row (`started_at`) and sets `booking.attendance`. `count` sets `signatures` and `sheets` (R3); moved sets `booking.signatures` and `booking.with_circulator`; synced keeps the count on `shift_report` (R7) and calls `queueOwnRow` (W2), sets `shift_report.w2_skipped` true on a `typed-by-hand` or `retrieved` skip (W10, PF7), then `syncStack`. `none` saves 0 ("I got none"). `place` with no values is "Skip this" and saves nothing. The step just posted goes to `reportNext` as `after` (PF16), and the answer is the next step. After every step it calls `finishIfDone`. Refuses every step once `reportLocked` ("Picked up on Sunday. Thank you."), and mirror.
- Produces: `finishIfDone(t: Db, orgId: string, by: string, bookingKey: string, after: ReportStep): Promise<boolean>`, internal to report.ts and called after every step by `saveReport`, `saveWayBack` and `saveBlank` (Task 9a), since `back` or `blank` is often the last step (PF17). When `reportNext` reads `thanks` and the report is not yet finished, it sets `finished_at` and `booking.after_done` (R2), writes the one history line, "Finley reported 34 signatures from Sample Farmers Market." with `by` `volunteer:<key>` (G9), as an insert-style line on `shift_report` (before null, after the finished report) through `logChange`, and, when the report has nothing to bring back (S13's `nothingToBring`), sets the stack's `closed_at` (PF8). Undo of that line removes the report and leaves the booking's attendance and counts as they are; the organizer corrects those on `/after` or with Enter report (PF10). True when it finished the report.
- Produces: `holdsSheets(db, orgId, personKey): Promise<boolean>`.

- [ ] **Step 1: Write the failing tests**

```ts
test('the first answer makes the report and the attendance', …); // went no → 'no-show', no write
test('a count reaches the tally at once in a moved group', …); // with_circulator 34; homeNumbers total +34; stillOut lists it
test('the sheet count is saved beside the signatures', …); // sheets 6
test('synced: the count is queued for With circulator and kept on the report', …);
test('synced: after a read the Petition figures still count Finley\'s 34', …); // booking.signatures null after read; petitionState collected includes 34
test('synced: Dennis\'s typed count wins and Signatures reported is skipped too', …); // W2 skip → w2_skipped true (PF7), no Sheet log Signatures reported
test('synced: no Status is written for a no-show', …);
test('a finished report writes one history line', …); // three steps → one change row by volunteer:<key>, on shift_report, before null (PF10)
test('Undo of a finished report removes the report and keeps the booking\'s counts', …); // PF10
test('Skip this on the place step moves on, and a resumed report does not ask it again', …); // PF16
test('a finished report with nothing to bring back closes the stack', …); // went no, no sheets held → closed_at set (PF8)
test('reaching the end marks the after-record done', …);
test('the report locks once custody moved', …); // retriever set → every step refused with the words
test('no volunteer step writes a handoff, a Retriever or In field hands', …);
test('reportDue offers ended shifts for 14 days, oldest first', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/report.test.ts tests/app/petition.test.ts` → FAIL.
- [ ] **Step 3: Implement** inside `inGroup`.
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Reports: went, the counts and the place, saved step by step"`

