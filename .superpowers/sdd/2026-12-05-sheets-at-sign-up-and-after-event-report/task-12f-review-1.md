### Spec Compliance
- ❌ Issues found: the moved receipt keys ("Got them", "Got them from Casey", "Got them from Alex") do not make the receipts C1 and C2 name; G20 misses one case (petition-held for a person whose report has no signatures).
- Missing (receipts, C1, C2): `src/lib/server/app/homeNumbers.ts` `collectList` (`const after = { label: 'Got them', href: /after?shift=... }`) and the `coming:` item in `src/lib/server/app/needs.ts` (`Got them from ${runner}` with `/after?shift=`) link to `/after` instead of calling `receiveSigned` / `keeperReceived`. Spec 9, C1: "The receipt is the Petition Keeper's 'Got them from Alex' (`keeperReceived`), an organizer's Got them (`receiveSigned`)". Task 12 is the parent of this commit (`git log -1 --format=%P 657afde` = 1d67404), so the functions were already on the branch when 12f was committed. Not acceptable now: see Important 1.
- Missing (G20): `collectNeeds` adds to `reported` only inside the `stillOut` loop (people with `with_circulator > 0`). A person whose latest report has no signatures and a give-back way back gets `blank-back:<booking>`, but `petition-held:<person>:` stays. Both items name the same job, getting that person's sheets back. G20: "`pickup-unplanned` and `return-unsure` replace `petition-held` for a person with a report".
- Extra: `pickup-unplanned` also carries "Call or text <first>" (needs.ts, `actions: [...plan, callOrText(...)]`). The spec 8.4 table gives "Plan the pickup (moved)" only. Small, and it helps in synced, where the item would otherwise have no key.
- Extra, but reasonable: new `src/lib/server/app/reportEntry.ts` and the two-line `viewer` pass-through in `src/lib/server/app/updates.ts`, both outside the brief's file list. `tests/routes/petitionStages.test.ts` and `tests/components/petition.test.ts` follow the renamed section.
- Met: `stillOut` rows carry `way`, `group` and `withRunner` (plus `toMember`, `run`, `collector`, `hasReport`, `reportedAt`, `shiftKey`). The 9 table words match, including "Example Market, Thursday: 3 people, about 85 signatures, all with Casey." Who has sheets has three new sections after Sheets to arrange, with `id="still-out"` kept. `NeedKind` gains `reports`, `collect`, `coming` in the brief's order, and the Updates headings are in that order. The words for `report-missing`, `return-unsure`, `pickup-unplanned`, `blank-back` and `blank-mismatch` match spec 8.4. `report-missing` runs only in synced and moved, from 2 to 14 days after the shift, and drops `after:<shift>` for that shift. "Sheets coming to you" appears only for the member who is keeper. "Enter <first>'s report" is a fold and a job page, guarded by `answerer`, mirror 403, and returns through `safeBack`. Mirror shows no keys and no words to type.
- ⚠️ Cannot verify from diff: the report's RED and GREEN runs, which I did not re-run. The implementer did not run the full `npm test` (per dispatch), so the suite-wide pass for this task is a gap that only the controller's run fills. Whether a keeper receipt made through `/after` clears Task 12a's "What you're carrying" also cannot be checked yet: 12a's carrying screen is not on the branch.

### Strengths
- `collectList` is a pure function over `stillOut` rows with mode-split keys. Synced gets G24's words to type and no keys, mirror gets nothing. Easy to test, and the tests do test it.
- `enterReport` goes through the volunteer's own steps (`saveReport`, `saveWayBack`, `saveBlank`), so R6, mirror and P1 refusals apply unchanged. It refuses a booking that is not the person's (tested).
- G20 for `after:` is per shift (`afterShifts`), and `report-missing` uses `reportIn` with the same receipt inputs as elsewhere.
- Tests check concrete words, hrefs and DB state (report columns, `with_circulator`, `attendance`), and cover mirror refusals on load, save and the fold action.
- No em dashes, hex or gendered pronouns in added lines (grep of `^+` lines).

### Issues
#### Critical
(none)

#### Important
1. **The Got them keys are not receipts, and their save does not come back.** Locations: `src/lib/server/app/homeNumbers.ts` `collectList` (the `after` key and its three uses); `src/lib/server/app/needs.ts` `coming:` item; tests pinning the placeholder: `tests/app/homeNumbers.test.ts` (`keys` toEqual `/after?shift=...`) and `tests/routes/updates.test.ts` (keeper test, labels only).
   - Check I ran: `grep -rn "receiveSigned\|keeperReceived" src` finds only their definitions in `petition.ts`. No route or action calls either one, so the organizer's per-booking Got them and the keeper's Got them from Alex (C1, C2) cannot be reached from the app.
   - `/after` is not an equivalent:
     - (a) Its save ignores `from` and redirects to the next queued shift (`src/routes/(app)/after/+page.server.ts` lines 100 and 110). This breaks the global constraint "each job key is a real link with `?from=` whose save returns through `safeBack`".
     - (b) For the keeper, "Handed to you" writes the after-record handoff, not "Filled sheets turned in" with `runner_key`. PF12 and C2 say `keeperReceived` makes that record and checks the runner held that person's sheets.
     - (c) A grouped entry ("3 people ... all with Casey") is one receipt for several bookings, which `receiveSigned(bookingKeys)` is built for. `/after` makes the organizer do it card by card.
   - Fix:
     - Make the keys form posts (`NeedAction` already has `{ post, fields }`) to actions that call `receiveSigned(db, org.id, member.email, entry.rows.map(r => r.bookingKey), null)` and `keeperReceived(..., runnerKey, items)`, then `safeBack`.
     - Carry the done run's `runner_key` on `StillOut` (`sheet_run.runner_key` exists) so the keeper key has its `runnerKey`.
     - Make the `entries` snippet in `src/routes/(app)/petition/sheets/+page.svelte` render post keys. It drops anything without `href` now (`{#if 'href' in k}`).
     - Update the two tests to assert the receipt: Retriever set, count in In field hands, row off the list.
   - The report's Concern 1 already names the place to change. With Task 12 on the branch, that change belongs in this task, not later.
2. **G20 gap: petition-held stays beside blank-back.** In `src/lib/server/app/needs.ts` `collectNeeds`, `reported` is filled only from `stillOut` rows. Add `b.personKey` for each `blanks.back` and `blanks.mismatch` row, or for every person with a report, as G20 reads. Then add a test where the person has held sheets past the overdue days and reports 0 with a drop-off way back: expect `blank-back` and no `petition-held`. The current blank test dates the sheets 6 days back, under the overdue days, so it never meets the case.
3. **Duplicated logic block: `readWayBack`.** `src/lib/server/app/reportEntry.ts:142` repeats `src/routes/(public)/v/[token]/report/+page.server.ts:189` line for line. Both read the same form contract (`way`, `pickup_where`, `dropoff_when_<i>`, `given_name`). A change to the way-back rows has to be made twice, or the organizer's form and the volunteer's form drift. Move it into `src/lib/server/app/report.ts` (or `reportEntry.ts`) and import it from the volunteer route. The report's Concern 6 names this. By this task's calibration it is Important, not a later tidy.

#### Minor
1. `enterReport` (`reportEntry.ts`, last lines) always flashes "Saved. <first>'s report is in." With the petition on, signatures over 0 and no way back chosen (the way radios are not `required`), no way-back step runs, so `finishIfDone` never finishes the report and `report-missing` stays on Updates. Either require a way back when the petition is on, or word the flash from `finished_at`.
2. `enterReport` runs its steps one after another, each in its own transaction (Concern 4). A refusal at the way back leaves the earlier steps saved and shows the error. This is accepted: report steps are untracked (PF10), re-submitting completes the report, and the error is shown. A note in the code says so.
3. DRY:
   - `firstWord`, `sigs` and `q` are defined in both `homeNumbers.ts` and `needs.ts`, plus `first` in the sheets page server.
   - The pickup plan href (`o.run && !o.run.runner ? /petition/plan?fill=... : /petition/plan?kind=pickup&person=...`) is written in both `collectList` and `collectNeeds`.
   - The blank "Got them" href is built in both `needs.ts` and `src/routes/(app)/petition/sheets/+page.server.ts`.
   - Export one helper for each.
4. Blank-back "Got them" opens the handoff form with `kind=left-at-drop-spot` for every way back, including a pickup or a handover. The spec says only "logs blank sheets back". A kind that matches the way back, or no preset kind, would read truer.
5. A grouped collect entry takes `late` and `daysSinceAsked` from `rows[0]` only. Rows in one group share a shift but can have different `reportedAt`. Use the earliest.
6. `ReportForm.svelte`: the drop-off "When?" inputs are not prefilled from a saved `return_when`; only the pickup time is.
7. The spec 9.1 drop-off line "Nobody to take them at <place>" (red after 1 day) is not built. The brief does not name it, so this is noted for the whole-branch review.
8. Concern 3, the keeper as the first drop spot whose taker is a member: accepted. G17 gives no rule for several takers. With several drop spots, only the first spot's taker sees "Sheets coming to you". Record it in `docs/decisions.md` or as an open question.

### Verdicts on the report's concerns
1. Got them keys link to `/after`: **not acceptable now.** Task 12 is this commit's parent, and nothing else on the branch wires the receipts. Important 1.
2. Synced "Name who picks up" missing: **accepted.** Task 12g's brief owns `/petition/collector` and that key.
3. Keeper = first drop spot whose taker is a member: **accepted as Minor 8.** Record it as a decision.
4. `enterReport` steps not atomic: **accepted as Minor 2.** Separately, the success flash is wrong when the report did not finish (Minor 1).
5. Person page's last-report line (8.2 bullet 4) not built: **outside this brief.** No task in the plan names it (grep of the plan finds none). Raise it at the whole-branch review as a spec item with no task.
6. `readWayBack` duplicated: **Important 3**, not a later tidy.

### Assessment
Task quality: Needs fixes
Reasoning: The collect list, the Updates items and the report entry are well built and well tested. But the moved Got them keys bypass the receipts C1 and C2 name, now that they are on the branch, and their save does not return through `safeBack`. Add to that one G20 gap and a duplicated way-back reader.
