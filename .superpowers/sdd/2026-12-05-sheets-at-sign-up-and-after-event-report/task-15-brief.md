### Task 15: The same marker across the site

**Files:**
- Create: src/lib/components/StopStrip.svelte, src/lib/components/NextStop.svelte
- Modify: `src/routes/(app)/people/+page.server.ts`, `src/routes/(app)/people/+page.svelte`, `src/routes/(app)/people/[key]/+page.svelte`, `src/routes/(app)/schedule/+page.svelte`, `src/lib/server/app/guard.ts` (`Flash` gains `next`), the actions that move people, and the job screens (Messages, Who has sheets, `/after`, Who to call), src/lib/server/app/pipeline.ts (Task 13a; `stopMove` lives here)
- Test: `tests/routes/app.test.ts`, `tests/components/controls.test.ts`, `tests/routes/frame.test.ts`

**Interfaces:**
- Produces: People rows: `StopDisc` beside the name, then the stop's tag; the row keeps its keys (Call, Text, Email, Place, After a call) and gains no key (G19). Person page: `StopStrip` (seven bars, five with the petition off; done filled, current taller) and "2 Volunteer assigned. Next: assign someone to give them sheets." with "See the pipeline"; the strip leads where it and the panel disagree.
- Produces: `Flash.next?: { n: number; name: string; words: string; href: string }`; `stopMove(db, group, personKey, before: number | null)`, in src/lib/server/app/pipeline.ts, gives "Rowan moved to 3 Sheets assigned to volunteer. Next stop: 14 waiting for a check-in." or "Rowan is still at 2 Volunteer assigned: no runner yet."; the toast shows them with "Go to <n>"; Undo stays.
- Produces: `NextStop.svelte` props `{ n; name; count; href }`, one quiet line "Next in the pipeline" at the foot of each job screen.

- [ ] **Step 1: Write the failing tests**

```ts
test('People shows the disc and tag, keeps its five keys, and adds none', …);
test('the person page shows the strip and the next step', …);
test('the schedule row shows the disc and the sheet tag', …);
test('a save that moves a person names the move and offers Go to 3', …);
test('a save that does not move a person says where they still are', …);
test('Undo after a move still works', …);
test('each job screen ends with Next in the pipeline', …);
test('the disc has an accessible name and is never a color-only signal', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/routes/app.test.ts tests/components/controls.test.ts tests/routes/frame.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "The stop marker on People, the person page and the schedule; every job points to the next stop"`

---

## Phase E: Delivery and docs

