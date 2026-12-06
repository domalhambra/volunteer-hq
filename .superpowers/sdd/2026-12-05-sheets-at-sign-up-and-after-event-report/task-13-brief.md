### Task 13: Which stop a person is at (pure)

**Files:**
- Create: src/lib/schedule/pipeline.ts, tests/schedule/pipeline.test.ts

**Interfaces:**
- Consumes: Task 2a's rules and `LATE`.
- Produces: `STOPS`: `[{ n: 1, name: 'Volunteer signed up', next: 'Give them a spot' }, { n: 2, name: 'Volunteer assigned', next: 'Assign someone to give them sheets' }, { n: 3, name: 'Sheets assigned to volunteer', next: 'Volunteers have sheets, last check-in confirmation before they are fully committed' }, { n: 4, name: 'Volunteer committed and with sheets', next: "They're going to the shift; we need their after-shift report and a person assigned to pick their sheets up" }, { n: 5, name: 'After action: Volunteer signature collection report', next: 'We need to have a final confirmation of how the sheets are coming back to the campaign' }, { n: 6, name: 'Sheet return planned', next: 'Confirm our sheet collectors received the sheets, and they are coming back to the campaign now' }, { n: 7, name: 'Signatures collected by campaign', next: 'Book them again' }]`; `stopsFor(petitionOn: boolean)`: with the petition off, five stops renumbered by position: Volunteer signed up, Volunteer assigned (next: check in), Volunteer committed, After action report (next: their report), Report in (next: book them again) (S8); the loop runs from the last stop back to 2.
- Produces: `type PersonLine` (the person, their bookings with shift dates and states, plans, reports, volunteer-ledger sheets out, runs, receipts, workbook giver and collector, contacts, sign-up date, mode) and `stopOf(p: PersonLine, today: string, now: Date): { stop: number | null; since: Date | null; late: string | null; tag: { words: string; tone: Tone }; alsoNeedsSheets: { bookingKey: string; late: boolean } | null }` from 10.2: rule 1 (signatures not back first, no day limit, 5 then 6), rule 2 (next shift ahead, pencilled included; 2, 3, 4; confirmed with no giver stays 2; member at the shift goes 3 to 5), rule 3 (7 for `STOP7_DAYS` from reaching it; only cancelled, never booked, or New with no contact → 1), rule 4 (off the line). Mirror reads 5 to 7 from Shifts and the Sheet log. Late rules from `LATE`, among them stop 3's "the handoff day passed a day ago" as `LATE.deliveredLateDays` (PF28); stop 5's no-report rule only in synced and moved.
- Produces: `timeAtStop` rules of 10.2 (the plan's `answered_at` or the booking's first history line, else the read that first found it; the shift start; the way back's time; the receipt).

- [ ] **Step 1: Write the failing tests**

```ts
test('each person is at exactly one stop', …); // made-up crowd: counts sum to the people on the line
test('signatures not back win over the next shift, with no day limit', …); // ended 40 days ago, no receipt → 5; alsoNeedsSheets set
test('a report is in from a no-show, After done, With circulator or a receipt', …);
test('any receipt ends the line; a runner\'s Done alone keeps 6 with Alex', …);
test('a pencilled booking is a shift ahead', …); // → 2
test('a workbook giver puts the person at 3 in mirror and synced', …);
test('confirmed without a giver stays at 2; a giver named, not in hand, is 3; in hand and confirmed is 4', …);
test('Has sheets with nothing on record stays at 2 until the organizer\'s key', …);
test('a member handing over at the shift goes from 3 to 5', …);
test('Pickup ready shows at stop 4 for a sign-up plan with a collector', …);
test('a pickup with a time and no runner stays at 5, late after 1 day; a runner moves it to 6', …);
test('a drop at the office moves to 6 only when the office has a keeper', …);
test('kept for a later shift is not late before that report is due', …);
test('got none or did not go goes from 5 straight to 7', …);
test('stop 7 holds people for 30 days, then they leave the line', …);
test('only cancelled bookings is stop 1', …);
test('mirror: 5 from a started shift, 6 with Who picks up, 7 with a Retriever or Picked up on', …);
test('the late rules use LATE', …); // stop 3 late once the handoff day is LATE.deliveredLateDays past (PF28)
test('with the petition off the line has five stops', …);
test('a booking typed into Shifts starts its time at stop 2 at the read that found it', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/schedule/pipeline.test.ts` → FAIL.
- [ ] **Step 3: Implement.** No stored stage (P4).
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Pipeline: which stop each person is at, worked out from the records"`

