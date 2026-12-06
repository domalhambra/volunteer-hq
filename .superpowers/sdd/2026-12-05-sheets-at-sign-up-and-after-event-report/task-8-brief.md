### Task 8: Who has sheets starts with sheets to arrange; the delivery gate; Updates

**Files:**
- Modify: `src/lib/server/app/petition.ts` (`petitionState` adds `toArrange`; `planRun` gate; `petitionNeedsFrom` drops `petition-deliver` for people with a booking), `src/routes/(app)/petition/sheets/+page.server.ts`, `src/routes/(app)/petition/sheets/+page.svelte`, `src/lib/server/app/needs.ts`, `src/lib/schedule/needs.ts`, `src/routes/(app)/updates/+page.server.ts`
- Create: src/routes/(app)/petition/giver/+page.server.ts and +page.svelte (the job page that names a giver: "Choose who hands Jules the sheets", synced "Sheets are assigned" and "Sheets are ready for Jules"; guarded by `answerer`, PF29)
- Test: `tests/app/petition.test.ts`, `tests/schedule/needs.test.ts`, `tests/routes/app.test.ts`

**Interfaces:**
- Produces: `petitionState(...).toArrange`: bookings in the next `LATE.arrangeDays` days (pencilled included, S17) whose sheets are not assigned, soonest first, each `{ bookingKey; personKey; name; shift; tag; returnLine; gaps: string[]; late: boolean }` (late within `LATE.sheetsSoonDays`).
- Produces: `planRun` refuses a delivery whose `sheetsGaps` is not empty: `{ ok: false, why: 'Not yet: Rowan has no address on file. Add it, or ask Rowan.' }` (the first gap, named). `logHandoff` is never refused.
- Produces: the sections, above the holders: "Sheets to arrange (next 7 days) · <n>" with the 3-day late rows in red; the rest come in Task 12f. Runner stock never among holders (wired in Task 12a). Synced rows keep "Sheets are assigned" and "Sheets are ready for <first>" (posting to the giver page), and a row the app wrote shows "The app wrote this on the Sheet log: Rowan Example, Dec 7" (G24). Words to type only for Delivered on: "When the sheets reach Rowan, type Delivered on on Rowan's Sheet log row."
- Produces: `NeedKind` gains `'sheets'`, heading "Sheets to arrange (next 7 days)" after "Answers to record"; items `sheets-none:<booking>` ("Robin has no sheets assigned for Monday at the Mock Community Center.", keys "Ask Robin about sheets", "Answer for Robin"; red within 3 days) and `sheets-unlogged:<person>` ("Avery says they have about 20 sheets. None are on the record.", keys "Yes, Avery has 20", "See Avery's details"). `sheets-none` replaces `petition-deliver` for a person with a booking (G20); in synced, a waiting Sheet log request with Who delivers or Plan to deliver filled counts as planned for `petition-deliver`.
- Produces: `/petition/giver?booking=<k>&from=<path>`, guarded by `answerer` (PF29): a choice of runners (synced), drop spots and members, and a day; posts to `markAssigned`; redirects to `safeBack(from, '/petition/sheets')`.
- Produces: "Plan the drop-off" on a row with an open run links `/petition/plan?fill=<runId>` (PF13; `run=` stays the words for the runner).

- [ ] **Step 1: Write the failing tests**

```ts
test('sheets to arrange lists the next 7 days, pencilled included, soonest first, red within 3', …);
test('planning a delivery with no address is refused and says what is missing', …);
test('logging a handoff with no address is saved and flagged on the person page', …);
test('a missing return plan does not block a delivery', …); // amber "No return plan yet"
test('sheets-none replaces petition-deliver for a person with a booking', …);
test('synced: a waiting Sheet log request with Who delivers filled is planned', …);
test('a Has sheets claim with none on record is an Updates item, never a handoff', …);
test('Updates and Who has sheets name the window alike', …); // both "Sheets to arrange (next 7 days)"
test('mirror: the page has no arrange keys', …);
test('synced: rows say what the app wrote on the Sheet log and offer Sheets are assigned', …);
test('moved: Plan the drop-off opens the plan form with the open run', …); // href includes fill=<runId>, never run= (PF13)
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/petition.test.ts tests/schedule/needs.test.ts tests/routes/app.test.ts` → FAIL.
- [ ] **Step 3: Implement.** The holders and planned runs keep their markup below (spec 8.3).
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Who has sheets starts with sheets to arrange; no delivery without Lea's record"`

---

## Phase C: The report, and getting signatures back

