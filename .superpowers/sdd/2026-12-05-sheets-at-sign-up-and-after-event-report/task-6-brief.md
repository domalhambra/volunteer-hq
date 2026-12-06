### Task 6: The volunteer's sheets screens

**Files:**
- Create: src/routes/(public)/v/[token]/sheets/+page.server.ts and +page.svelte
- Modify: `src/routes/(public)/v/[token]/+page.server.ts` (the `take` redirect; each shift's line), `src/routes/(public)/v/[token]/+page.svelte`, `tests/components/restyle.test.ts` (the sheets page joins `ONE_PER_STATE`, PF26)
- Test: `tests/routes/personLinks.test.ts`, `tests/components/restyle.test.ts`

**Interfaces:**
- Consumes: `saveSheetPlan`, `saveReturn`, `plansFor` (Task 5); `sheetLine`, `returnLine`, `returnDefault` (Task 2).
- Produces: `/v/<token>/sheets?booking=<k>&booking=<k>&step=has|details|back`. The load checks each booking is this person's and holds a spot, else 404 "That shift is not yours."; petition off or mirror → 404. Actions `has`, `details`, `back`, each a POST redirecting to the next step; `back` and "Skip this" redirect to `/v/<token>?done=<words>` with "Thank you. Sheets: …" from `sheetLine` and `returnLine`. Words exactly as spec 5.2 (S1, S2 variants, S3, the several-spots wording, "Our record says you have 10 sheets.").
- Produces: after a successful `take` with the petition on, a 303 to the sheets screen for the bookings just made.
- Produces: each shift on "Your shifts" shows `sheetLine` and a row key "Change", or "Tell us about sheets" with no plan.

- [ ] **Step 1: Write the failing tests**

```ts
test('taking spots with the petition on goes to the sheets question', …); // 303 /v/<t>/sheets?booking=…
test('the question offers the answers, printing only when allowed', …);
test('the answers are row keys and the screen has no primary', …);
test('a volunteer with sheets on record sees the count first', …);
test('a drop-off prefills the address on People and requires one', …); // 400 "We need an address to bring them to."
test('By when is filled with the shift day', …);
test('the way back is preselected from the answer', …); // dropoff → "Pick them up from me at 12 Sample St NE" checked
test('Skip this saves the answer without a way back', …);
test('after Save the own link says what happens to the sheets', …);
test('another person\'s booking key is refused', …); // 404
test('synced: the screens work and write nothing to the workbook', …);
test('mirror: the sheets page is not found', …);
test('the page shows no other volunteer\'s name', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/routes/personLinks.test.ts` → FAIL.
- [ ] **Step 3: Implement.** Row keys are `Button variant="row"` submits with `name="has"`. Each step's title names the step. No sideways scroll at 390 px. The one `+page.svelte` holds every step, so it has more than one `variant="primary"` in its source: add `src/routes/(public)/v/[token]/sheets/+page.svelte` to `ONE_PER_STATE` in `tests/components/restyle.test.ts` (PF26); each step still shows one.
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Own link: ask about sheets after booking, with the way back filled in"`

