### Task 2a: Custody rules (pure)

**Files:**
- Create: src/lib/schedule/custody.ts, tests/schedule/custody.test.ts

**Interfaces:**
- Produces: `LATE = { notCalledDays: 3, sheetsSoonDays: 3, noReportDays: 2, noTimeDays: 1, noCollectorDays: 1, returnOverdueDays: 1, reportOfferDays: 14, reportAskDays: 3, arrangeDays: 7, signupWindowDays: 30, deliveredLateDays: 1, STOP7_DAYS: 30 } as const` (Q8, Q13, Q29). `deliveredLateDays` is stop 3's "the handoff day passed a day ago" (PF28, used by Task 13).
- Produces: `sheetsAssigned(i: { giverKind: GiverKind | null; assignedAt: Date | null; runPlanned: boolean; workbookGiver: string | null; sheetsOut: number }): boolean` (10.2 rule 2, S14): a run with a runner and a date, a giver named with `assigned_at`, a workbook giver, or sheets out on the record. Runner stock never counts in `sheetsOut` (C3; the caller passes the volunteer ledger only, the handoff rows whose `person_key` is the volunteer, PF11 and Task 12a).
- Produces: `inHand(i: { sheetsOut: number; giverKind: GiverKind | null; assignedAt: Date | null; memberAtShift: boolean; shiftStarted: boolean }): boolean` (10.2 rule 2, S16).
- Produces: `returnPlanned(i: { how: ReportReturn | null; where: string | null; when: string | null; keptForDay: string | null; run: { runner: boolean; date: string | null } | null; spotTaker: string | null; collector: string | null; handoverToMember: boolean; workbookCollector: string | null }): { planned: boolean; gap: string | null }` (9.1, S7, S10). `keptForDay` names the later shift's day for `keep` (PF19); with it null the gap reads "Kept for a later shift". Gaps: "Said pickup, no time set", "Nobody to pick up yet", "No address", "Said drop-off, no time set", "Nobody to take them at <place>", "With <name>, nobody to collect yet", "Kept for <day>'s shift", "No way back yet".
- Produces: `reportIn(i: { finishedAt: Date | null; afterDone: boolean; attendance: string | null; withCirculator: number | null; receipt: boolean }): boolean` (S12).
- Produces: `signaturesBack(i: { retriever: string | null; inFieldHands: number | null; validated: number | null; pickedUpOn: string | null; keeperReceivedOn: string | null; keeperReceipt: boolean; nothingToBring: boolean }): boolean` (S13). A runner's Done is not an input.
- Produces: `reportLocked(i: same receipt inputs plus { runDone: boolean }): boolean` (R6).
- Produces: `signaturesOf(b: { signatures: number | null }, r: { signatures: number | null } | null): number | null` (R7: the booking's own cell, else the report's).

- [ ] **Step 1: Write the failing tests**

```ts
test('a workbook giver assigns the sheets in every mode that reads', …); // workbookGiver 'Alex Sample' → true
test('runner stock is not sheets out', …); // caller passes 0 from the volunteer ledger → false
test('a member at the shift puts sheets in hand only when the shift starts', …); // S16
test('a return is planned only when a named collector will take the sheets', …);
// pickup, address, when 'Sunday', no run → { planned: false, gap: 'Nobody to pick up yet' }; run with runner and date → planned
// pickup, no when → 'Said pickup, no time set'; pickup, no where → 'No address'
// dropoff 'Office front desk', when 'Thursday', spotTaker set → planned; no taker, no collector → 'Nobody to take them at Office front desk'
// handover to a member → planned (S7); a typed name 'Casey' → 'With Casey, nobody to collect yet'
// keep with keptForDay 'Tuesday' → not planned, gap "Kept for Tuesday's shift" (PF19); unsure or null → 'No way back yet'
// synced: workbookCollector 'Alex Sample' with a time → planned
test('a report is in from any record that shows it', …); // each of the five inputs alone → true
test('signatures are back on any receipt, never on a runner Done alone', …); // each receipt alone → true; all false → false
test('a report with nothing to bring back counts as back', …);
test('the report locks once custody moved', …); // retriever, in field hands, validated, picked up on, keeper received on, a done run
test('the Petition figures read the report when the booking cell is blank', …); // signaturesOf({null}, {34}) → 34; ({30}, {34}) → 30
test('LATE holds the spec numbers', …); // LATE.STOP7_DAYS === 30, noReportDays === 2, deliveredLateDays === 1 (PF28)
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/schedule/custody.test.ts` → FAIL.
- [ ] **Step 3: Implement.** Pure; dates as ISO text.
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Custody rules: assigned, in hand, a planned return, a report in, signatures back"`

