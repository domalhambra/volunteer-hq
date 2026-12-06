# Task 12a report: A runner's own link

Status: DONE_WITH_CONCERNS
Worktree: /home/user/volunteer-hq/.claude/worktrees/agent-a59c6b01241b25ee2, branch worktree-agent-a59c6b01241b25ee2 (BASE 1d67404)
Commit: 7bc79a1 Runners: their own link, what they carry, their runs and the runs near them

## What was built

- `src/lib/schedule/handoffs.ts` (pure leaf): the two ledgers (C3, PF11).
  - `isStockRow` is a row where `person_key === runner_key`, except "Own shift, from stock".
  - `ownRows` returns the volunteer ledger.
  - `sheetsOutFrom` now reads only `ownRows`, so every caller (holders, stop inputs, schedule tags, the person page, `/after`, `gaveWithGap`) leaves a runner's stock out.
  - `runnerStock(rows, runnerKey)` adds stock rows with effect out. It subtracts stock rows with effect back or away, "Own shift, from stock", and deliveries to other people that carry the runner's key. Signed rows never count.
- `petition.ts`:
  - The holders loop uses `ownRows`, so `lastDrop` and `back` skip stock rows.
  - `ownSheetsOut` is now plain `sheetsOutFrom`. Receipts therefore bring back a runner's own-shift sheets that came from stock; the old `runner_key !== personKey` filter dropped those.
  - The G8 giver naming is pulled out of `planRun` into the exported `nameRunnerGiver`, so `takeRun` shares it. `planRun` behaves the same as before.
- `report.ts` `holdsSheets`: the same one-line change (it had the same filter).
- New `src/lib/server/app/runner.ts`:
  - `runnerStock` (re-exported), `openRunsNear`, `takeRun`, `gotItIllGo`, `carrying`, `stockAfter`, `fromStock`.
  - Also `myRuns`, `cantDo`, `keeperLine`, `placeWords`, `keeperSpot`, `nearness`, `streetOf`, `formatDay` ("Fri Dec 11").
  - Imports run one way: runner.ts imports petition, volunteer, settings and homeNumbers; none of them import runner.
- The own link (`/v/[token]`): runner sections show only when the group is moved, the petition is on and the person has `can_run_sheets`.
  - Order: Your shifts (banded), What you're carrying, Your runs, Sheets to move near you.
  - Every heading is a `plate band`: azurite wash with an azurite edge (`--accent-fill`), and space above.
  - What you're carrying: the blank badge and signed badges (graphite edge, `--section-800`), plus the keeper line verbatim.
  - Your runs: each run shows its stock line (green, or limonite when short), "Got it, I'll go", Done (with counts) and "I can't do it".
  - Sheets to move near you: the four-part map (the runner's part shaded, open runs per part) and "I'll take it" on each open run.
  - Your shifts gets "Use sheets from my stock" while the runner holds stock.
  - Actions: `takerun`, `going`, `cantdo`, `rundone`, `fromstock`. They answer 404 outside a moved group with the petition on, and 403 for anyone not a runner.
  - The keeper is the first drop spot whose taker is on the team: first name, and the spot in a sentence ("Campaign office" reads "the campaign office").
- Saves are tracked with `by volunteer:<key>`, so they show on Updates with Undo. The take line reads "Alex Sample took the delivery to Rowan E., Dec 9."

## Tests (TDD)

RED, first set: `npx vitest run tests/app/runner.test.ts` failed because the runner module did not exist yet.

RED, ledger rule: I reverted `sheetsOutFrom` to the old rule and ran `npx vitest run tests/app/runner.test.ts -t ledger`. Two tests failed:
- "runner stock is its own ledger and never a holder": expected 60 to be 0.
- "a runner's own shift takes sheets from stock": expected 80 to be 20.

RED, route: `npx vitest run tests/routes/personLinks.test.ts -t "runner's own link"` gave 11 failed.

GREEN:
- `npx vitest run tests/routes/personLinks.test.ts tests/app/runner.test.ts tests/app/petition.test.ts tests/app/report.test.ts tests/app/after.test.ts`: 5 files, 233 passed.
- `tests/app/schedule.test.ts`, `people.test.ts`, `sheetPlan.test.ts`, `homeNumbers.test.ts`: 111 passed.
- The new petition test "the two ledgers ... (PF11)": passed. It shows a stock row is never sheets out, own-from-stock is, and the organizer's receipt brings back 15, not the stock.

New tests:
- `tests/app/runner.test.ts`: 10 tests.
- `tests/routes/personLinks.test.ts`: 11 tests, covering section order and bands, the carrying keeper line, stock lines and keys, the open list with no name or number, take once, the 403, Got it, I can't do it, Done, from stock, and synced/mirror.
- `tests/app/petition.test.ts`: 1 test.

Check: `npm run check` in this worktree cannot resolve `$types`. `node_modules` is a symlink, so `$app/tsconfig`'s relative `rootDirs` point at the main checkout. I ran svelte-check with a temporary tsconfig whose `rootDirs` point at the worktree: 1268 files, 0 errors, 0 warnings. The temporary file was deleted and not committed.

Not run: the full `npm test` and `npm run build`, per the lane rule (the controller runs them after merging).

## Concerns and choices

1. **"I can't do it" is a minimal `cantDo` in runner.ts.** It clears the runner, runner_key and runner_knows, and clears the giver on plans that named this runner, in one batch with Undo. Nothing is deleted. Task 12c owns the red `run-dropped` item and should extend this function rather than add a second one.
2. **Done on Your runs uses `finishRun`.** A pickup asks for a sheet count and a signature count. Task 12d changes the pickup words and adds `taken`.
3. **One filled key (G21) is left to Task 12b.** All runner keys use the `row` variant.
4. **"Your sheets" (G14) is not built.** It belongs to Task 12c, and its section slots between Your shifts and What you're carrying.
5. **`openRunsNear` lists:**
   - deliveries dated today or later;
   - pickups of any date, since the signatures are still out;
   - never the person's own runs.

   The street comes from the run's `where_text` when it reads as an address, else the home address, with the house number and unit removed. If there is no street, the words name the part of town.
6. **`fromStock` does not refuse a count above the stock.** The record may lag, and short is a note (G12). It refuses a count below 1, someone else's booking, and anyone not a runner.
7. **`takeRun` refusals:**
   - a run that is taken, done, flagged, or the taker's own gets "Someone took that one first.";
   - an unknown run returns null (the route answers 404).
8. **No organizer screen logs stock to a runner yet.** Tests insert the stock row directly (`person_key = runner_key = runner`).
9. **The worktree check issue above** (the shared `node_modules/$app` tsconfig) affects every worktree lane, not only this one.
10. **The report file is here, at the worktree root, uncommitted.** Writing to the shared sdd folder was refused.
