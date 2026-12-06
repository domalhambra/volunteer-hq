# Task 7 report

Worktree: /home/user/volunteer-hq/.claude/worktrees/agent-a45df2f0b680090ca, branch worktree-agent-a45df2f0b680090ca, commit 1d8d230 (on base 8e1802c).

## Built
- `src/lib/components/SheetTag.svelte`: props `{ words, tone }`, flat `.tag` with tone classes (ready success, set azurite/link, ask limonite, act danger with a "! " prefix). Tokens only.
- `src/lib/server/app/schedule.ts`: `PersonOnShift.sheet: { words; tone } | null`. `describeShifts` fills it for bookings that hold a spot when `org.petition_on` (else null, no extra queries). Inputs to `sheetTag`: the booking's `sheet_plan`; `assigned` = `sheetsAssigned` with the plan's giver, any open run with a runner, `workbookGivers` (by booking key), and the volunteer ledger (`sheetsOutFrom` of the person's handoffs); `delivered` = ledger > 0 or a done delivery run; `hasAddress` = plan deliver_to or People home address; `setupOnFile` = person flag in a synced group, null otherwise.
- Schedule: `DayRow.svelte` shows the tag after the status word, organizers only; the viewer path in `schedule/+page.server.ts` sets `sheet: null`.
- `src/lib/schedule/messages.ts`: `reminderSheetsLine(plan, run, link)` with the seven lines of spec 7 (pickup uses giver_day, PF18; a drop-off with no runner reads "We drop off sheets at X before your shift."); `reminder()` takes `sheets`, placed after the shift block. `placeReminder` unchanged (H7). `link` is the full answer URL or null.
- `src/lib/server/app/outbox.ts`: `reminders()` builds the line per person when the petition is on: link form `<person link>/sheets?booking=<encoded key>` only when the group can change (moved/synced), else the mirror "Reply and tell us."
- Refill: `+page.server.ts` adds `onShift` (key, short, status, sheet) beside the unchanged `state` string; `+page.svelte` renders "Lane M. is tentative [tag]." per person, falling back to `state` when nobody is on the shift.

## Tests
- tests/schedule/messages.test.ts (+4), tests/app/schedule.test.ts (+5), tests/app/refill.test.ts (+1), tests/app/outbox.test.ts (+3, beyond the brief).
- RED: `npx vitest run tests/schedule/messages.test.ts` failed 3 (reminderSheetsLine missing); `npx vitest run tests/app/schedule.test.ts` failed 5 (sheet undefined). The Refill test was written in the same step as the implementation, so I did not observe it fail separately.
- GREEN: messages 10 passed; schedule 13 passed; refill 32 passed; outbox 9 passed. Also ran tests/routes, people, petition, today, styles, words, docs (18 files, 452 passed) and tests/schedule + components/month (150 passed). Full `npm test` not run (shared CPU, per the worktree rule).
- `npm run build`: passes.
- `npm run check`: in this worktree svelte-check cannot resolve `./$types` for any route (288 errors, all `./$types` or the implicit-any/unknown errors that cascade from it, in every route including untouched ones). No error is of any other kind. Three fixtures that build `PersonOnShift` (month, needs, personWords tests) gained `sheet: null`, which cleared the real type errors the new field caused. Please run `npm run check` in the main checkout after the merge.

## Files changed
src/lib/components/SheetTag.svelte (new), src/lib/components/DayRow.svelte, src/lib/schedule/messages.ts, src/lib/server/app/outbox.ts, src/lib/server/app/schedule.ts, src/routes/(app)/refill/+page.server.ts, src/routes/(app)/refill/+page.svelte, src/routes/(app)/schedule/+page.server.ts, tests: app/outbox, app/refill, app/schedule, components/month, schedule/messages, schedule/needs, schedule/personWords.

## Self-review and concerns
- `schedule.ts` now imports `sheetsOutFrom` from `petition.ts`, which imports `shiftsBetween` from `schedule.ts`: a runtime import cycle. Safe (both used only inside functions; tests and build pass), but a reviewer may want `sheetsOutFrom` moved to a small shared module.
- The seeded workbook gives Blake, Casey and Avery workbook givers or handoffs, so the "workbook giver" test uses a new person (Rowan Example) on Thursday's market shift.
- The 'have' branch of `sheetTag` reads "Sheets delivered" once a workbook giver exists (as built in Task 2); the test asserts that.
- The `/sheets?booking=` route does not exist yet (a later volunteer-pages task); the link is only worded here.
- Commit trailer follows implementer-common (no model name), per CLAUDE.md.
- This report is at the worktree root (not committed) because writes to the shared workspace were refused.
