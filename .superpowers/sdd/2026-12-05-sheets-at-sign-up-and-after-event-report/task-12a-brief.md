### Task 12a: A runner's own link (G6, G11, G12, G16, C3, C4)

**Files:**
- Create: src/lib/server/app/runner.ts, tests/app/runner.test.ts
- Modify: `src/lib/server/app/petition.ts` (holders and `sheetsOutFrom` read the two ledgers of PF11), `src/routes/(public)/v/[token]/+page.server.ts`, `src/routes/(public)/v/[token]/+page.svelte`
- Test: `tests/routes/personLinks.test.ts`, `tests/app/petition.test.ts`

**Interfaces:**
- Produces: the two ledgers (C3, PF11). Runner stock is the handoff rows whose `person_key` is the runner (stock moving in and out). A delivery from a runner to a volunteer carries `runner_key`: it counts on the volunteer's ledger (`person_key`) and comes off the runner's stock (`runner_key`). "Own shift, from stock" counts on both. Holders and `sheetsOutFrom` count each volunteer's rows by `person_key` and leave out a runner's stock rows (`person_key` equal to `runner_key`), so a runner's stock is never a holder and a volunteer a runner delivered to shows the sheets in hand.
- Produces: `runnerStock(handoffs, runnerKey): number`: blank sheets into the runner's stock less blank sheets out of it, by the rule above.
- Produces: `openRunsNear(db, orgId, personKey, today)`: runs ahead with no runner, the person's part of town first, then next part over, then across; each `{ runId; kind; date; words: string; street: string; area: string; near: 'same' | 'next' | 'across'; sheets }`, words like "Pick up signed sheets, Mock Ave NE" with no house number and no other volunteer's name (C4).
- Produces: `takeRun(db, orgId, personKey, runId)`: sets the runner once, in one transaction; refuses "Someone took that one first." and anyone not `can_run_sheets`; an Updates item for the organizer with Undo.
- Produces: `gotItIllGo(db, orgId, personKey, runId)`: sets `runner_knows` (G9's On the way).
- Produces: `carrying(db, orgId, personKey): Promise<{ blank: number; signed: { from: string; sheets: number; since: string; due: string; keeper: string | null }[] }>` (G11); `due` is the overdue days from the pickup.
- Produces: `stockAfter(runs, blank, keeper: string | null)`: each run ahead with the blank count left before it: "Needs 40. You have 60." (green) or "Needs 25. After Rowan's drop you have 20. Get 5 more from Dana first." (limonite). Short is a note, not a refusal (G12).
- Produces: `fromStock(db, orgId, runnerKey, bookingKey, sheets)`: "Own shift, from stock" for a runner's own shift (C3).
- Produces: on the own link of a `can_run_sheets` person in a moved group, sections in order: Your shifts, Your sheets, What you're carrying, Your runs (each with its stock line, "Got it, I'll go", Done, "I can't do it"), Sheets to move near you (the four-part map and "I'll take it"). Each section opens with a banded heading (azurite wash, azurite edge). Signed sheets carry "Bring the 10 signed sheets to Dana, the Petition Keeper, by Fri Dec 11. Dana is at the campaign office. They count as back when Dana says they arrived."

- [ ] **Step 1: Write the failing tests**

```ts
test('runner stock is its own ledger and never a holder', …); // Who has sheets holders exclude it; stopOf input sheetsOut 0
test('a runner\'s delivery puts the sheets in the volunteer\'s hands and takes them off the stock', …); // Alex delivers 40 to Rowan → Rowan sheetsOut 40, Alex stock −40 (PF11)
test('the open list shows the street and part of town, never a name or a house number', …); // "Pick up signed sheets, Mock Ave NE"
test('I\'ll take it sets the runner once; a second taker is told someone took it first', …);
test('a person not marked Can deliver and pick up sees no runner sections and cannot take a run', …); // 403
test('Got it, I\'ll go sets runner_knows', …);
test('What you\'re carrying shows blank and signed sheets, the signed with the keeper line', …);
test('each run shows the stock before it and asks for more from the keeper', …);
test('a runner\'s own shift takes sheets from stock', …);
test('synced and mirror own links show no runner sections', …);
```

- [ ] **Step 2: Run and see them fail.** `npx vitest run tests/app/runner.test.ts tests/routes/personLinks.test.ts tests/app/petition.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** `npm test` → PASS.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "Runners: their own link, what they carry, their runs and the runs near them"`

