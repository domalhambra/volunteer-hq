### Task 2: Sheet and report words (pure)

**Files:**
- Create: src/lib/schedule/sheets.ts, tests/schedule/sheets.test.ts

**Interfaces:**
- Consumes: `shortDateWords`, weekday words from `src/lib/schedule/dates.ts`; types from Task 1.
- Produces: `type PlanLike = { has: SheetHas | null; sheets: number | null; deliver_to: string | null; want_by: string | null; pickup_at: string | null; giver_day: string | null; return_how: ReturnHow | null; return_where: string | null }`.
- Produces: `sheetLine(plan: PlanLike | null, today: string): string` (5.6): "Has sheets, about 20"; "Prints their own, about 15"; "Will pick up 30 sheets, office front desk, Friday"; "Needs a drop-off, 40 sheets, 12 Sample St NE, by Thursday" (the day from `want_by`); "No answer yet". The pickup day is `giver_day`, the day the spot sets the sheets aside, once a giver is named; before that the line ends at the place ("Will pick up 30 sheets, office front desk"). No record holds a time of day, so the line names none (PF18; the spec's "Friday after 5" is dropped).
- Produces: `returnLine(how: ReturnHow | ReportReturn | null, where: string | null, keptForDay: string | null = null): string | null`, words for every value (PF19): "After: pick up from 12 Sample St NE"; "After: drops them at the office front desk"; "After: hands them to the organizer at the shift"; "After: decides after the shift" (`later`); "After: keeps them for Tuesday's shift" (`keep`, the day from `keptForDay`); "After: not sure yet" (`unsure`); null for `none` and for null.
- Produces: `returnDefault(plan: Pick<PlanLike, 'has' | 'deliver_to' | 'pickup_at'>, homeAddress: string | null): { how: ReturnHow; where: string | null }` (P3).
- Produces: `type Tone = 'ready' | 'set' | 'ask' | 'act'` (success, azurite, limonite, danger) and `sheetTag(i: { plan: PlanLike | null; assigned: boolean; delivered: boolean; setupOnFile: boolean | null; hasAddress: boolean; shiftDate: string; today: string }): { words: string; tone: Tone }`, the table in 8.1: "Prints their own" and "Sheets delivered" ready; "Says they have sheets" ask; "Will pick up", "Needs a drop-off" set; "No sheets assigned", "No return plan" ask; "Setup form not on file", "No address", "Shift soon, no sheets" act.
- Produces: `sheetsGaps(i: { sheets: number | null; deliverTo: string | null; phone: string | null; email: string | null; setupOnFile: boolean | null; synced: boolean }): string[]` (S2): "No sheet count.", "No address to deliver to.", "No phone or email.", "Setup form not on file.".
- Produces: `type ReportStep = 'went' | 'count' | 'place' | 'back' | 'blank' | 'thanks'` and `reportNext(r: { went: 'yes' | 'no' | null; signatures: number | null; return_how: ReportReturn | null; finished: boolean } | null, holdsSheets: boolean, petitionOn: boolean, after?: ReportStep): ReportStep` (6.2 order; `blank` is "Do you still have the blank sheets?"). The place step (R3) is optional and has no column of its own (PF16): `after` is the step just posted, and `after === 'place'` counts the place step done, whether answered or skipped ("Skip this" posts `place` with nothing). With no `after` (a resumed report), the place step is done once `return_how` is set or `finished` is true, or once the count step is done and the petition is off.
- Produces: `wayBackWords(how: ReportReturn, first: string): string` for R5's first "What happens next" line (6.2 wording per way back).
- Produces: `whatHappensNext(has: SheetHas | null): string` (5.6, Task 12's words).

- [ ] **Step 1: Write the failing tests**

```ts
test('sheetLine words every answer', …); // five cases; 'have' with null sheets → "Has sheets"
test('a drop-off line names the day wanted', …); // want_by Thursday → "…, by Thursday"
test('a pickup line names the day the spot sets them aside, once assigned, and no time', …); // giver_day Friday → "Will pick up 30 sheets, office front desk, Friday"; giver_day null → ends at the place (PF18)
test('returnLine words every way back', …); // keep with keptForDay 'Tuesday' → "After: keeps them for Tuesday's shift"; unsure → "After: not sure yet"; none → null (PF19)
test('the return default follows how the sheets came', …);
// dropoff at "12 Sample St NE" → { how: 'pickup', where: '12 Sample St NE' }
// pickup at "Office front desk" → { how: 'dropoff', where: 'Office front desk' }; pickup, no spot → { how: 'dropoff', where: null }
// have, home "40 Example Rd NE" → pickup there; have, home null → { how: 'later', where: null }; unsure → later
test('a tag turns red three days before the shift with no giver', …);
// plan null, shiftDate today+3 → { 'Shift soon, no sheets', 'act' }; today+4 → { 'No sheets assigned', 'ask' }
test('Setup form not on file and No address are red', …);
test('Says they have sheets is limonite until assigned', …);
test('the gaps name what Lea needs on record, in order', …); // all null, synced → four sentences; moved ignores setupOnFile
test('report steps: count and back are skipped with the petition off', …);
test('got none and holding sheets goes to the blank sheets question', …); // signatures 0, holdsSheets → 'blank'
test('a skipped place step is not asked again', …); // after 'place' with every field null → 'back'; resumed with return_how set → past 'place' (PF16)
test('with the petition off, a skipped place step ends at thanks', …); // petitionOn false, after 'place' → 'thanks'
test('what happens next is worded from the sign-up answer', …); // the five lines of 5.6
test('no word in sheets.ts carries an em dash', …); // read the source; no U+2014
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/schedule/sheets.test.ts` → FAIL.
- [ ] **Step 3: Implement** with no database import.
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Sheet and report words: the line, the way back, the tag, the gaps"`

