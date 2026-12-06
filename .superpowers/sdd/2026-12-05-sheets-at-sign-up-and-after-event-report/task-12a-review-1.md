# Task 12a review 1 (commit 7bc79a1 on base 1d67404)

### Spec Compliance
- ✅ Spec compliant, with one section left to Task 12c on purpose. The two ledgers (C3, PF11), `runnerStock`, `openRunsNear`, `takeRun`, `gotItIllGo`, `carrying`, `stockAfter`, `fromStock` and the runner sections on the own link are all built, with the brief's ten tests plus extras.
- Deferred, not a finding: "Your sheets" (G14) between Your shifts and What you're carrying. Plan Task 12c ("Your sheets for <day>", plan line 869) builds it. Report concern 4 says so.
- ⚠️ Cannot verify from diff: the 18px body text and 36px controls on the new fields and badges. They use the shared `Button` and the page's existing type scale, so they probably meet the rule, but the diff cannot show it. Also not verifiable: `npm test`, `npm run check` and `npm run build` on the merged tree. The report ran svelte-check only with a temporary tsconfig and did not run the full suite or the build.

Checks run (read-only, one per named risk):
- Ledger callers. Grepped `sheetsOutFrom`, `isDrop`, `isPick` and `handoffEffect(` across `src/`.
  - Holders (petition.ts:351), stop inputs (petition.ts:178, 220; schedule.ts:127), `/after` (after.ts:105), `ownSheetsOut` (petition.ts:862) and `holdsSheets` (report.ts:60) all go through `sheetsOutFrom`, which now applies `ownRows`. The Pipeline's `sheetsOut` therefore excludes stock rows and includes "Own shift, from stock".
  - Three readers still see stock rows. See Minor 1.
- Receipts.
  - `receiveSigned`: the new petition test covers it. Alex's own 15 from stock come back and his ledger reaches 0.
  - `keeperReceived` (petition.ts:966-1020) writes "Filled sheets turned in" with `person_key` = the volunteer and `runner_key` = the runner. That is never a stock row, and `runnerStock` ignores it because only an `out` effect on someone else's row counts. Stock is untouched and the volunteer's ledger comes back.
  - A runner cannot keeper-receive their own shift: there is no "with runner" row on themselves. Correct.
- Race and liveness in `takeRun` (runner.ts:394-413).
  - It runs inside `inGroup`, which is `db.transaction` plus `lockGroup` (history.ts:222-228).
  - It re-reads the run inside the lock and refuses when `run.runner` is set or `!openRun(run)`. `openRun` is `!done_at && isLiveRun(run)` (petition.ts:28), so cancelled or replaced runs are refused.
  - Race-safe, and refuses non-live runs.
- Privacy (C4).
  - `openRunsNear` emits only the street (house number stripped), the part of town, the date and the count.
  - The route's `near` mapping (+page.server.ts:728) passes only `id, words, when, sheets, near`.
  - Tests assert that no name, house number or "Apt" appears (runner.test.ts:1224; personLinks.test.ts:1384-1388).

### Strengths
- The ledger rule sits in one place, `src/lib/schedule/handoffs.ts` (`isStockRow`, `ownRows`), so every `sheetsOutFrom` caller got PF11 at once. The two ad hoc `runner_key !== personKey` filters went away, and that fixes a real bug: the old filter dropped "Own shift, from stock" from receipts.
- `nameRunnerGiver` is pulled out of `planRun` and shared with `takeRun`, so G8 has one implementation. Both write in the caller's batch, and one Undo reverses the take (tested at runner.test.ts:1246-1247).
- Imports run one way: runner.ts imports petition, volunteer, settings and homeNumbers; none of them import runner.ts.
- The route tests cover section order, the band count, 403 for non-runners, and 404 in synced and mirror.

### Issues

#### Critical
None.

#### Important
1. **Runner stock shows negative counts in real use.**
   - Where: `src/lib/server/app/runner.ts:498` (`blank: runnerStock(...)`) and `src/routes/(public)/v/[token]/+page.server.ts:705-706`.
   - Why it goes negative: no screen logs stock into a runner yet (report concern 8). But every delivery a runner finishes writes `runner_key` through `logDelivered` (petition.ts:801), and `runnerStock` subtracts it (handoffs.ts:71).
   - Result: any real runner who has delivered sees "-40 blank sheets" under What you're carrying. `stockAfter` then reads "Needs 25. You have -40. ..." (runner.ts:514), and the dev crowd's done deliveries show it too.
   - Fix: floor the count at 0 for display. Better, treat a stock that has never been logged as unknown. Add a test where a runner with no stock row finishes a delivery.
2. **The stock line names the keeper only when the runner is carrying signed sheets.**
   - Where: `src/routes/(public)/v/[token]/+page.server.ts:702` passes `carried.signed[0]?.keeper ?? null` to `stockAfter`.
   - Result: a runner short on blank sheets who carries no signed ones is told "Get 5 more from your organizer first." G12 and the brief require the Petition Keeper ("Get 5 more from Dana first."), and `keeperOf` resolves Dana whatever is carried.
   - Why tests miss it: the route test (personLinks.test.ts:1377) only exercises the non-short line.
   - Fix: pass the keeper straight from `keeperOf` (export a `keeper(db, orgId)` next to `keeperSpot`), and add a short-run route test with no signed sheets.
3. **`rundone` swallows `finishRun`'s refusal and checks ownership outside the transaction.**
   - Where: `src/routes/(public)/v/[token]/+page.server.ts:773-779`.
   - Ownership is checked by `myRuns` before `finishRun` opens its own `inGroup`. `finishRun` re-checks only `openRun`, not `runner_key === person` (petition.ts:731-732).
   - Its result is discarded, so a null (the run was called off, or Done was pressed twice) still redirects to "The delivery is marked done."
   - In the gap, a run that an organizer reassigned can be finished by the old runner.
   - Fix: check the result and `fail(400)` on null. Move the runner check into the locked transaction: a `runnerKey` guard on `finishRun`, or a runner wrapper in runner.ts that uses `myRun` under `inGroup`.

#### Minor
1. Readers outside `sheetsOutFrom` still see stock rows. No screen creates stock rows yet, so these are latent:
   - `src/lib/server/app/report.ts:88`: a runner's stock returned (a `back` stock row) after their shift would read as the receipt that locks their own report.
   - `src/lib/server/app/exportBook.ts:271`: stock rows become Sheet log lines on the runner.
   - `src/routes/(app)/people/[key]/+page.server.ts:55`: "since" takes the latest stock drop.

   These should go through `ownRows`. The report's line "every caller ... leaves a runner's stock out" overstates the coverage.
2. `streetOf` (runner.ts:314-318) strips a unit only after a comma. "33 Test Ct SE Apt 2" yields "Test Ct SE Apt 2".
3. `openRunsNear` takes `area` and `near` from the volunteer's `home_quadrant` (runner.ts:356, 365) even when the street comes from the run's own `where_text` address. The two can disagree, and the volunteer's home part of town shows for a run held elsewhere.
4. `takeRun` lists only deliveries dated today or later, but does not refuse a past delivery when its id is posted directly (runner.ts:404).
5. The "Use sheets from my stock" form shows on every non-cancelled booking, past shifts included (+page.svelte:859).
6. A runner with no shifts gets the plain "You have no shifts coming up." card with no banded heading, so the sections do not all open with a band (+page.svelte:880).
7. `carrying`'s filter (runner.ts:489) treats any `back` row on the volunteer dated on or after the pickup as returning those sheets, including a receipt for a different stack. This is acceptable for now; 12d may refine it.

### Assessment
Task quality: Needs fixes
Reasoning: The PF11 ledger change is right and centralized, holders, receipts and Pipeline counts hold for own-shift-from-stock rows, and `takeRun` is race-safe and live-only. But real runners will see negative stock, the shortfall line drops the keeper's name, and Done can report success on a refused or reassigned run.
