### Task 12f: The collect list, blank sheets back, and their Updates

**Files:**
- Modify: `src/lib/server/app/homeNumbers.ts` (`stillOut` rows carry `way` and `group`), `src/routes/(app)/petition/sheets/+page.server.ts`, `src/routes/(app)/petition/sheets/+page.svelte`, `src/lib/server/app/needs.ts`, `src/lib/schedule/needs.ts`, `src/routes/(app)/updates/+page.server.ts`
- Create: src/lib/components/ReportForm.svelte, src/routes/(app)/people/[key]/report/+page.server.ts and +page.svelte ("Enter <first>'s report", also a fold on the person page)
- Test: `tests/app/homeNumbers.test.ts`, `tests/schedule/needs.test.ts`, `tests/routes/app.test.ts`, `tests/routes/updates.test.ts`

**Interfaces:**
- Produces: `stillOut` rows gain `way: { how; where; when; who } | null`, `group: string` (shift plus where or who, so one pickup covers several), and `withRunner: string | null` ("with Alex", C2).
- Produces: on Who has sheets, after "Sheets to arrange (next 7 days)": "After shifts: signatures to collect · <n>" grouped by way back (9's rows and keys; "Sample Fair, Saturday: 3 people, about 85 signatures, all with Casey."), "Drop-offs to expect · <n>", "Blank sheets to collect · <n>" (C5).
- Produces: `NeedKind` gains `'reports'` ("Signature collection reports to chase") and `'collect'` ("Signatures to collect") in that order after `'sheets'`, and `'coming'` ("Sheets coming to you", only the signed-in member's items as Petition Keeper, each with "Got them from Alex", C2). Items: `report-missing:<booking>` (2 days, synced and moved; replaces `after:<shift>` for a shift whose bookings can report), `return-unsure:<booking>`, `pickup-unplanned:<booking>` (both replace `petition-held` for a person with a report), `blank-back:<booking>`, `blank-mismatch:<person>`, words as spec 8.4.
- Produces: "Enter <first>'s report" on the person page and at `/people/<key>/report?booking=<k>&from=<path>`, through `saveReport` and `saveWayBack`, guarded by `answerer` (PF29); mirror 403.

- [ ] **Step 1: Write the failing tests**

```ts
test('the collect list groups volunteers whose sheets went to one person', …);
test('signed sheets with a runner stay on the collect list as with Alex', …);
test('Drop-offs to expect and Blank sheets to collect list their rows', …);
test('report-missing replaces after for a shift whose bookings can report', …);
test('pickup-unplanned and return-unsure replace petition-held for a person with a report', …);
test('blank-back and blank-mismatch carry the spec words', …);
test('a keeper sees Sheets coming to you with Got them from Alex; another member does not', …);
test('Enter Finley\'s report works in synced and moved, and is refused in mirror', …);
test('mirror: the collect list has no keys', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/homeNumbers.test.ts tests/schedule/needs.test.ts tests/routes/app.test.ts tests/routes/updates.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Signatures back: the collect list by way back, blank sheets, and one Updates item per job"`

