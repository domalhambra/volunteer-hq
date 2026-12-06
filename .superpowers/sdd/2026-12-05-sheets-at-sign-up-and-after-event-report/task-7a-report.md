# Task 7a report: the person page's Petition sheets panel

Status: DONE_WITH_CONCERNS. Nothing committed (controller commits).

## Built
- Panel "Petition sheets" under Shifts on `/people/<key>` (petition on): a line per shift ahead (shift, flat tag from `bookingSheets`, return line, the same key `arrangeKey` gives Who has sheets); "What <first> has" (sheets out and since when, "<first> says about 20. The record shows 40 out since November 28." when they differ, the Task 8 red "Gave sheets with no address on file" folded in, and the old line above the shifts removed); synced: Sheet log giver/collector via `sheetLogDiffers` ("Who delivers reads Morgan Fixture on the Sheet log, the app planned Alex Sample."), a dropped link ("The app stopped writing to Finley's stack." plus a Link again key); moved: "A different number" next to "Yes, Avery has 20"; mirror: "Change it in the workbook.", no keys, no fold.
- Fold "Answer for <first>" holds `SheetsForm.svelte`; action `?/sheets` (guard `answerer`) saves via `saveSheetPlan` with the member as author.
- Route `/people/<key>/sheets?booking=<k>&from=<path>`: same form, save redirects to `safeBack(from, '/people/<key>')`; 404 for a booking that is not this person's.
- Files: `src/routes/(app)/people/[key]/+page.server.ts`, `+page.svelte`, `sheets/+page.server.ts`, `sheets/+page.svelte`, `src/lib/components/SheetsForm.svelte`, `tests/routes/app.test.ts`. Added beyond the brief's list: `src/lib/server/app/sheetsAnswer.ts` (form parsing shared by the fold and the job page) and a 3-line `sheets` prefill in `src/routes/(app)/petition/handoff/+page.server.ts` (needed for "A different number" to open prefilled).

## Deviations and concerns
1. No `assigned` or `confirm-own` actions on the person page, per the controller's ruling: the panel's keys link to the giver page (`/petition/giver?booking=...&from=/people/<key>`) and post to `/petition/giver?/own` with `from` the person page, so Undo shows on return. Answer-for links (Task 8) point at `/people/<key>/sheets`, built here.
2. "Answered for Finley by <member>" is in the save's flash words ("Saved. Answered for Finley by someone. Sheets for Finley: ..."); the stored history line keeps `saveSheetPlan`'s words "Sheets for Finley: ..." with `by` the member, since sheetPlan.ts was not mine to change.
3. "Link again" has no action yet (Task 12h); the key links to `/updates`. Repoint when 12h lands.
4. Not built (not in the brief): the last signature collection report line and the "Enter <first>'s report" fold.

## Tests
- RED: first run of the new describe failed (`person.actions.sheets` and `sheetsPanel` absent; later reruns showed my own test-data errors, fixed).
- GREEN: `npx vitest run tests/routes/app.test.ts` -> 194 of 195 passed on first full run; the 1 failure was my own test sed clobbering two existing `avery@example.org` keys (restored); re-run of that test plus the 8 new tests: 9 passed. Full `npm test` not run, per ruling.
- `npm run check`: 0 errors, 0 warnings. `npm run build`: done.
