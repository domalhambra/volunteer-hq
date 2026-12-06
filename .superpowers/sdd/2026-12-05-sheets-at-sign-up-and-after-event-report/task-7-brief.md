### Task 7: Sheet tags, the reminder's line, and Refill

**Files:**
- Create: src/lib/components/SheetTag.svelte
- Modify: `src/lib/server/app/schedule.ts` (each person on a shift carries `sheet: { words; tone } | null` with the petition on), `src/routes/(app)/schedule/+page.svelte`, `src/lib/schedule/messages.ts`, `src/lib/server/app/outbox.ts`, `src/routes/(app)/refill/+page.server.ts`, `src/routes/(app)/refill/+page.svelte`
- Test: `tests/app/schedule.test.ts`, `tests/schedule/messages.test.ts`, `tests/app/refill.test.ts`

**Interfaces:**
- Consumes: `sheetTag`, `sheetLine` (Task 2); `sheetsAssigned` (Task 2a); `workbookGivers` (Task 4c).
- Produces: `SheetTag.svelte` props `{ words: string; tone: Tone }`, a flat `.tag` with the tone's wash and ink from tokens.
- Produces: `reminder()` takes `sheets?: string | null`, the line of spec 7 after the shift block, worded by `reminderSheetsLine(plan, run, link)`: "Bring your petition sheets and a pen."; "Bring the sheets you printed."; "Pick up your sheets: <spot and day, else your organizer will text you where>." (PF18: the day is the plan's `giver_day`; no record holds a time of day); "Avery drops off 40 sheets at 12 Sample St NE on Thursday."; "We drop off sheets at 12 Sample St NE before your shift."; "Do you have petition sheets? Tell us here: <link>/sheets?booking=<key>"; mirror "Do you have petition sheets? Reply and tell us.". `placeReminder` gets no sheets line (H7).
- Produces: Refill's "on this shift" line shows each person's sheet tag after the status word (8.1).

- [ ] **Step 1: Write the failing tests**

```ts
test('the schedule day shows the sheet tag after the status word', …); // "Tentative" then "No sheets assigned"
test('no tag shows with the petition off', …);
test('a workbook giver makes the tag read as assigned', …);
test('the reminder says how sheets reach the volunteer', …); // pickup with giver_day Friday → "Pick up your sheets: Office front desk, Friday." (PF18)
test('with no answer the reminder asks, with the link only when there is one', …);
test('the place reminder carries no sheets line', …);
test('Refill shows each person\'s sheet tag on this shift', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/schedule.test.ts tests/schedule/messages.test.ts tests/app/refill.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Sheet tags on the schedule and Refill, and the reminder's sheets line"`

