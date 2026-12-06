# Task 12f report: the collect list, blank sheets back, their Updates, and "Enter <first>'s report"

Status: DONE_WITH_CONCERNS (uncommitted in the main checkout, BASE 7a06231; the controller commits).

## What was built

- `src/lib/server/app/homeNumbers.ts`
  - `stillOut` rows gain `way: { how; where; when; who } | null` (from the report), `toMember`, `group` (the shift plus the place or person the way back names; a row with no such way back is its own group), `withRunner` ("with Alex": a done, live pickup run with a runner dated on or after the shift, while no Retriever), `run` (the live pickup run not done), `collector` (synced: the plan's Who picks up), `hasReport`, `reportedAt`, `shiftKey`. The result also carries `keeper` (`petitionKeeper`: the first drop spot whose taker is still a member, G17).
  - `collectList(out, mode, today, zone)`: the collect list (9) folded by `group` ("Example Market, Thursday: 3 people, about 85 signatures, all with Casey."), drop-offs split out. Words per way back as the table in 9. Red "Nobody to pick up yet" a day after a pickup with nobody to go (synced, moved). Keys: moved gets Choose who picks up / Got them / Got them from Casey / Got them from Alex / Call or text <first>; synced gets the words to type (G24) and Call or text only for no way back; mirror nothing.
  - `blankSheets(db, orgId)`: C5. Each person's latest report with no signatures (got none or did not go): a pickup, drop-off or handover way back is a `back` row until anything comes back on their own ledger on or after that shift; `none` against sheets out is a `mismatch` row. `keep` is neither. `blankWords` gives "Rowan brings 40 blank sheets back to the office front desk."
- `src/lib/schedule/needs.ts`: `NeedKind` gains `reports`, `collect`, `coming`; `needKind` maps `report-missing:`, the four collect ids, and `coming:`.
- `src/lib/server/app/needs.ts`: `collectNeeds` (synced and moved only): `report-missing:<booking>` from 2 days after the shift's end up to 14 days (`LATE.noReportDays`, `LATE.reportOfferDays`), using `reportIn`, keys "Write the ask" (`/messages?only=report:<b>&from=/updates`) and "Enter <first>'s report"; with the petition on, `return-unsure`, `pickup-unplanned` (moved key "Plan the pickup", red), `blank-back` ("Got them" in moved, "Call or text"), `blank-mismatch`, and for the viewer who is Petition Keeper `coming:<booking>` with "Got them from Alex" (moved). G20: `after:<shift>` drops for a shift with a report-missing item; `petition-held:<person>:` drops for a person with a report on the still-out list. `needsFor` takes an optional `viewer` (member email).
- `src/lib/server/app/updates.ts`: `updatesFor` passes `viewer` through (two lines; outside the brief's file list).
- `src/routes/(app)/updates/+page.server.ts`: the three groups after Sheets to arrange, in order: "Signature collection reports to chase", "Signatures to collect", "Sheets coming to you"; passes `member.email`.
- `src/routes/(app)/petition/sheets/+page.server.ts` and `+page.svelte`: after "Sheets to arrange", "After shifts: signatures to collect · <n>" (replaces "Signatures still with shift volunteers"; keeps `id="still-out"` for the Today tile link, and its summary line and mirror hint), "Drop-offs to expect · <n>", "Blank sheets to collect · <n>". The holders and planned runs stay below.
- New `src/lib/server/app/reportEntry.ts`: `reportFormFor` (the form's prefill and choices for one of the person's bookings, with `lockedWords`) and `enterReport` (the whole report in one POST through `saveReport` went, count or none, place, then `saveWayBack` for signatures or `saveBlank` for none, by the member). A booking not the person's is refused.
- New `src/lib/components/ReportForm.svelte`: the report questions as one form, no script; way-back rows as on the volunteer's screen, plus the two blank-sheet answers ("keeps the blank sheets", "has no sheets"); a blank-sheets give-back uses the same way-back rows.
- New `src/routes/(app)/people/[key]/report/+page.server.ts` and `+page.svelte`: "Enter <first>'s report" job page at `/people/<key>/report?booking=<k>&from=<path>`, guarded by `answerer` (mirror 403), save redirects through `safeBack`. Shows the locked words instead of the form once custody moved (R6).
- `src/routes/(app)/people/[key]/+page.server.ts` and `+page.svelte`: the sheets panel gains the fold "Enter <first>'s report" (the latest of up to 3 begun shifts with no finished report and custody not moved) and the `report` action (`answerer`).

## Tests

New tests (the brief's nine):
- `tests/app/homeNumbers.test.ts` ("the collect list (9, C2, C5)"): groups volunteers whose sheets went to one person; signed sheets with a runner stay as with Alex; Drop-offs to expect and Blank sheets to collect list their rows.
- `tests/schedule/needs.test.ts`: the new kinds (needKind), collect items never folded.
- `tests/routes/updates.test.ts` ("getting signatures back on Updates"): report-missing replaces after (moved, synced; none in mirror); pickup-unplanned and return-unsure replace petition-held; blank-back and blank-mismatch words; a keeper sees Sheets coming to you, another member does not.
- `tests/routes/app.test.ts` ("Enter <first>'s report (8.2)"): works in moved (job page) and synced (person page fold action), refused in mirror (load, save, fold action, fold hidden); mirror collect list has no keys.

Changed tests (outside the brief's list, to follow the renamed section): `tests/routes/petitionStages.test.ts` (heading and row words), `tests/components/petition.test.ts` (fixture gains `collect`, `dropoffs`, `blanks`; `stillOut` is now counts).

RED (implementation stashed with `git stash push -u -- src`, tests in place):
- `npx vitest run tests/app/homeNumbers.test.ts -t "collect list"`: 3 failed ("expected [ undefined, undefined, undefined ] to deeply equal [ …(3) ]", "expected undefined to be 'with Alex'", "TypeError: collectList is not a function").
- `npx vitest run tests/schedule/needs.test.ts`: 1 failed (the new kinds).
- `npx vitest run tests/routes/updates.test.ts -t "getting signatures back"`: 4 failed ("expected true to be false" on after: and petition-held).
- `npx vitest run tests/routes/app.test.ts -t "Enter <first>"`: "Cannot find module '/src/routes/(app)/people/[key]/report/+page.server'".

GREEN (one file at a time):
- tests/app/homeNumbers.test.ts: 13 passed
- tests/schedule/needs.test.ts: 19 passed
- tests/routes/updates.test.ts: 19 passed
- tests/routes/petitionStages.test.ts: 2 passed
- tests/components/petition.test.ts: 32 passed
- tests/app/today.test.ts: 3 passed
- tests/app/report.test.ts: 34 passed
- tests/routes/app.test.ts: 198 passed
- tests/app/updates.test.ts: 20 passed
- tests/routes/personLinks.test.ts: 69 passed
- tests/app/petition.test.ts: 84 passed

`npm run check`: 0 errors, 0 warnings. `npm run build`: done. Full `npm test` not run (per dispatch).

## Self-review

- No em dashes, no gendered pronouns, made-up names only, no hex. Every key is a real link; the report forms post without script.
- PF21: no new imports into `sync/outbox.ts` or `history.ts`. homeNumbers.ts imports only pure schedule modules and `mode.ts`; needs.ts imports homeNumbers (already did). reportEntry.ts imports report.ts, petition.ts (`firstName`), forms.ts.
- petition.ts and after.ts are untouched (the receipts lane).

## Concerns

1. Receipts are not on this branch (Task 12 is in a worktree). The moved "Got them", "Got them from Casey" and "Got them from Alex" keys therefore link to `/after?shift=<shift>`, where "Handed to you" becomes the receipt once Task 12 lands; blank-back's "Got them" opens the handoff form prefilled (`kind=left-at-drop-spot&sheets=<n>`). After Task 12 merges, these keys should post to `receiveSigned` / `keeperReceived` (one place: `collectList` in homeNumbers.ts and the `coming` and `blank-back` items in needs.ts).
2. Synced "Name who picks up" (Task 12g's `/petition/collector`) does not exist yet, so a synced pickup row shows the words to type only, with no key. The pickup-unplanned item in synced has only "Call or text".
3. The Petition Keeper for a runner's signed sheets is taken as the first drop spot whose taker is a member (no run names a keeper). "for Dana" uses that member's name.
4. `enterReport` runs the volunteer's steps one after another (each its own transaction, as on the own link), so a refusal at the way back (for example a pickup with no address) leaves the earlier steps saved and answers the error.
5. The person page's last-report line (8.2 bullet 4) is still not built; the brief does not name it.
6. `readWayBack` in reportEntry.ts repeats the volunteer route's local reader (the route file's is not exported); a later tidy could share one.
