### Task 7a: The person page's Petition sheets panel

**Files:**
- Modify: `src/routes/(app)/people/[key]/+page.server.ts`, `src/routes/(app)/people/[key]/+page.svelte`
- Create: src/lib/components/SheetsForm.svelte, src/routes/(app)/people/[key]/sheets/+page.server.ts and +page.svelte (the same form as a job page, for the dialog and for "Answer for <first>")
- Test: `tests/routes/app.test.ts`

**Interfaces:**
- Consumes: `saveSheetPlan`, `markAssigned`, `confirmOwn` (Tasks 5, 5b); `sheetLogDiffers` (Task 4c).
- Produces: the panel of spec 8.2 (petition on): one line per shift ahead (shift, tag, return line, its key); "What <first> has" with sheets out and since when, and "Gave sheets with no address on file" in red; "Avery says about 20. The record shows 40 out since November 28." when they differ; in synced, the Sheet log's giver and collector when they differ, with "the app planned Alex"; a dropped link shows "The app stopped writing to Rowan's stack" and "Link again" (wired in Task 12h). The fold "Answer for <first>" holds `SheetsForm`.
- Produces: actions `sheets` and `assigned` guarded by `answerer`; `confirm-own` guarded by `answerer` (moved writes the handoff, synced sets the giver). History "Answered for Finley by <member>". `/people/<key>/sheets?booking=<k>&from=<path>` renders the same form; its save redirects to `safeBack(from, '/people/<key>')`.

- [ ] **Step 1: Write the failing tests**

```ts
test('the panel lists each shift ahead with its tag, return line and key', …);
test('Answer for Finley saves a plan with the member as author', …);
test('the job page saves and returns to where it came from', …); // from=/pipeline?stop=2 → 303 there; from=//evil → /people/<key>
test('mirror: the panel has no keys and says Change it in the workbook', …);
test('synced: the panel shows the Sheet log\'s giver and what the app planned', …); // "the app planned Alex"
test('moved: Yes, Avery has 20 is one press with Undo; A different number opens the handoff form prefilled', …); // href /petition/handoff?person=…&kind=dropped-off&sheets=20
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/routes/app.test.ts -t "panel|Answer for|job page"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Person page: the Petition sheets panel and Answer for"`

