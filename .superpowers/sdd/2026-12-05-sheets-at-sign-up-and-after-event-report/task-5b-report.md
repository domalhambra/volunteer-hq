# Task 5b report: Naming who gets the sheets to the volunteer (G8)

Status: DONE_WITH_CONCERNS (small; see Concerns)

Commit: 9fd4269 Naming the giver: a runner, a drop spot, a member, or their own sheets

## What I built

`src/lib/server/app/sheetPlan.ts`
- `Giver = { kind: GiverKind; who: string | null; day: string | null }`.
- `nameGiver` (internal, in the caller's transaction): refuses a missing giver ("Choose who gets <first> the sheets."), a day that is not ISO ("Pick the day."), a runner key of someone not marked `can_run_sheets` (or archived, or the person themself): 'That person is not marked "Can deliver and pick up petition sheets".', a drop spot not in `org.drop_spots` ("That drop spot is not on your list.", matched trimmed and case-blind, stored as the spot's own name), a member not on the team ("That member is not on your team.", stored as the lowercased email). Sets `assigned_at`, `assigned_by`, `giver_kind`, `giver` (person key, spot name, member email, null for own), `giver_day` on each plan given, one tracked line per plan in the save's batch. History: "Sample Tenants Union hands Casey the sheets." (first name, as the spec's "<first>"); own: "<first> prints their own sheets." when a plan is `print`, else "<first> has their own sheets.".
- `markAssigned(db, orgId, by, bookingKey, giver, opts?)`: mirror refused ("Change it in the workbook.") through `bookingsFor`; no plan refused ("Answer the sheets question first."); names the giver on every plan of the booking's stack (one batch, PF9); synced: `syncStack` then `flush` after commit. Giver `own` gives no Sheet log cells (`stackCells` already skips own, W9).
- `confirmOwn(db, orgId, by, personKey, count, opts?)`: mirror refused; count must be a whole number; the plans on the person's open stack get giver `own` through `nameGiver`; in moved, when a plan says `have`, one handoff "Blank sheets delivered" (other "Already had them", sheets = count, date today in the group's zone) in the same batch, history "Avery has 20 sheets of their own." Synced: app only.
- `opts: { now?, writer? }` as in Task 5's functions.

`src/lib/server/app/petition.ts`
- `insertHandoff(t, orgId, who, person, h)`: the one-row insert pulled out of `logHandoff` so it can take a batch; `logHandoff` now calls it (behavior unchanged).
- `planRun` takes `runId?`: with it, the person's open run (same person and kind, no runner, not done) gets runner, runner key, date, runner_knows, and where/sheets when given; the plans on the person's open stacks get giver `runner` (runner key, else the typed name), `giver_day` the run date; all one batch. Returns null for a non-uuid id or a run that is not that open run. `isRunId` exported.

`src/routes/(app)/petition/plan/+page.server.ts` and `+page.svelte` (PF13)
- `?fill=<runId>`: 404 unless it is this group's run with no runner and not done; kind, person, date, where and sheets come from the run; the run's date is added to the date choices and checked; a hidden `runId` posts to `planRun`. A failed fill save says "That plan is not on the list.". `?run=` unchanged (the words for the runner).

## Tests

- tests/app/sheetPlan.test.ts, describe "naming the giver (G8)": every key to stop 3 names a giver; mirror refuses; synced: naming a drop spot starts the stack on the Sheet log (S0009: Circulator, Sheets '40', Plan to deliver '2026-12-10', Who delivers 'Sample Tenants Union', Deliver to '12 Sample St NE', and the history line); synced: a runner's person key is a giver with no run (Who delivers 'Alex Sample', zero sheet_run); synced: Sheets are ready for Jules writes Volunteer picks up and the place; synced: Yes, Quinn prints their own sets the giver own and writes nothing; moved: Yes, Avery has 20 writes one Blank sheets delivered handoff, with Undo; Undo of naming the giver clears it (two plans, one batch, both cleared).
- tests/app/petition.test.ts: moved: planning the drop-off fills the open run (posted through the plan action with runId; one run, runner 'Alex Sample', both plans giver 'runner'); one Undo empties the run and clears the giver; a run that is not the person's open run is refused.
- tests/routes/app.test.ts: fill= opens the plan form prefilled from the open run (hidden runId, run date checked, where prefilled; a run with a runner 404s); run= still shows the words for the runner.

## TDD evidence

RED: `npx vitest run tests/app/sheetPlan.test.ts tests/app/petition.test.ts tests/routes/app.test.ts`
```
× every key to stop 3 names a giver ... TypeError: markAssigned is not a function
× (all 8 sheetPlan tests: markAssigned / confirmOwn is not a function)
× moved: planning the drop-off fills the open run: expected [ …, … ] to have a length of 1 but got 2
× one Undo empties the run and clears the giver: expected '<new id>' to be '<open run id>'
× a run that is not the person's open run is refused: expected { …(3) } to be null
× fill= opens the plan form prefilled ...
Failed Tests 12
```
GREEN: same command → `Tests 265 passed (265)`.

Full trio: `npm test` → `Test Files 76 passed (76)  Tests 1506 passed (1506)`; `npm run check` → 0 errors, 0 warnings; `npm run build` → done.

## Self-review

- Every write is tracked inside `inGroup`, through `forOrg`, one batch per save; no cell value logged; no em dashes; no hex; no UI keys added beyond the plan page (the Pipeline keys come later).
- Import direction: sheetPlan.ts imports petition.ts (`insertHandoff`); petition.ts imports nothing from sheetPlan.ts, so no cycle.
- `?fill=` with a non-uuid value 404s rather than reaching the database.

## Concerns

1. `markAssigned` with kind `runner` is allowed in a moved group too, which names a runner with no run. The spec says moved runners come through a planned run; the brief did not say to refuse it. Easy to refuse later if wanted.
2. `planRun` with a runId names the runner on every plan on the person's open stacks (not only the drop-off plans), matching "the plans of that person's stack".
3. `planRun` without runId still adds a run and names no giver, as before (the brief only asked for the fill path). A run with runner and date already counts as a giver in the stop rule.
4. `giver_day` is stored for every giver kind given a day, not only spots, since `stackCells` writes Plan to deliver from it for any giver.
5. The commit trailer uses the implementer-common lines (no model identifier), per CLAUDE.md.

## Fix report (review 1)

Commit: see `git log` (subject "Naming the giver: a moved group names a runner through a planned run; own sheets need a count")

1. `markAssigned` refuses kind `runner` when `appEdits(group.mode)` (moved): "Plan the drop-off to name a runner." Synced still takes a runner's person key with no run. Test: "moved: a runner is named through a planned run, not here". The unmarked-runner refusal check moved from the moved test into the synced runner test (now asserts the exact words).
2. `confirmOwn` refuses a count below 1 (and non-integers): "Type a number of sheets.", writing no handoff and no giver. Test: "confirming their own sheets needs a count of 1 or more" (0, -3, 2.5).

RED (fix stashed): `npx vitest run tests/app/sheetPlan.test.ts` → `Tests 2 failed | 34 passed (36)` (the two new tests).
GREEN: `npx vitest run tests/app/sheetPlan.test.ts tests/app/petition.test.ts` → `Test Files 2 passed (2)  Tests 92 passed (92)`; `npm run check` → 0 errors, 0 warnings. Full `npm test` not run, per the controller (one is running in the main checkout).
