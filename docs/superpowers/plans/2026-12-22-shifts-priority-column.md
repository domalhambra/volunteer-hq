# Priority column on Shifts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A tick on a Shifts row puts that shift first in its day for every volunteer, whichever ward they picked, and replaces the ★ boxes on Home.

**Architecture:** The mirror reads an optional `Priority` checkbox column from Shifts and keeps one boolean per shift. Everything that asked the Priority data tab for a star asks that boolean instead. The workbook script and Home's formula make the same switch.

**Tech Stack:** SvelteKit, Drizzle on Postgres, Vitest, Apps Script (plain JS, tested in `node:vm` and `node --test`).

**Spec:** `docs/superpowers/specs/2026-12-21-shifts-priority-column-design.md`. Read it first; its rules 1 to 8 are the requirements.

**Who does what:** a worker does Task 1 (the app). The session that holds the Sandbox does Tasks 2 to 4. Task 1 never touches `apps-script/`, and Task 2 never touches `src/`.

## Global Constraints

- The header is exactly `Priority`, on the tab `Shifts`, and it is optional: a workbook without it reads as nothing ticked and is written without it.
- Migrations are additive only: the old code runs until the new build is live. The `priority_star` table stays in this change, unread and unwritten; dropping it is a later change.
- Never log a cell value. Fixtures are made-up rows only.
- No em dashes, no gendered pronouns, no hex outside `src/lib/styles/tokens.css`, pages work without JavaScript.
- No model identifier and no co-author line in a commit. Do not reformat existing files.
- `npm test`, `npm run check` and `npm run build` pass.

## Review Focus

1. A tick on a Cancelled or Rescheduled row only: the shift is not a priority. (Task 1)
2. A row whose shift was cleared but whose tick stayed: a new shift written there must start unticked. (Task 1 for the app's rows, Task 2 for the script's)
3. A ward picked where every shown shift is from another ward: the page says so. (Task 1)
4. A ticked shift that is full, with another ward picked: it stays hidden. (Task 1)
5. Boxes on hundreds of empty rows: new rows still land right under the list. (Task 4, on the Sandbox)

---

### Task 1: The app reads and shows the tick

**Files:**
- Modify: `src/lib/workbook/shape.ts`, `src/lib/workbook/tabs/shifts.ts`, `src/lib/workbook/match.ts`, `src/lib/workbook/read.ts`
- Delete: `src/lib/workbook/tabs/priorityData.ts` and its test, with every reader of the Priority data tab
- Modify: `src/lib/server/db/schema.ts` and a new generated migration; `src/lib/server/mirror/store.ts`, `src/lib/server/mirror/fetch.ts`
- Modify: `src/lib/schedule/priorities.ts`, `src/lib/schedule/spotFilter.ts`, `src/lib/schedule/ownLink.ts`, `src/lib/schedule/calendarMonth.ts`
- Modify: `src/lib/server/app/` `priorities.ts`, `schedule.ts`, `volunteer.ts`, `callList.ts`, `refill.ts`, `week.ts`, `pipeline.ts`, `book.ts`
- Modify: `src/lib/components/OpenSpots.svelte`, the pages under `src/routes/(public)/`, `src/routes/(app)/book/+page.server.ts`, `src/routes/(app)/week/+page.svelte`
- Test: the existing test file beside each

**Interfaces (produces):**
- `SHIFT_PRIORITY_HEADER = 'Priority'` in `shape.ts`, in Shifts' `optional` list.
- `ShiftRow.priority: boolean`; the matched shift's `priority: boolean`; column `shift.priority boolean not null default false`; `ShiftView.priority: boolean`.
- `priorityOfSpot(source: PrioritySource, placeName: string | null | undefined, ticked: boolean): PriorityKind`. `'star'` now means ticked on Shifts. `PrioritySource` loses `today` and `stars`; `starKey` goes.
- `PublicShift.shiftPriority: boolean`, beside `placePriority`. `isVolunteerPriority(s): boolean` is true for either.
- `VolunteerOrder.priority: boolean` becomes `rank: 0 | 1 | 2` (0 ticked on Shifts, 1 Places priority, 2 neither); `compareVolunteerSpots` sorts by rank, start, place.

- [ ] **Step 1: Failing reader tests.** One ticked row of three makes the shift `priority: true`. A tick only on a Cancelled row, or only on a Rescheduled row, gives `false`. No `Priority` column gives `false` and no problem.
- [ ] **Step 2: Implement the reader, the shift column and the mirror write,** and generate the migration. Run the workbook and mirror tests.
- [ ] **Step 3: Failing rule tests for `spotMatches`:** with `ward: 'Ward 7'`, a Ward 2 spot with `shiftPriority: true, open: 1` passes; with `open: 0` it does not; with `placePriority: true` alone it does not. With `tod: 'eve'`, a ticked 9:00 spot does not pass. With `pri: true`, either kind passes.
- [ ] **Step 4: Failing order test:** ticked on Shifts at 14:00, then Places priority at 09:00, then neither at 08:00.
- [ ] **Step 5: Implement both, on the Volunteer Scheduling Page and the sign-up page.** One group, `★ Priority shifts: please consider these first`, holds both kinds, ticked first. The calendar's priority mark and the badge treat both kinds alike.
- [ ] **Step 6: The empty ward line.** When a ward is picked, some shifts show and none is in that ward, show under the filters: `No open shift in Ward 7 matches your filters. These priority shifts are in other wards.` (the picked ward's name in place of Ward 7). Test it, and test that it is absent when one shown shift is in the ward.
- [ ] **Step 7: The organizer pages** pass `s.priority` to `priorityOfSpot`. Move their star tests from `priority_star` rows to `shift.priority`. The week page's line reads: `Priorities come from the Priority column on Shifts (★) and the Priority column on Places (◆) in the workbook.`
- [ ] **Step 8: The reopened spot.** `reopenRow` in `book.ts`: when Shifts has the column, the appended row carries the cancelled row's tick, and an unticked one writes FALSE, so a leftover tick on a reused empty row is cleared. It must land as a real checkbox value, not the text "TRUE". Test ticked, unticked and no column.
- [ ] **Step 9: Remove the Priority data reading** (type, parser, fixtures, tests, problems). Leave the table and `stop.ts` as they are.
- [ ] **Step 10: Full `npm test`, `npm run check`, `npm run build`, then commit.**

### Task 2: The workbook script

**Files:** `apps-script/spots/Main.js`, `apps-script/spots/Core.js`, `tests/appsScript/spots.test.ts` here; `Code.js` and `tests/priority.test.mjs`, `tests/code.test.mjs` in the private script folder.

- [ ] **Step 1: Failing tests.** A builder row writes `false` in Priority when the column exists; without the column nothing changes. A builder run leaves existing ticks as they are. A reopened spot copies the tick, true and false. A Shifts row whose Date and Location are both cleared loses its tick.
- [ ] **Step 2: Implement,** finding the column by its header.
- [ ] **Step 3: Remove** `togglePriority_`, `togglePriorityRow_`, `vhqSection4_`, their constants, the call in `vhqDispatchEdit_`, and their tests.
- [ ] **Step 4: Run both test suites and commit.**

### Task 3: The Sandbox workbook

- [ ] **Step 1: Take the Sandbox lock and back up** Shifts, Home section 4 and Priority data.
- [ ] **Step 2: Insert `Priority`** right after Automatic or Manual: checkboxes down the whole column with no values, a header note, no change to any other cell and no formula errors.
- [ ] **Step 3: Home section 4:** the star flag reads Shifts (any row of the date, time and place ticked, Cancelled and Rescheduled ignored); clear the ★ box column and its notes; correct the heading and notes; hide Priority data.
- [ ] **Step 4: Correct the Shifts column letters** in the guide cells and notes.

### Task 4: Prove it on the Sandbox

- [ ] **Step 1: Push the script** to the Sandbox and deploy the app branch there from a clean copy.
- [ ] **Step 2: Run every line of the spec's "Done when"** on made-up rows, in the sheet and on the page, with a look in Chrome.
- [ ] **Step 3: Clear the test rows,** set the lock back to FREE, and update `docs/handbook.md` and `docs/decisions.md`.
