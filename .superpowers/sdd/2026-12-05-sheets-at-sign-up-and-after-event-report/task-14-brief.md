### Task 14: The Pipeline page, its tab, the job dialog, and one line on Today

**Files:**
- Create: src/routes/(app)/pipeline/+page.server.ts and +page.svelte, src/lib/components/StopDisc.svelte, src/lib/components/JobDialog.svelte, src/lib/components/jobLink.ts (`isJobLink`, PF23), tests/routes/pipeline.test.ts, tests/components/jobDialog.test.ts
- Modify: `src/routes/(app)/+layout.svelte` (the Pipeline tab after Schedule, organizers only), src/lib/server/app/pipeline.ts (Task 13a; adds `pipelineLate`, PF24), `src/routes/(app)/schedule/+page.server.ts` (loads `pipelineLate` beside the tiles), `src/lib/components/TodayBoard.svelte`, `src/routes/(app)/petition/plan/+page.server.ts` (a `from` return)
- Test: `tests/app/today.test.ts`, `tests/components/todayBoard.test.ts`

**Interfaces:**
- Produces: `/pipeline?stop=<n>&scope=week|everyone&all=1`, `organizer` guard (a viewer gets 403). The page of 10.1: the first line (Dom's words), "This week" and "Everyone", the track of stop dropdowns in a well (each `<details name="stops">` whose `<summary>` is a raised key with its disc, name, count, "Next: <next>" and, in red with a red dot, the late count; open: the people count, the paper, the fix line with "Show the <n>", the three longest waits (late ones in red with the word "late"), "and <n> more", and "Open stop <n>: all <count> people" or "See all <count> below"), the listed stop `aria-current` and open, the dashed loop ("From 7, back to 2: 5 people to book again. Someone who books again starts over at Volunteer assigned."), the open stop's heading and rows (6, then "Show <n> more"), the stop 2 fold, and the closing line with "Go to 3, Sheets assigned to volunteer". On a phone the track stacks.
- Produces: `StopDisc.svelte` props `{ n: number; name: string; sm?: boolean }`, one color (`--accent-fill`, `--accent-on-fill`, G1), accessible name "Stop 2, Volunteer assigned".
- Produces: `isJobLink(a: { href: string; target: string; dataset: { job?: string } }, origin: string): boolean` (PF23), pure, in src/lib/components/jobLink.ts: true only for a link with `data-job`, same origin, no `target`, and never `tel:`, `sms:` or `mailto:`. The dialog decides by it alone, never by a key's label.
- Produces: `JobDialog.svelte`: a component the layout mounts once. It catches a click when `isJobLink` is true, uses SvelteKit shallow routing (`pushState` with the page's data from `preloadData`), and shows a modal `<dialog>` through the native `showModal()`, which gives Escape and keeps focus inside (PF23); it has the job's title and a Close key, the backdrop closes it, and it is full screen under 40rem; the job's form uses its own `enhance`, so a `fail()` message shows in the dialog; Save closes it, calls `invalidateAll`, and shows the "moved to" line as a toast. Without script the link opens the page and its save returns to `safeBack(from, ...)`.
- Produces: `todayBoard` keeps returning `Tile[]` (PF24). `pipelineLate(db: Db, group: Group, now: Date): Promise<number>` in src/lib/server/app/pipeline.ts counts the people late anywhere on the line; the schedule page loads it beside the tiles, and `TodayBoard.svelte` takes it as a prop for the panel's foot line "11 people have waited too long somewhere on the line." with "Open the pipeline", or "Everyone on the line is on time. Open the pipeline". Nothing else on the panel changes.

- [ ] **Step 1: Write the failing tests**

```ts
test('the Pipeline tab shows for organizers after Schedule', …);
test('seven stops in order, each a dropdown, one open at a time, without script', …);
test('an open stop shows its people, paper, gaps, three longest waits and N more', …);
test('a dropdown row that needs a giver carries its key; other rows carry none', …); // G10
test('the loop line and the closing line read as the spec', …);
test('the open stop is pressed in; default is the stop with most late, else 2', …);
test('a job saved from the Pipeline without script returns to /pipeline?stop=n', …);
test('mirror: no keys; each row says Change it in the workbook', …);
test('a viewer cannot open the pipeline', …); // 403
test('the Today panel gains one line and nothing else', …); // todayBoard still returns Tile[]; pipelineLate loads beside it (PF24)
// tests/components/todayBoard.test.ts
test('the foot line counts the late people, or says everyone is on time', …);
// tests/components/jobDialog.test.ts (svelte/server render and pure calls; no jsdom, PF23)
test('isJobLink is true only for same-origin data-job links, never tel:, sms: or mailto:', …);
test('the dialog markup holds a dialog element, the job title, a Close key and the job form', …);
// Escape, focus kept inside and a fail() message shown inside come from the native dialog and the form's enhance; Task 16's preview checks them at 390 px.
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/routes/pipeline.test.ts tests/components/jobDialog.test.ts tests/app/today.test.ts tests/components/todayBoard.test.ts` → FAIL.
- [ ] **Step 3: Implement** following the mockup where it matches the spec. Classes and tokens only; no hex. No sideways scroll at 390 px. Add no dependency: no jsdom (PF23).
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Pipeline page: seven stops, who waits at each, jobs in a dialog"`

