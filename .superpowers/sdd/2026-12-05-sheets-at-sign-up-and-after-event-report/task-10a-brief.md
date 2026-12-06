### Task 10a: What volunteers said about a place

**Files:**
- Modify: `src/lib/server/app/places.ts` (`placeDetail` gains `said`), `src/routes/(app)/places/[key]/+page.svelte`, `src/lib/server/app/updates.ts` (a suggested place is a feed line)
- Test: `tests/app/places.test.ts`, `tests/app/updates.test.ts`

**Interfaces:**
- Produces: `placeDetail(...).said: { name: string; date: string; busy: string | null; goBack: string | null; note: string | null }[]`, the last 5 reports at the place, newest first, shown as "What volunteers said" (6.3).
- Produces: an Updates feed line "Finley suggested a place: near the Sample library." per report with `places`; not an item (8.4).

- [ ] **Step 1: Write the failing tests**

```ts
test('a place page lists the last five reports about it', …);
test('a suggested place is a feed line, not an item', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/places.test.ts tests/app/updates.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Places: what volunteers said, and suggested places on Updates"`

