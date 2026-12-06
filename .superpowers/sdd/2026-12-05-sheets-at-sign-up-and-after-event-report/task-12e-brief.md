### Task 12e: Recommend someone else (G18)

**Files:**
- Modify: src/lib/server/app/runner.ts, `src/routes/(public)/v/[token]/+page.server.ts`, `src/routes/(public)/v/[token]/+page.svelte`, `src/lib/server/app/needs.ts`
- Test: tests/app/runner.test.ts, `tests/routes/personLinks.test.ts`

**Interfaces:**
- Produces: `recommend(db, orgId, byPersonKey, runId, who: { personKey: string } | { name: string; phone: string | null }, note: string | null)`: one `run_suggestion` row; asks and books nobody.
- Produces: `closeSuggestion(db, orgId, by, id, how: 'made-runner' | 'added' | 'not-now')`; "Make Morgan the runner" fills the run's runner as Choose who picks up would.
- Produces: on each open run, "Recommend someone else" beside "I'll take it": a `<details>` pop-up without script with the group's runners nearest first, or "Someone else" with a name, a phone and a note, and "Send to your organizer".
- Produces: item `run-suggested:<suggestion>` "Alex recommends Morgan Fixture for Jordan's pickup." with "Make Morgan the runner" and "Call Morgan", or for a write-in "Add Sam as a person" and "Call Sam"; `recommendedFor(db, orgId, runId)` for the Pipeline row's "Alex recommends Morgan".

- [ ] **Step 1: Write the failing tests**

```ts
test('a recommendation reaches Updates and asks nobody', …); // no runner set, no message
test('Make Morgan the runner fills the run and closes the suggestion', …);
test('a write-in is not a person until the organizer adds them', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/runner.test.ts tests/routes/personLinks.test.ts -t "recommend"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Runners can recommend someone else; the organizer decides"`

