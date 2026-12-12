# Dennis's final edits to the Volunteer Scheduling Page (2026-12-12)

Source: the VHQ Final Edits call with Dennis and Alex, 2026-12-12 10:15 (Granola). Deadline: live before the freeze, Sunday 2026-12-13 night. After that, bug fixes only.

## Already built, not merged

Branch `claude/volunteer-wording-2026-12-12` (commit `fe4dfbb3`, made after the call) already does these. The new work builds on top of it, so the two go live as one batch.

| Call item | Done there |
|---|---|
| "2:00 PM" read as an error in the after-shift band | Band now reads `How did your shift at <place> go?` then `It was <Weekday>, <Month day>, from <start> to <end>.` |
| `Book your next shift` | Booked screen and after-shift Thanks screen |
| Morning, Afternoon, Evening (singular) | Time of day filter labels |
| `Any` ward | Ward filter's first key |
| (Dom) Full shift shows `Full` alone | Day panel rows |

## Decision log

Workers build only rows marked Decided. Rows marked Ask wait for Dom.

| # | Decision | Status |
|---|---|---|
| D1 | Priority checkbox label: `Select here to show the campaign's priority shifts`. "Select", not "click", per Alex (accessibility). | Decided on the call |
| D2 | When the checkbox is on, the day panel's priority line reads `Only priority shifts are displayed below.` instead of `★ Priority shift: please consider these first.` When off, the current line stays. | Decided (Dom, 2026-12-12). Also: the checkbox itself moves out of the calendar column to the top of the day panel, above the date heading, where the legend goes (D3). |
| D3 | The legend moves out of the shift list to above the date heading, as its own block. | Decided on the call |
| D4 | Drop the spot circles on every row of the volunteer page. The row says it in words: `3 of 3 shifts open`. With no circles, the `taken` / `open, yours to pick` legend row goes too; only the priority row stays. | Ask: Dennis first asked for a two-column `Available for you` / `Already assigned` row, then agreed the circles go and said dropping the text above "might be fine". Decided (Dom, 2026-12-12): drop the circles and the taken/open row. |
| D5 | `spots` becomes `shifts` in what a volunteer reads on the booking page (`N of M shifts open`). Stored names, code and the workbook stay as they are. | Decided on the call. Also the sign-up page (`OpenSpots.svelte`) and the swap line (Dom, 2026-12-12). |
| D6 | The day heading reads `Saturday, December 12th`, not `Saturday 12th December`. Change only the volunteer page's `selectedWords`, not the shared `dayMonthWords` (eight other callers). | Decided on the call |
| D7 | Save my usual days shows `Saved` beside the button after a save. Today the message shows only in the page's flash line, which Dennis did not see. The summary line above the form (`Usually Tuesday, Thursday afternoon...`) becomes read-only chips, one per saved day and time, so it reads at a glance (Dom, 2026-12-12). | Decided |
| D8 | Clicking the priority checkbox keeps the scroll position. | Decided, low priority: drop it if it takes more than an hour |
| D9 | Calendar stars: no size change (every day has priority shifts). | Decided on the call |
| D10 | The picked tray (`src/lib/components/PickTray.svelte`, "1 shift picked") becomes easier to scan. Each picked shift is a small card: a date tile on the left (weekday over a large day number, like the calendar), then the time in bold on its own line, then the place on its own line, with the remove link small under it. The heading line reads `1 shift picked` with a second line saying what is next: `Not booked yet. Next, tell us if you need sheets.` Dennis also flagged this screen as placeholder wording. | Mockup first (Dom, 2026-12-12): a Neon worker makes it while D1 to D9 are built; build after Dom approves it. |

## Out of the app

- "(Sunday)" in place names comes from the workbook's Places titles. Clean up there, not in code.
- The top band copy (sheet pickup) and the "1 shift picked" step: wait for Dennis's text and annotated screenshots, due for the follow-up call tonight.
- ActBlue embed (Alex): not this app.

## Phase order and who does what

1. **Dom:** answered D2, D4, D5 (2026-12-12). D10 waits on the mockup.
2. **Worker `spreadsheet-dennis-edits`** (Gemini 4 Hydrogen, high), on a new branch `claude/dennis-final-edits-2026-12-12` cut from `claude/volunteer-wording-2026-12-12`: D1 to D9, with tests and a row per decision in `docs/decisions.md`. Files: `src/routes/(public)/v/[token]/+page.svelte`, `+page.server.ts`, `src/lib/schedule/priorities.ts`, `src/lib/components/PriorityLegend.svelte`, `src/lib/components/OpenSpots.svelte` (if D5 covers it), tests under `tests/routes/`.
   **Worker `spreadsheet-picktray`** (Gemini Neon, high, `AGY_MODEL=gemini-4-neon-high`), after worker 1 is reviewed, on the same branch: D10 only. It touches `PickTray.svelte`, the tray's `trayWords` data in `+page.server.ts` (split into date, time and place fields) and its tests. It waits for worker 1 because both edit `+page.server.ts`.
3. **This session:** read the diff, run `npm test`, `npm run check`, `npm run build` on the branch and on latest main, then check each edit by eye in Chrome on the test site.
4. **Dennis's copy from tonight:** a second, small task on the same branch after step 3.
5. **Dom:** one go-ahead for the batch (wording branch plus this branch), then merge and deploy before Sunday night.

## Review notes (2026-12-12, from the VHQ Orchestrator session, checked against git)

- The wording branch merged to main as #124 (`e022d9f3`) and is live. The worker's base `dc6c22b5` equals it, plus #123 (pickup fix), also live.
- That base also holds `311ba403`: D4 is already done (no circles, no taken/open line), and the pages already say shift, with the row reading `Room for N more`. D5's `N of M shifts open` replaces that.
- At review, check that the worker also: marks the decisions row "Volunteer pages say shift, not spot" (section `2026-12-12 volunteer page wording`) as replaced; updates the "Each shift:" line in `docs/superpowers/specs/2026-12-07-scheduler-calendar-and-sheets-board-design.md`; updates the two `pri-legend` ordering assertions and `legends(body)` count in `tests/routes/ownLink.test.ts`.
- Before shipping: merge `origin/main` first. Keep both appended sections in `docs/decisions.md`, then run the full gate.
