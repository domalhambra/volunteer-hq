### Task 10: The volunteer's report screens

**Files:**
- Create: src/routes/(public)/v/[token]/report/+page.server.ts and +page.svelte
- Modify: `src/routes/(public)/v/[token]/+page.server.ts`, `src/routes/(public)/v/[token]/+page.svelte`, src/routes/(public)/v/[token]/sheets/+page.server.ts (Task 6; reads `has=have` to preselect Has sheets, PF29), `tests/components/restyle.test.ts` (the report page joins `ONE_PER_STATE`, PF26)
- Test: `tests/routes/personLinks.test.ts`, `tests/components/restyle.test.ts`

**Interfaces:**
- Produces: `/v/<token>/report?booking=<k>&step=went|count|place|back|blank|thanks`, the words of spec 6.2 exactly, each screen under the quiet label "Your signature collection report" (N1). Actions `went`, `count`, `none`, `place`, `back`, `blank`, `places`, each a POST redirecting to the step `reportNext` gives with the step just posted as `after` (PF16); "Skip this" on the place screen posts `place` with nothing. R4 rows: pickup (with "When is a good time? (a guess is fine)"), one per drop spot, "I'll hand them to <member> at the shift" per member, "I already gave them to someone", "Keep them for my shift on <day>" (only with a later booking), "Not sure yet"; preselected from the plan (P3; the sign-up "hand to the organizer" defaults to the member row). `thanks` shows the summary, "What happens next" (`wayBackWords`), Go again (up to 3: the same place first when `go_back` is yes or maybe, then the fit rule) with "Take this spot" row keys posting to the own link's `take` (when the sheets were kept, the redirect to the sheets question carries `has=have`, which the sheets page's load reads to preselect Has sheets), the primary "Pick your next shift" (or "Your next shift" and "See your shifts" when one is ahead), and "Know a good place to petition?".
- Produces: on `/v/<token>`, while `reportDue` is not empty, the first panel "How did it go at <place> on <day>?" with "Tell us how it went" (its filled key is chosen in Task 12b; until then it is the primary and the open spots key is outlined).
- Produces: a locked report shows "Picked up on Sunday. Thank you." and no edit (R6).

- [ ] **Step 1: Write the failing tests**

```ts
test('the own link leads with How did it go when a report is due', …);
test('each screen carries the label Your signature collection report', …);
test('Yes, I went then the counts then the place then the way back', …);
test('No, I couldn\'t go asks about held sheets and ends with Sorry you couldn\'t make it', …);
test('the way back is preselected from the sheets plan', …);
test('Keep them for my shift shows only with a later booking', …);
test('the thank-you page names no other volunteer', …);
test('Go again offers the same place first when worth going back', …);
test('a spot taken from Go again goes to the sheets question with Has sheets preselected when sheets were kept', …); // 303 …/sheets?booking=…&has=have
test('Skip this on the place screen is not asked again on return', …); // PF16
test('synced: the report works and With circulator is queued', …);
test('mirror: the report page is not found', …);
test('a locked report is read only', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/routes/personLinks.test.ts -t "report|How did it go|Go again"` → FAIL.
- [ ] **Step 3: Implement.** No sideways scroll at 390 px. Add `src/routes/(public)/v/[token]/report/+page.svelte` to `ONE_PER_STATE` in `tests/components/restyle.test.ts` (PF26); each step still shows one primary.
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Own link: How did it go, one question at a time, ending with the next shift"`

